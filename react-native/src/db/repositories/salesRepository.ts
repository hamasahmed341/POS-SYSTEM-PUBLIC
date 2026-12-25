
import database from '../connection/database';
import type { SQLiteValue } from 'react-native-nitro-sqlite';
import type {
  Sale,
  SaleItem,
  CreateSaleInput,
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
        throw new Error(
          `Active product not found: ${item.product_id}`,
        );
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
    const status = dueAmount === 0 ? 'completed' : 'pending';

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
        input.customer_id ?? null,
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

const salesRepository = {
  create,
  getAll,
  getById,
  getItems,
  getByInvoiceNumber,
};

export default salesRepository;
