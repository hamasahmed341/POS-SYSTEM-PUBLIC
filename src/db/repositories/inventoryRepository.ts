
import database from '../connection/database';
import type { SQLiteValue } from 'react-native-nitro-sqlite';
import type {
  InventoryMovement,
  AdjustStockInput,
} from '../../types/inventory';

type DatabaseRow<T> = T & Record<string, SQLiteValue>;

const getMovements = async (
  productId: number,
): Promise<InventoryMovement[]> => {
  const result =
    await database.executeAsync<DatabaseRow<InventoryMovement>>(
      `SELECT * FROM inventory_movements
       WHERE product_id = ?
       ORDER BY created_at DESC, id DESC`,
      [productId],
    );

  return result.rows._array;
};

const adjustStock = async (
  input: AdjustStockInput,
): Promise<number> => {
  if (!Number.isInteger(input.product_id) || input.product_id <= 0) {
    throw new Error('A valid product ID is required.');
  }

  if (!Number.isFinite(input.quantity)) {
    throw new Error('Stock quantity must be a valid number.');
  }

  if (input.movement_type === 'adjustment') {
    if (input.quantity === 0) {
      throw new Error('Adjustment quantity cannot be zero.');
    }
  } else if (input.quantity <= 0) {
    throw new Error('Stock quantity must be greater than zero.');
  }

  return database.transaction(async tx => {
    const productResult = await tx.executeAsync<{
      id: number;
      stock_quantity: number;
      is_active: number;
    }>(
      `SELECT id, stock_quantity, is_active
       FROM products
       WHERE id = ?
       LIMIT 1`,
      [input.product_id],
    );

    const product = productResult.rows._array[0];

    if (!product || product.is_active !== 1) {
      throw new Error('Active product not found.');
    }

    const newQuantity =
      product.stock_quantity + input.quantity;

    if (newQuantity < 0) {
      throw new Error(
        `Insufficient stock. Available: ${product.stock_quantity}. Requested change: ${input.quantity}.`,
      );
    }

    const updateResult = await tx.executeAsync(
      `UPDATE products
       SET stock_quantity = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?
         AND is_active = 1`,
      [newQuantity, input.product_id],
    );

    if (updateResult.rowsAffected === 0) {
      throw new Error('Failed to update product stock.');
    }

    const movementResult = await tx.executeAsync(
      `INSERT INTO inventory_movements (
        product_id,
        movement_type,
        quantity,
        notes
      ) VALUES (?, ?, ?, ?)`,
      [
        input.product_id,
        input.movement_type,
        input.quantity,
        input.notes?.trim() || null,
      ],
    );

    if (!movementResult.insertId) {
      throw new Error('Failed to record inventory movement.');
    }

    return movementResult.insertId;
  });
};

const getStock = async (productId: number): Promise<number> => {
  const result = await database.executeAsync<{
    stock_quantity: number;
  }>(
    `SELECT stock_quantity
     FROM products
     WHERE id = ?
     LIMIT 1`,
    [productId],
  );

  const product = result.rows._array[0];

  if (!product) {
    throw new Error('Product not found.');
  }

  return product.stock_quantity;
};

const inventoryRepository = {
  getMovements,
  adjustStock,
  getStock,
};

export default inventoryRepository;
