import RNFS from 'react-native-fs';
import {
  errorCodes,
  isErrorWithCode,
  keepLocalCopy,
  pick,
  saveDocuments,
} from '@react-native-documents/picker';
import type {
  SQLiteValue,
  Transaction,
} from 'react-native-nitro-sqlite';

import database from '../../db/connection/database';
import type { DatabaseRow } from '../../db/types';

const BACKUP_FORMAT = 'dastakpos-backup';
const BACKUP_VERSION = 2;
const MAX_BACKUP_SIZE = 25 * 1024 * 1024;

const BACKUP_TABLES = {
  business_profile: [
    'id',
    'business_name',
    'owner_name',
    'phone',
    'email',
    'address',
    'currency_code',
    'tax_enabled',
    'tax_rate',
    'created_at',
    'updated_at',
  ],
  categories: [
    'id',
    'name',
    'description',
    'is_active',
    'created_at',
    'updated_at',
  ],
  products: [
    'id',
    'category_id',
    'name',
    'sku',
    'barcode',
    'description',
    'purchase_price',
    'selling_price',
    'stock_quantity',
    'low_stock_threshold',
    'unit',
    'is_active',
    'created_at',
    'updated_at',
  ],
  sales: [
    'id',
    'invoice_number',
    'customer_id',
    'subtotal',
    'discount',
    'tax_amount',
    'total_amount',
    'paid_amount',
    'due_amount',
    'status',
    'notes',
    'created_at',
    'updated_at',
  ],
  sale_items: [
    'id',
    'sale_id',
    'product_id',
    'product_name',
    'sku',
    'quantity',
    'unit_price',
    'purchase_price',
    'discount',
    'tax_amount',
    'total_amount',
    'created_at',
  ],
  payments: [
    'id',
    'sale_id',
    'amount',
    'payment_method',
    'reference_number',
    'notes',
    'created_at',
  ],
  refunds: [
    'id',
    'sale_id',
    'amount',
    'payment_method',
    'reference_number',
    'notes',
    'stock_restocked',
    'created_at',
  ],
  inventory_movements: [
    'id',
    'product_id',
    'movement_type',
    'quantity',
    'reference_type',
    'reference_id',
    'notes',
    'created_at',
  ],
} as const;

type BackupTable = keyof typeof BACKUP_TABLES;

export interface BackupData {
  business_profile: DatabaseRow[];
  categories: DatabaseRow[];
  products: DatabaseRow[];
  sales: DatabaseRow[];
  sale_items: DatabaseRow[];
  payments: DatabaseRow[];
  refunds: DatabaseRow[];
  inventory_movements: DatabaseRow[];
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  app: 'DastakPOS';
  exportedAt: string;
  data: BackupData;
}

export interface BackupSummary {
  exportedAt: string;
  categories: number;
  products: number;
  sales: number;
  saleItems: number;
  payments: number;
  refunds: number;
  inventoryMovements: number;
}

const getTableRows = async (
  table: BackupTable,
): Promise<DatabaseRow[]> => {
  const result = await database.executeAsync<DatabaseRow>(
    `SELECT * FROM ${table}`,
  );

  return result.rows._array;
};

const createBackupPayload = async (): Promise<BackupFile> => {
  const [
    business_profile,
    categories,
    products,
    sales,
    sale_items,
    payments,
    refunds,
    inventory_movements,
  ] = await Promise.all([
    getTableRows('business_profile'),
    getTableRows('categories'),
    getTableRows('products'),
    getTableRows('sales'),
    getTableRows('sale_items'),
    getTableRows('payments'),
    getTableRows('refunds'),
    getTableRows('inventory_movements'),
  ]);

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: 'DastakPOS',
    exportedAt: new Date().toISOString(),
    data: {
      business_profile,
      categories,
      products,
      sales,
      sale_items,
      payments,
      refunds,
      inventory_movements,
    },
  };
};

const getFileName = (): string => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

  return `dastakpos-backup-${timestamp}.json`;
};

export const createAndExportBackup = async (): Promise<void> => {
  const backup = await createBackupPayload();
  const fileName = getFileName();
  const filePath = `${RNFS.CachesDirectoryPath}/${fileName}`;

  try {
    await RNFS.writeFile(
      filePath,
      JSON.stringify(backup, null, 2),
      'utf8',
    );

    const [savedFile] = await saveDocuments({
      sourceUris: [`file://${filePath}`],
      fileName,
      mimeType: 'application/json',
    });

    if (savedFile?.error) {
      throw new Error(savedFile.error);
    }
  } finally {
    const fileExists = await RNFS.exists(filePath);

    if (fileExists) {
      await RNFS.unlink(filePath);
    }
  }
};

const isRecord = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value);

const sanitizeRows = (
  value: unknown,
  table: BackupTable,
): DatabaseRow[] => {
  if (!Array.isArray(value)) {
    throw new Error(
      `Invalid backup data: ${table} must be an array.`,
    );
  }

  const allowedColumns = BACKUP_TABLES[table] as readonly string[];

  return value.map((row, index) => {
    if (!isRecord(row)) {
      throw new Error(
        `Invalid backup data: ${table} row ${index + 1} is invalid.`,
      );
    }

    const sanitizedRow: DatabaseRow = {};

    allowedColumns.forEach(column => {
      const columnValue = row[column];

      if (
        columnValue === null ||
        typeof columnValue === 'string' ||
        typeof columnValue === 'number'
      ) {
        sanitizedRow[column] = columnValue;
      }
    });

    if (table === 'sales') {
      sanitizedRow.customer_id = null;
    }

    return sanitizedRow;
  });
};

const validateBackup = (value: unknown): BackupFile => {
  if (!isRecord(value)) {
    throw new Error(
      'The selected file is not a valid DastakPOS backup.',
    );
  }

  if (
    value.format !== BACKUP_FORMAT ||
    (value.version !== 1 && value.version !== 2) ||
    value.app !== 'DastakPOS'
  ) {
    throw new Error(
      'Unsupported backup file. Select a backup created by DastakPOS.',
    );
  }

  if (!isRecord(value.data)) {
    throw new Error(
      'The backup file does not contain valid data.',
    );
  }

  const data = value.data;

  const refunds =
    value.version === 1
      ? []
      : sanitizeRows(data.refunds, 'refunds');

  const backup: BackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: 'DastakPOS',
    exportedAt:
      typeof value.exportedAt === 'string'
        ? value.exportedAt
        : 'Unknown date',
    data: {
      business_profile: sanitizeRows(
        data.business_profile,
        'business_profile',
      ),
      categories: sanitizeRows(data.categories, 'categories'),
      products: sanitizeRows(data.products, 'products'),
      sales: sanitizeRows(data.sales, 'sales'),
      sale_items: sanitizeRows(data.sale_items, 'sale_items'),
      payments: sanitizeRows(data.payments, 'payments'),
      refunds,
      inventory_movements: sanitizeRows(
        data.inventory_movements,
        'inventory_movements',
      ),
    },
  };

  if (backup.data.business_profile.length > 1) {
    throw new Error(
      'The backup contains multiple business profiles.',
    );
  }

  return backup;
};

const getLocalFilePath = (uri: string): string =>
  uri.startsWith('file://')
    ? decodeURIComponent(uri.replace(/^file:\/\//, ''))
    : uri;

export const selectBackupFile = async (): Promise<BackupFile | null> => {
  try {
    const [selectedFile] = await pick({
      mode: 'import',
      type: ['application/json', 'public.json'],
    });

    if (!selectedFile) {
      return null;
    }

    if (selectedFile.hasRequestedType === false) {
      throw new Error('Please select a JSON backup file.');
    }

    if (
      selectedFile.size !== null &&
      selectedFile.size > MAX_BACKUP_SIZE
    ) {
      throw new Error(
        'Backup file is too large. Maximum size is 25 MB.',
      );
    }

    const [localCopy] = await keepLocalCopy({
      destination: 'cachesDirectory',
      files: [
        {
          uri: selectedFile.uri,
          fileName: selectedFile.name || 'dastakpos-backup.json',
        },
      ],
    });

    if (localCopy.status === 'error') {
      throw new Error(localCopy.copyError);
    }

    const filePath = getLocalFilePath(localCopy.localUri);

    try {
      const fileContent = await RNFS.readFile(filePath, 'utf8');
      const parsedContent: unknown = JSON.parse(fileContent);

      return validateBackup(parsedContent);
    } finally {
      const fileExists = await RNFS.exists(filePath);

      if (fileExists) {
        await RNFS.unlink(filePath);
      }
    }
  } catch (error) {
    if (
      isErrorWithCode(error) &&
      error.code === errorCodes.OPERATION_CANCELED
    ) {
      return null;
    }

    throw error;
  }
};

const insertRows = async (
  transaction: Transaction,
  table: BackupTable,
  rows: DatabaseRow[],
): Promise<void> => {
  const allowedColumns = BACKUP_TABLES[table] as readonly string[];

  for (const row of rows) {
    const columns = allowedColumns.filter(column =>
      Object.prototype.hasOwnProperty.call(row, column),
    );

    if (columns.length === 0) {
      continue;
    }

    const placeholders = columns.map(() => '?').join(', ');

    const values = columns.map(
      column => row[column] as SQLiteValue,
    );

    await transaction.executeAsync(
      `INSERT INTO ${table} (${columns.join(', ')})
       VALUES (${placeholders})`,
      values,
    );
  }
};

export const restoreBackup = async (
  backup: BackupFile,
): Promise<void> => {
  const validatedBackup = validateBackup(backup);

  await database.transaction(async transaction => {
    await transaction.executeAsync(
      'DELETE FROM inventory_movements',
    );
    await transaction.executeAsync('DELETE FROM refunds');
    await transaction.executeAsync('DELETE FROM payments');
    await transaction.executeAsync('DELETE FROM sale_items');
    await transaction.executeAsync('DELETE FROM sales');
    await transaction.executeAsync('DELETE FROM products');
    await transaction.executeAsync('DELETE FROM categories');
    await transaction.executeAsync(
      'DELETE FROM business_profile',
    );

    await insertRows(
      transaction,
      'business_profile',
      validatedBackup.data.business_profile,
    );

    await insertRows(
      transaction,
      'categories',
      validatedBackup.data.categories,
    );

    await insertRows(
      transaction,
      'products',
      validatedBackup.data.products,
    );

    await insertRows(
      transaction,
      'sales',
      validatedBackup.data.sales,
    );

    await insertRows(
      transaction,
      'sale_items',
      validatedBackup.data.sale_items,
    );

    await insertRows(
      transaction,
      'payments',
      validatedBackup.data.payments,
    );

    await insertRows(
      transaction,
      'refunds',
      validatedBackup.data.refunds,
    );

    await insertRows(
      transaction,
      'inventory_movements',
      validatedBackup.data.inventory_movements,
    );
  });
};

export const getBackupSummary = (
  backup: BackupFile,
): BackupSummary => ({
  exportedAt: backup.exportedAt,
  categories: backup.data.categories.length,
  products: backup.data.products.length,
  sales: backup.data.sales.length,
  saleItems: backup.data.sale_items.length,
  payments: backup.data.payments.length,
  refunds: backup.data.refunds.length,
  inventoryMovements: backup.data.inventory_movements.length,
});

export const isBackupPickerCancellation = (
  error: unknown,
): boolean =>
  isErrorWithCode(error) &&
  error.code === errorCodes.OPERATION_CANCELED;

const backupService = {
  createAndExportBackup,
  selectBackupFile,
  restoreBackup,
  getBackupSummary,
};

export default backupService;