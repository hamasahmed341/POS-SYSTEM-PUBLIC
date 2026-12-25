
import database from '../connection/database';
import type {
  Category,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '../../types/category';

const getAll = async (
  includeInactive = false,
): Promise<Category[]> => {
  const query = includeInactive
    ? 'SELECT * FROM categories ORDER BY name COLLATE NOCASE ASC'
    : 'SELECT * FROM categories WHERE is_active = 1 ORDER BY name COLLATE NOCASE ASC';

  const result = await database.executeAsync<Category>(query);

  return result.rows._array;
};

const getById = async (id: number): Promise<Category | null> => {
  const result = await database.executeAsync<Category>(
    'SELECT * FROM categories WHERE id = ? LIMIT 1',
    [id],
  );

  return result.rows._array[0] ?? null;
};

const create = async (
  input: CreateCategoryInput,
): Promise<number> => {
  const name = input.name.trim();

  if (!name) {
    throw new Error('Category name is required.');
  }

  const result = await database.executeAsync(
    `INSERT INTO categories (name, description)
     VALUES (?, ?)`,
    [name, input.description?.trim() || null],
  );

  if (!result.insertId) {
    throw new Error('Failed to create category.');
  }

  return result.insertId;
};

const update = async (
  id: number,
  input: UpdateCategoryInput,
): Promise<void> => {
  const fields: string[] = [];
  const values: (string | number | null)[] = [];

  if (input.name !== undefined) {
    const name = input.name.trim();

    if (!name) {
      throw new Error('Category name cannot be empty.');
    }

    fields.push('name = ?');
    values.push(name);
  }

  if (input.description !== undefined) {
    fields.push('description = ?');
    values.push(input.description?.trim() || null);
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
    `UPDATE categories
     SET ${fields.join(', ')}
     WHERE id = ?`,
    values,
  );

  if (result.rowsAffected === 0) {
    throw new Error('Category not found.');
  }
};

const remove = async (id: number): Promise<void> => {
  const result = await database.executeAsync(
    `UPDATE categories
     SET is_active = 0,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [id],
  );

  if (result.rowsAffected === 0) {
    throw new Error('Category not found.');
  }
};

const categoryRepository = {
  getAll,
  getById,
  create,
  update,
  remove,
};

export default categoryRepository;
