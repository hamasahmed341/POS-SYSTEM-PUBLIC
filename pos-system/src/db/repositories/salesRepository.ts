
import database from '../connection/database';
import type { SQLiteValue } from 'react-native-nitro-sqlite';

import type {
  Sale,
  SaleItem,
  Payment,
  CreateSaleInput,
  CollectPaymentInput,
  PaymentMethod,
} from '../../types/sale';

type DatabaseRow<T> = T & Record<string, SQLiteValue>;

interface SaleProduct {
  id: number;
  name: string;
  sku: string | null;
  purchase_price: number;
  selling_price: number;
  stock_quantity: number;
  is_active: number;
}

interface SaleCreationResult {
  saleId: number;
  invoiceNumber: string;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
}

interface PaymentCollectionResult {
  saleId: number;
  invoiceNumber: string;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  status: 'completed' | 'pending';
}

const create = async (
  input: CreateSaleInput,
): Promise<SaleCreationResult> => {
  if (!input.invoice_number.trim()) {
    throw new Error('Invoice number is required.');
  }

  if (!input.items.length) {
    throw new Error('A sale must contain at least one item.');
  }

  const saleDiscount = input.discount ?? 0;
  const additionalTax = input.tax_amount ?? 0;
  const paidAmount = input.paid_amount;

  if (
    !Number.isFinite(saleDiscount) ||
    saleDiscount < 0 ||
    !Number.isFinite(additionalTax) ||
    additionalTax < 0 ||
    !Number.isFinite(paidAmount) ||
    paidAmount < 0
  ) {
    throw new Error('Invalid sale amounts.');
  }

  return database.transaction(async tx => {
    let subtotal = 0;
    let itemDiscountTotal = 0;
    let itemTaxTotal = 0;

    const preparedItems: Array<{
      product: SaleProduct;
      quantity: number;
      unitPrice: number;
      discount: number;
      taxAmount: number;
      totalAmount: number;
    }> = [];

    for (const item of input.items) {
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        throw new Error('Item quantity must be greater than zero.');
      }

      const productResult =
        await tx.executeAsync<DatabaseRow<SaleProduct>>(
          `SELECT id, name, sku, purchase_price,
                  selling_price, stock_quantity, is_active
           FROM products
           WHERE id = ?
           LIMIT 1`,
          [item.product_id],
        );

      const product = productResult.rows._array[0];

      if (!product || product.is_active !== 1) {
        throw new Error(`Active product not found: ${item.product_id}`);
      }

      if (product.stock_quantity < item.quantity) {
        throw new Error(
          `Insufficient stock for ${product.name}. Available: ${product.stock_quantity}`,
        );
      }

      const unitPrice = item.unit_price ?? product.selling_price;
      const discount = item.discount ?? 0;
      const taxAmount = item.tax_amount ?? 0;

      if (
        !Number.isFinite(unitPrice) ||
        unitPrice < 0 ||
        !Number.isFinite(discount) ||
        discount < 0 ||
        !Number.isFinite(taxAmount) ||
        taxAmount < 0
      ) {
        throw new Error(`Invalid amounts for ${product.name}.`);
      }

      const grossAmount = item.quantity * unitPrice;

      if (discount > grossAmount) {
        throw new Error(
          `Discount cannot exceed item amount for ${product.name}.`,
        );
      }

      const totalAmount = grossAmount - discount + taxAmount;

      subtotal += grossAmount;
      itemDiscountTotal += discount;
      itemTaxTotal += taxAmount;

      preparedItems.push({
        product,
        quantity: item.quantity,
        unitPrice,
        discount,
        taxAmount,
        totalAmount,
      });
    }

    if (saleDiscount > subtotal - itemDiscountTotal) {
      throw new Error('Sale discount exceeds the remaining subtotal.');
    }

    const totalDiscount = itemDiscountTotal + saleDiscount;
    const totalTax = itemTaxTotal + additionalTax;
    const totalAmount = subtotal - totalDiscount + totalTax;

    if (paidAmount > totalAmount) {
      throw new Error('Paid amount cannot exceed the sale total.');
    }

    const dueAmount = totalAmount - paidAmount;
    const status = dueAmount <= 0 ? 'completed' : 'pending';

    const saleResult = await tx.executeAsync(
      `INSERT INTO sales (
        invoice_number,
        customer_id,
        subtotal,
        discount,
        tax_amount,
        total_amount,
        paid_amount,
        due_amount,
        status,
        notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.invoice_number.trim(),
        null,
        subtotal,
        totalDiscount,
        totalTax,
        totalAmount,
        paidAmount,
        dueAmount,
        status,
        input.notes?.trim() || null,
      ],
    );

    const saleId = saleResult.insertId;

    if (!saleId) {
      throw new Error('Failed to create sale.');
    }

    for (const item of preparedItems) {
      await tx.executeAsync(
        `INSERT INTO sale_items (
          sale_id,
          product_id,
          product_name,
          sku,
          quantity,
          unit_price,
          purchase_price,
          discount,
          tax_amount,
          total_amount
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          saleId,
          item.product.id,
          item.product.name,
          item.product.sku,
          item.quantity,
          item.unitPrice,
          item.product.purchase_price,
          item.discount,
          item.taxAmount,
          item.totalAmount,
        ],
      );

      const stockResult = await tx.executeAsync(
        `UPDATE products
         SET stock_quantity = stock_quantity - ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?
           AND stock_quantity >= ?`,
        [
          item.quantity,
          item.product.id,
          item.quantity,
        ],
      );

      if (stockResult.rowsAffected === 0) {
        throw new Error(
          `Stock update failed for ${item.product.name}.`,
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
        ) VALUES (?, 'sale', ?, 'sale', ?, ?)`,
        [
          item.product.id,
          -item.quantity,
          saleId,
          `Invoice ${input.invoice_number}`,
        ],
      );
    }

    if (paidAmount > 0) {
      await tx.executeAsync(
        `INSERT INTO payments (
          sale_id,
          amount,
          payment_method,
          reference_number
        ) VALUES (?, ?, ?, ?)`,
        [
          saleId,
          paidAmount,
          input.payment_method ?? 'cash',
          input.reference_number?.trim() || null,
        ],
      );
    }

    return {
      saleId,
      invoiceNumber: input.invoice_number.trim(),
      totalAmount,
      paidAmount,
      dueAmount,
    };
  });
};

const collectPayment = async (
  input: CollectPaymentInput,
): Promise<PaymentCollectionResult> => {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  return database.transaction(async tx => {
    const saleResult = await tx.executeAsync<DatabaseRow<Sale>>(
      `SELECT * FROM sales
       WHERE id = ?
       LIMIT 1`,
      [input.sale_id],
    );

    const sale = saleResult.rows._array[0];

    if (!sale) {
      throw new Error('Sale not found.');
    }

    if (sale.status === 'cancelled' || sale.status === 'refunded') {
      throw new Error('Payment cannot be collected for this sale.');
    }

    if (sale.due_amount <= 0) {
      throw new Error('This sale has no outstanding balance.');
    }

    if (input.amount > sale.due_amount) {
      throw new Error(
        `Payment cannot exceed the outstanding balance of Rs. ${sale.due_amount.toFixed(2)}.`,
      );
    }

    const paymentMethod: PaymentMethod = input.payment_method;

    await tx.executeAsync(
      `INSERT INTO payments (
        sale_id,
        amount,
        payment_method,
        reference_number,
        notes
      ) VALUES (?, ?, ?, ?, ?)`,
      [
        sale.id,
        input.amount,
        paymentMethod,
        input.reference_number?.trim() || null,
        input.notes?.trim() || null,
      ],
    );

    const paidAmount = sale.paid_amount + input.amount;
    const dueAmount = Math.max(0, sale.total_amount - paidAmount);
    const status = dueAmount <= 0 ? 'completed' : 'pending';

    await tx.executeAsync(
      `UPDATE sales
       SET paid_amount = ?,
           due_amount = ?,
           status = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        paidAmount,
        dueAmount,
        status,
        sale.id,
      ],
    );

    return {
      saleId: sale.id,
      invoiceNumber: sale.invoice_number,
      totalAmount: sale.total_amount,
      paidAmount,
      dueAmount,
      status,
    };
  });
};

const cancelUnpaidSale = async (saleId: number): Promise<void> => {
  if (!Number.isInteger(saleId) || saleId <= 0) {
    throw new Error('A valid sale ID is required.');
  }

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

    if (sale.status === 'cancelled' || sale.status === 'refunded') {
      throw new Error('This sale has already been closed.');
    }

    if (sale.paid_amount > 0) {
      throw new Error(
        'This sale has received payment. Paid sales cannot be cancelled here.',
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
      throw new Error('Sale could not be cancelled. Refresh and try again.');
    }
  });
};

const getAll = async (): Promise<Sale[]> => {
  const result = await database.executeAsync<DatabaseRow<Sale>>(
    'SELECT * FROM sales ORDER BY created_at DESC, id DESC',
  );

  return result.rows._array;
};

const getById = async (id: number): Promise<Sale | null> => {
  const result = await database.executeAsync<DatabaseRow<Sale>>(
    'SELECT * FROM sales WHERE id = ? LIMIT 1',
    [id],
  );

  return result.rows._array[0] ?? null;
};

const getItems = async (saleId: number): Promise<SaleItem[]> => {
  const result = await database.executeAsync<DatabaseRow<SaleItem>>(
    `SELECT * FROM sale_items
     WHERE sale_id = ?
     ORDER BY id ASC`,
    [saleId],
  );

  return result.rows._array;
};

const getPayments = async (saleId: number): Promise<Payment[]> => {
  const result = await database.executeAsync<DatabaseRow<Payment>>(
    `SELECT * FROM payments
     WHERE sale_id = ?
     ORDER BY created_at DESC, id DESC`,
    [saleId],
  );

  return result.rows._array;
};

const getByInvoiceNumber = async (
  invoiceNumber: string,
): Promise<Sale | null> => {
  const result = await database.executeAsync<DatabaseRow<Sale>>(
    `SELECT * FROM sales
     WHERE invoice_number = ?
     LIMIT 1`,
    [invoiceNumber],
  );

  return result.rows._array[0] ?? null;
};

const getPendingSales = async (): Promise<Sale[]> => {
  const result = await database.executeAsync<DatabaseRow<Sale>>(
    `SELECT * FROM sales
     WHERE status = 'pending'
       AND due_amount > 0
     ORDER BY created_at DESC, id DESC`,
  );

  return result.rows._array;
};

const salesRepository = {
  create,
  collectPayment,
  cancelUnpaidSale,
  getAll,
  getById,
  getItems,
  getPayments,
  getByInvoiceNumber,
  getPendingSales,
};

export default salesRepository;
