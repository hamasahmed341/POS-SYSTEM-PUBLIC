
import database from '../connection/database';
import type {
  Product,
  CreateProductInput,
  UpdateProductInput,
} from '../../types/product';

const validateProductPrices = (
  purchasePrice: number,
  sellingPrice: number,
): void => {
  if (
    !Number.isFinite(purchasePrice) ||
    !Number.isFinite(sellingPrice) ||
    purchasePrice < 0 ||
    sellingPrice < 0
  ) {
    throw new Error('Product prices must be valid non-negative numbers.');
  }
};

const getAll = async (
  includeInactive = false,
): Promise<Product[]> => {
  const query = includeInactive
    ? 'SELECT * FROM products ORDER BY name COLLATE NOCASE ASC'
    : 'SELECT * FROM products WHERE is_active = 1 ORDER BY name COLLATE NOCASE ASC';

  const result = await database.executeAsync<Product>(query);

  return result.rows._array;
};

const getById = async (id: number): Promise<Product | null> => {
  const result = await database.executeAsync<Product>(
    'SELECT * FROM products WHERE id = ? LIMIT 1',
    [id],
  );

  return result.rows._array[0] ?? null;
};

const getByBarcode = async (
  barcode: string,
): Promise<Product | null> => {
  const result = await database.executeAsync<Product>(
    `SELECT * FROM products
     WHERE barcode = ? AND is_active = 1
     LIMIT 1`,
    [barcode.trim()],
  );

  return result.rows._array[0] ?? null;
};

const getBySku = async (sku: string): Promise<Product | null> => {
  const result = await database.executeAsync<Product>(
    `SELECT * FROM products
     WHERE sku = ? AND is_active = 1
     LIMIT 1`,
    [sku.trim()],
  );

  return result.rows._array[0] ?? null;
};

const getByCategory = async (
  categoryId: number,
): Promise<Product[]> => {
  const result = await database.executeAsync<Product>(
    `SELECT * FROM products
     WHERE category_id = ? AND is_active = 1
     ORDER BY name COLLATE NOCASE ASC`,
    [categoryId],
  );

  return result.rows._array;
};

const search = async (keyword: string): Promise<Product[]> => {
  const searchTerm = `%${keyword.trim()}%`;

  const result = await database.executeAsync<Product>(
    `SELECT * FROM products
     WHERE is_active = 1
       AND (
         name LIKE ?
         OR sku LIKE ?
         OR barcode LIKE ?
       )
     ORDER BY name COLLATE NOCASE ASC`,
    [searchTerm, searchTerm, searchTerm],
  );

  return result.rows._array;
};

const create = async (
  input: CreateProductInput,
): Promise<number> => {
  const name = input.name.trim();

  if (!name) {
    throw new Error('Product name is required.');
  }

  validateProductPrices(input.purchase_price, input.selling_price);

  if (
    input.low_stock_threshold !== undefined &&
    (!Number.isFinite(input.low_stock_threshold) ||
      input.low_stock_threshold < 0)
  ) {
    throw new Error('Low stock threshold must be a non-negative number.');
  }

  const result = await database.executeAsync(
    `INSERT INTO products (
      category_id,
      name,
      sku,
      barcode,
      description,
      purchase_price,
      selling_price,
      low_stock_threshold,
      unit
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.category_id ?? null,
      name,
      input.sku?.trim() || null,
      input.barcode?.trim() || null,
      input.description?.trim() || null,
      input.purchase_price,
      input.selling_price,
      input.low_stock_threshold ?? 0,
      input.unit ?? 'piece',
    ],
  );

  if (!result.insertId) {
    throw new Error('Failed to create product.');
  }

  return result.insertId;
};

const update = async (
  id: number,
  input: UpdateProductInput,
): Promise<void> => {
  if (
    input.purchase_price !== undefined ||
    input.selling_price !== undefined
  ) {
    const currentProduct = await getById(id);

    if (!currentProduct) {
      throw new Error('Product not found.');
    }

    validateProductPrices(
      input.purchase_price ?? currentProduct.purchase_price,
      input.selling_price ?? currentProduct.selling_price,
    );
  }

  const fields: string[] = [];
  const values: (string | number | null)[] = [];

  if (input.category_id !== undefined) {
    fields.push('category_id = ?');
    values.push(input.category_id);
  }

  if (input.name !== undefined) {
    const name = input.name.trim();

    if (!name) {
      throw new Error('Product name cannot be empty.');
    }

    fields.push('name = ?');
    values.push(name);
  }

  if (input.sku !== undefined) {
    fields.push('sku = ?');
    values.push(input.sku?.trim() || null);
  }

  if (input.barcode !== undefined) {
    fields.push('barcode = ?');
    values.push(input.barcode?.trim() || null);
  }

  if (input.description !== undefined) {
    fields.push('description = ?');
    values.push(input.description?.trim() || null);
  }

  if (input.purchase_price !== undefined) {
    fields.push('purchase_price = ?');
    values.push(input.purchase_price);
  }

  if (input.selling_price !== undefined) {
    fields.push('selling_price = ?');
    values.push(input.selling_price);
  }

  if (input.low_stock_threshold !== undefined) {
    if (
      !Number.isFinite(input.low_stock_threshold) ||
      input.low_stock_threshold < 0
    ) {
      throw new Error('Low stock threshold must be a non-negative number.');
    }

    fields.push('low_stock_threshold = ?');
    values.push(input.low_stock_threshold);
  }

  if (input.unit !== undefined) {
    fields.push('unit = ?');
    values.push(input.unit);
  }

  if (input.is_active !== undefined) {
    fields.push('is_active = ?');
    values.push(input.is_active ? 1 : 0);
  }

  if (fields.length === 0) {
    return;
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  const result = await database.executeAsync(
    `UPDATE products
     SET ${fields.join(', ')}
     WHERE id = ?`,
    values,
  );

  if (result.rowsAffected === 0) {
    throw new Error('Product not found.');
  }
};

const remove = async (id: number): Promise<void> => {
  const result = await database.executeAsync(
    `UPDATE products
     SET is_active = 0,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [id],
  );

  if (result.rowsAffected === 0) {
    throw new Error('Product not found.');
  }
};

const getLowStock = async (): Promise<Product[]> => {
  const result = await database.executeAsync<Product>(
    `SELECT * FROM products
     WHERE is_active = 1
       AND stock_quantity <= low_stock_threshold
     ORDER BY stock_quantity ASC`,
  );

  return result.rows._array;
};

const productRepository = {
  getAll,
  getById,
  getByBarcode,
  getBySku,
  getByCategory,
  search,
  create,
  update,
  remove,
  getLowStock,
};

export default productRepository;
