
import database from '../connection/database';
import type { SQLiteValue } from 'react-native-nitro-sqlite';
import type {
  Customer,
  CreateCustomerInput,
  UpdateCustomerInput,
} from '../../types/customer';

type DatabaseRow<T> = T & Record<string, SQLiteValue>;

const getAll = async (): Promise<Customer[]> => {
  const result = await database.executeAsync<DatabaseRow<Customer>>(
    'SELECT * FROM customers ORDER BY name COLLATE NOCASE ASC',
  );

  return result.rows._array;
};

const getById = async (id: number): Promise<Customer | null> => {
  const result = await database.executeAsync<DatabaseRow<Customer>>(
    'SELECT * FROM customers WHERE id = ? LIMIT 1',
    [id],
  );

  return result.rows._array[0] ?? null;
};

const search = async (keyword: string): Promise<Customer[]> => {
  const term = `%${keyword.trim()}%`;

  const result = await database.executeAsync<DatabaseRow<Customer>>(
    `SELECT * FROM customers
     WHERE name LIKE ?
        OR phone LIKE ?
        OR email LIKE ?
     ORDER BY name COLLATE NOCASE ASC`,
    [term, term, term],
  );

  return result.rows._array;
};

const create = async (
  input: CreateCustomerInput,
): Promise<number> => {
  const name = input.name.trim();

  if (!name) {
    throw new Error('Customer name is required.');
  }

  const result = await database.executeAsync(
    `INSERT INTO customers (
      name, phone, email, address, notes
    ) VALUES (?, ?, ?, ?, ?)`,
    [
      name,
      input.phone?.trim() || null,
      input.email?.trim() || null,
      input.address?.trim() || null,
      input.notes?.trim() || null,
    ],
  );

  if (!result.insertId) {
    throw new Error('Failed to create customer.');
  }

  return result.insertId;
};

const update = async (
  id: number,
  input: UpdateCustomerInput,
): Promise<void> => {
  const fields: string[] = [];
  const values: (string | number | null)[] = [];

  if (input.name !== undefined) {
    const name = input.name.trim();

    if (!name) {
      throw new Error('Customer name cannot be empty.');
    }

    fields.push('name = ?');
    values.push(name);
  }

  const optionalFields = [
    ['phone', input.phone],
    ['email', input.email],
    ['address', input.address],
    ['notes', input.notes],
  ] as const;

  for (const [column, value] of optionalFields) {
    if (value !== undefined) {
      fields.push(`${column} = ?`);
      values.push(value?.trim() || null);
    }
  }

  if (!fields.length) {
    return;
  }

  fields.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);

  const result = await database.executeAsync(
    `UPDATE customers
     SET ${fields.join(', ')}
     WHERE id = ?`,
    values,
  );

  if (result.rowsAffected === 0) {
    throw new Error('Customer not found.');
  }
};

const remove = async (id: number): Promise<void> => {
  const result = await database.executeAsync(
    'DELETE FROM customers WHERE id = ?',
    [id],
  );

  if (result.rowsAffected === 0) {
    throw new Error('Customer not found.');
  }
};

const customerRepository = {
  getAll,
  getById,
  search,
  create,
  update,
  remove,
};

export default customerRepository;
