import type { SQLiteValue } from 'react-native-nitro-sqlite';

import database from '../connection/database';

import type {
  Refund,
  RefundSaleInput,
  Sale,
  SaleItem,
} from '../../types/sale';

type DatabaseRow<T> = T & Record<string, SQLiteValue>;

interface PaymentTotalRow {
  total_paid: number;
}

const validateSaleId = (saleId: number): void => {
  if (!Number.isInteger(saleId) || saleId <= 0) {
    throw new Error('A valid sale ID is required.');
  }
};

const cancelUnpaidSale = async (
  saleId: number,
): Promise<void> => {
  validateSaleId(saleId);

  await database.transaction(async tx => {
    const saleResult = await tx.executeAsync<DatabaseRow<Sale>>(
      `SELECT *
       FROM sales
       WHERE id = ?
       LIMIT 1`,
      [saleId],
    );

    const sale = saleResult.rows._array[0];

    if (!sale) {
      throw new Error('Sale not found.');
    }

    if (
      sale.status === 'cancelled' ||
      sale.status === 'refunded'
    ) {
      throw new Error('This sale has already been closed.');
    }

    if (sale.paid_amount > 0) {
      throw new Error(
        'This sale has received payment. Use the refund process instead.',
      );
    }

    const paymentResult = await tx.executeAsync<{
      payment_count: number;
    }>(
      `SELECT COUNT(*) AS payment_count
       FROM payments
       WHERE sale_id = ?`,
      [saleId],
    );

    const paymentCount =
      paymentResult.rows._array[0]?.payment_count ?? 0;

    if (paymentCount > 0) {
      throw new Error(
        'This sale has payment records and cannot be cancelled as unpaid.',
      );
    }

    const itemsResult = await tx.executeAsync<
      DatabaseRow<SaleItem>
    >(
      `SELECT *
       FROM sale_items
       WHERE sale_id = ?
       ORDER BY id ASC`,
      [saleId],
    );

    const saleItems = itemsResult.rows._array;

    if (saleItems.length === 0) {
      throw new Error('No sale items were found for this invoice.');
    }

    for (const item of saleItems) {
      if (!item.product_id) {
        continue;
      }

      const stockResult = await tx.executeAsync(
        `UPDATE products
         SET stock_quantity = stock_quantity + ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [item.quantity, item.product_id],
      );

      if (stockResult.rowsAffected === 0) {
        throw new Error(
          `Unable to restore stock for ${item.product_name}.`,
        );
      }

      await tx.executeAsync(
        `INSERT INTO inventory_movements (
          product_id,
          movement_type,
          quantity,
          reference_type,
          reference_id,
          notes
        ) VALUES (?, 'return', ?, 'sale_cancellation', ?, ?)`,
        [
          item.product_id,
          item.quantity,
          saleId,
          `Stock restored after cancelling invoice ${sale.invoice_number}`,
        ],
      );
    }

    const updateResult = await tx.executeAsync(
      `UPDATE sales
       SET status = 'cancelled',
           due_amount = 0,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?
         AND status NOT IN ('cancelled', 'refunded')
         AND paid_amount = 0`,
      [saleId],
    );

    if (updateResult.rowsAffected === 0) {
      throw new Error(
        'Sale could not be cancelled. Refresh and try again.',
      );
    }
  });
};

const refundSale = async (
  input: RefundSaleInput,
): Promise<void> => {
  validateSaleId(input.sale_id);

  if (typeof input.restock_items !== 'boolean') {
    throw new Error('Stock return selection is invalid.');
  }

  await database.transaction(async tx => {
    const saleResult = await tx.executeAsync<DatabaseRow<Sale>>(
      `SELECT *
       FROM sales
       WHERE id = ?
       LIMIT 1`,
      [input.sale_id],
    );

    const sale = saleResult.rows._array[0];

    if (!sale) {
      throw new Error('Sale not found.');
    }

    if (
      sale.status === 'cancelled' ||
      sale.status === 'refunded'
    ) {
      throw new Error('This sale has already been closed.');
    }

    if (sale.paid_amount <= 0) {
      throw new Error(
        'This sale has no received payment to refund. Cancel it instead.',
      );
    }

    const paymentResult = await tx.executeAsync<
      DatabaseRow<PaymentTotalRow>
    >(
      `SELECT COALESCE(SUM(amount), 0) AS total_paid
       FROM payments
       WHERE sale_id = ?`,
      [sale.id],
    );

    const recordedPayments = Number(
      paymentResult.rows._array[0]?.total_paid ?? 0,
    );

    if (Math.abs(recordedPayments - sale.paid_amount) > 0.01) {
      throw new Error(
        'Payment records do not match the sale balance. Refund was not processed.',
      );
    }

    const existingRefundResult = await tx.executeAsync<{
      refund_count: number;
    }>(
      `SELECT COUNT(*) AS refund_count
       FROM refunds
       WHERE sale_id = ?`,
      [sale.id],
    );

    const existingRefunds =
      existingRefundResult.rows._array[0]?.refund_count ?? 0;

    if (existingRefunds > 0) {
      throw new Error('A refund has already been recorded for this sale.');
    }

    const itemsResult = await tx.executeAsync<
      DatabaseRow<SaleItem>
    >(
      `SELECT *
       FROM sale_items
       WHERE sale_id = ?
       ORDER BY id ASC`,
      [sale.id],
    );

    const saleItems = itemsResult.rows._array;

    if (saleItems.length === 0) {
      throw new Error('No sale items were found for this invoice.');
    }

    const refundAmount = sale.paid_amount;

    if (input.restock_items) {
      for (const item of saleItems) {
        if (!item.product_id) {
          continue;
        }

        const stockResult = await tx.executeAsync(
          `UPDATE products
           SET stock_quantity = stock_quantity + ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [item.quantity, item.product_id],
        );

        if (stockResult.rowsAffected === 0) {
          throw new Error(
            `Unable to restore stock for ${item.product_name}.`,
          );
        }

        await tx.executeAsync(
          `INSERT INTO inventory_movements (
            product_id,
            movement_type,
            quantity,
            reference_type,
            reference_id,
            notes
          ) VALUES (?, 'return', ?, 'sale_refund', ?, ?)`,
          [
            item.product_id,
            item.quantity,
            sale.id,
            `Stock returned after refunding invoice ${sale.invoice_number}`,
          ],
        );
      }
    }

    const refundResult = await tx.executeAsync(
      `INSERT INTO refunds (
        sale_id,
        amount,
        payment_method,
        reference_number,
        notes,
        stock_restocked
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        sale.id,
        refundAmount,
        input.payment_method,
        input.reference_number?.trim() || null,
        input.notes?.trim() || null,
        input.restock_items ? 1 : 0,
      ],
    );

    if (!refundResult.insertId) {
      throw new Error('Failed to record the refund.');
    }

    const updateResult = await tx.executeAsync(
      `UPDATE sales
       SET status = 'refunded',
           due_amount = 0,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?
         AND status NOT IN ('cancelled', 'refunded')`,
      [sale.id],
    );

    if (updateResult.rowsAffected === 0) {
      throw new Error(
        'Sale could not be refunded. Refresh and try again.',
      );
    }
  });
};

const getRefunds = async (
  saleId: number,
): Promise<Refund[]> => {
  validateSaleId(saleId);

  const result = await database.executeAsync<DatabaseRow<Refund>>(
    `SELECT *
     FROM refunds
     WHERE sale_id = ?
     ORDER BY created_at DESC, id DESC`,
    [saleId],
  );

  return result.rows._array;
};

const saleClosureRepository = {
  cancelUnpaidSale,
  refundSale,
  getRefunds,
};

export default saleClosureRepository;