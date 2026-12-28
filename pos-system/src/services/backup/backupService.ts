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

import {
  getBackupSummary,
  validateBackup,
} from './backupFormat';
import type {
  BackupFile,
  BackupSummary,
} from './backupFormat';

export {
  getBackupSummary,
  validateBackup,
};

export type {
  BackupFile,
  BackupSummary,
};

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

interface ForeignKeyCheckRow extends Record<string, SQLiteValue> {
  table: string;
  rowid: number;
  parent: string;
  fkid: number;
}

const getTableRows = async (
  transaction: Transaction,
  table: BackupTable,
): Promise<DatabaseRow[]> => {
  const result = await transaction.executeAsync<DatabaseRow>(
    `SELECT * FROM ${table}`,
  );

  return result.rows._array;
};

const createBackupPayload = async (): Promise<BackupFile> => {
  const data = await database.transaction(async transaction => {
    const business_profile = await getTableRows(
      transaction,
      'business_profile',
    );
    const categories = await getTableRows(
      transaction,
      'categories',
    );
    const products = await getTableRows(
      transaction,
      'products',
    );
    const sales = await getTableRows(
      transaction,
      'sales',
    );
    const sale_items = await getTableRows(
      transaction,
      'sale_items',
    );
    const payments = await getTableRows(
      transaction,
      'payments',
    );
    const refunds = await getTableRows(
      transaction,
      'refunds',
    );
    const inventory_movements = await getTableRows(
      transaction,
      'inventory_movements',
    );

    return {
      business_profile,
      categories,
      products,
      sales,
      sale_items,
      payments,
      refunds,
      inventory_movements,
    };
  });

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: 'DastakPOS',
    exportedAt: new Date().toISOString(),
    data,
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
      const fileStats = await RNFS.stat(filePath);

      if (Number(fileStats.size) > MAX_BACKUP_SIZE) {
        throw new Error(
          'Backup file is too large. Maximum size is 25 MB.',
        );
      }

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

const clearCurrentBusinessData = async (
  transaction: Transaction,
): Promise<void> => {
  const tables: BackupTable[] = [
    'inventory_movements',
    'refunds',
    'payments',
    'sale_items',
    'sales',
    'products',
    'categories',
    'business_profile',
  ];

  for (const table of tables) {
    await transaction.executeAsync(`DELETE FROM ${table}`);
  }
};

export const restoreBackup = async (
  backup: BackupFile,
): Promise<void> => {
  const validatedBackup = validateBackup(backup);

  await database.transaction(async transaction => {
    await clearCurrentBusinessData(transaction);

    const restoreOrder: BackupTable[] = [
      'business_profile',
      'categories',
      'products',
      'sales',
      'sale_items',
      'payments',
      'refunds',
      'inventory_movements',
    ];

    for (const table of restoreOrder) {
      await insertRows(
        transaction,
        table,
        validatedBackup.data[table],
      );
    }

    const integrityResult =
      await transaction.executeAsync<ForeignKeyCheckRow>(
        'PRAGMA foreign_key_check',
      );

    if (integrityResult.rows._array.length > 0) {
      throw new Error(
        'Backup restore failed because the restored data contains invalid references. Your previous data has been preserved.',
      );
    }
  });
};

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