import type { DatabaseRow } from '../../db/types';

const BACKUP_FORMAT = 'dastakpos-backup';
const BACKUP_VERSION = 2;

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

const REQUIRED_COLUMNS: Record<BackupTable, string[]> = {
  business_profile: [
    'id',
    'business_name',
    'currency_code',
    'tax_enabled',
    'tax_rate',
    'created_at',
    'updated_at',
  ],
  categories: [
    'id',
    'name',
    'is_active',
    'created_at',
    'updated_at',
  ],
  products: [
    'id',
    'name',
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
    'subtotal',
    'discount',
    'tax_amount',
    'total_amount',
    'paid_amount',
    'due_amount',
    'status',
    'created_at',
    'updated_at',
  ],
  sale_items: [
    'id',
    'sale_id',
    'product_name',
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
    'created_at',
  ],
  refunds: [
    'id',
    'sale_id',
    'amount',
    'payment_method',
    'stock_restocked',
    'created_at',
  ],
  inventory_movements: [
    'id',
    'product_id',
    'movement_type',
    'quantity',
    'created_at',
  ],
};

const NUMBER_COLUMNS: Record<BackupTable, string[]> = {
  business_profile: ['id', 'tax_enabled', 'tax_rate'],
  categories: ['id', 'is_active'],
  products: [
    'id',
    'category_id',
    'purchase_price',
    'selling_price',
    'stock_quantity',
    'low_stock_threshold',
    'is_active',
  ],
  sales: [
    'id',
    'customer_id',
    'subtotal',
    'discount',
    'tax_amount',
    'total_amount',
    'paid_amount',
    'due_amount',
  ],
  sale_items: [
    'id',
    'sale_id',
    'product_id',
    'quantity',
    'unit_price',
    'purchase_price',
    'discount',
    'tax_amount',
    'total_amount',
  ],
  payments: ['id', 'sale_id', 'amount'],
  refunds: ['id', 'sale_id', 'amount', 'stock_restocked'],
  inventory_movements: [
    'id',
    'product_id',
    'quantity',
    'reference_id',
  ],
};

const STRING_COLUMNS: Record<BackupTable, string[]> = {
  business_profile: [
    'business_name',
    'owner_name',
    'phone',
    'email',
    'address',
    'currency_code',
    'created_at',
    'updated_at',
  ],
  categories: [
    'name',
    'description',
    'created_at',
    'updated_at',
  ],
  products: [
    'name',
    'sku',
    'barcode',
    'description',
    'unit',
    'created_at',
    'updated_at',
  ],
  sales: [
    'invoice_number',
    'status',
    'notes',
    'created_at',
    'updated_at',
  ],
  sale_items: [
    'product_name',
    'sku',
    'created_at',
  ],
  payments: [
    'payment_method',
    'reference_number',
    'notes',
    'created_at',
  ],
  refunds: [
    'payment_method',
    'reference_number',
    'notes',
    'created_at',
  ],
  inventory_movements: [
    'movement_type',
    'reference_type',
    'notes',
    'created_at',
  ],
};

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

const isRecord = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isPositiveInteger = (value: unknown): value is number =>
  isFiniteNumber(value) &&
  Number.isInteger(value) &&
  value > 0;

const assertUnique = (
  values: Array<string | number>,
  description: string,
): void => {
  if (new Set(values).size !== values.length) {
    throw new Error(
      `Invalid backup data: duplicate ${description} values were found.`,
    );
  }
};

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
  const requiredColumns = REQUIRED_COLUMNS[table];
  const numberColumns = NUMBER_COLUMNS[table];
  const stringColumns = STRING_COLUMNS[table];

  return value.map((row, index) => {
    if (!isRecord(row)) {
      throw new Error(
        `Invalid backup data: ${table} row ${index + 1} is invalid.`,
      );
    }

    const rowLabel = `${table} row ${index + 1}`;
    const sanitizedRow: DatabaseRow = {};

    for (const column of requiredColumns) {
      if (
        !Object.prototype.hasOwnProperty.call(row, column) ||
        row[column] === null ||
        row[column] === undefined
      ) {
        throw new Error(
          `Invalid backup data: ${rowLabel} is missing "${column}".`,
        );
      }
    }

    for (const column of allowedColumns) {
      if (!Object.prototype.hasOwnProperty.call(row, column)) {
        continue;
      }

      const columnValue = row[column];

      if (columnValue === undefined) {
        throw new Error(
          `Invalid backup data: ${rowLabel} has an invalid "${column}" value.`,
        );
      }

      if (columnValue === null) {
        sanitizedRow[column] = null;
        continue;
      }

      if (numberColumns.includes(column)) {
        if (!isFiniteNumber(columnValue)) {
          throw new Error(
            `Invalid backup data: ${rowLabel} has an invalid numeric "${column}" value.`,
          );
        }

        sanitizedRow[column] = columnValue;
        continue;
      }

      if (stringColumns.includes(column)) {
        if (typeof columnValue !== 'string') {
          throw new Error(
            `Invalid backup data: ${rowLabel} has an invalid text "${column}" value.`,
          );
        }

        sanitizedRow[column] = columnValue;
        continue;
      }

      if (
        typeof columnValue !== 'string' &&
        typeof columnValue !== 'number'
      ) {
        throw new Error(
          `Invalid backup data: ${rowLabel} contains an unsupported "${column}" value.`,
        );
      }

      if (
        typeof columnValue === 'number' &&
        !Number.isFinite(columnValue)
      ) {
        throw new Error(
          `Invalid backup data: ${rowLabel} contains a non-finite "${column}" value.`,
        );
      }

      sanitizedRow[column] = columnValue;
    }

    if (table === 'sales') {
      // Customer records are deliberately excluded from DastakPOS backups.
      sanitizedRow.customer_id = null;
    }

    return sanitizedRow;
  });
};

const getIds = (
  rows: DatabaseRow[],
  table: BackupTable,
): Set<number> => {
  const ids = rows.map(row => {
    if (!isPositiveInteger(row.id)) {
      throw new Error(
        `Invalid backup data: ${table} contains an invalid record ID.`,
      );
    }

    return row.id;
  });

  assertUnique(ids, `${table} ID`);

  return new Set(ids);
};

const assertReference = (
  referenceId: unknown,
  availableIds: Set<number>,
  description: string,
  nullable = false,
): void => {
  if (nullable && referenceId === null) {
    return;
  }

  if (
    !isPositiveInteger(referenceId) ||
    !availableIds.has(referenceId)
  ) {
    throw new Error(
      `Invalid backup data: ${description} references a record that does not exist.`,
    );
  }
};

const validateDomainRules = (data: BackupData): void => {
  if (data.business_profile.length > 1) {
    throw new Error(
      'The backup contains multiple business profiles.',
    );
  }

  if (
    data.business_profile.some(
      profile => profile.id !== 1,
    )
  ) {
    throw new Error(
      'Invalid backup data: the business profile ID must be 1.',
    );
  }

  const categoryIds = getIds(data.categories, 'categories');
  const productIds = getIds(data.products, 'products');
  const saleIds = getIds(data.sales, 'sales');

  getIds(data.business_profile, 'business_profile');
  getIds(data.sale_items, 'sale_items');
  getIds(data.payments, 'payments');
  getIds(data.refunds, 'refunds');
  getIds(data.inventory_movements, 'inventory_movements');

  assertUnique(
    data.categories.map(row =>
      String(row.name).trim().toLowerCase(),
    ),
    'category name',
  );

  assertUnique(
    data.sales.map(row => String(row.invoice_number)),
    'invoice number',
  );

  assertUnique(
    data.products
      .map(row => row.sku)
      .filter(
        (value): value is string =>
          typeof value === 'string' && value.length > 0,
      ),
    'product SKU',
  );

  assertUnique(
    data.products
      .map(row => row.barcode)
      .filter(
        (value): value is string =>
          typeof value === 'string' && value.length > 0,
      ),
    'product barcode',
  );

  for (const profile of data.business_profile) {
    if (
      ![0, 1].includes(Number(profile.tax_enabled)) ||
      Number(profile.tax_rate) < 0 ||
      Number(profile.tax_rate) > 100
    ) {
      throw new Error(
        'Invalid backup data: business tax settings are invalid.',
      );
    }
  }

  for (const category of data.categories) {
    if (![0, 1].includes(Number(category.is_active))) {
      throw new Error(
        'Invalid backup data: category active status is invalid.',
      );
    }
  }

  for (const product of data.products) {
    if (
      Number(product.purchase_price) < 0 ||
      Number(product.selling_price) < 0 ||
      Number(product.stock_quantity) < 0 ||
      Number(product.low_stock_threshold) < 0 ||
      ![0, 1].includes(Number(product.is_active))
    ) {
      throw new Error(
        `Invalid backup data: product "${String(product.name)}" contains invalid values.`,
      );
    }

    assertReference(
      product.category_id,
      categoryIds,
      `Product "${String(product.name)}" category`,
      true,
    );
  }

  const validStatuses = [
    'completed',
    'pending',
    'cancelled',
    'refunded',
  ];

  for (const sale of data.sales) {
    if (
      !validStatuses.includes(String(sale.status)) ||
      Number(sale.subtotal) < 0 ||
      Number(sale.discount) < 0 ||
      Number(sale.tax_amount) < 0 ||
      Number(sale.total_amount) < 0 ||
      Number(sale.paid_amount) < 0 ||
      Number(sale.due_amount) < 0
    ) {
      throw new Error(
        `Invalid backup data: invoice "${String(sale.invoice_number)}" contains invalid values.`,
      );
    }
  }

  for (const item of data.sale_items) {
    assertReference(
      item.sale_id,
      saleIds,
      'Sale item sale',
    );

    assertReference(
      item.product_id,
      productIds,
      'Sale item product',
      true,
    );

    if (
      Number(item.quantity) <= 0 ||
      Number(item.unit_price) < 0 ||
      Number(item.purchase_price) < 0 ||
      Number(item.discount) < 0 ||
      Number(item.tax_amount) < 0 ||
      Number(item.total_amount) < 0
    ) {
      throw new Error(
        'Invalid backup data: a sale item contains invalid amounts or quantity.',
      );
    }
  }

  const validPaymentMethods = ['cash', 'card', 'bank', 'other'];

  for (const payment of data.payments) {
    assertReference(payment.sale_id, saleIds, 'Payment sale');

    if (
      Number(payment.amount) <= 0 ||
      !validPaymentMethods.includes(
        String(payment.payment_method),
      )
    ) {
      throw new Error(
        'Invalid backup data: a payment contains an invalid amount or method.',
      );
    }
  }

  for (const refund of data.refunds) {
    assertReference(refund.sale_id, saleIds, 'Refund sale');

    if (
      Number(refund.amount) <= 0 ||
      !validPaymentMethods.includes(
        String(refund.payment_method),
      ) ||
      ![0, 1].includes(Number(refund.stock_restocked))
    ) {
      throw new Error(
        'Invalid backup data: a refund contains invalid values.',
      );
    }
  }

  const validMovementTypes = [
    'opening',
    'purchase',
    'sale',
    'adjustment',
    'return',
  ];

  for (const movement of data.inventory_movements) {
    assertReference(
      movement.product_id,
      productIds,
      'Inventory movement product',
    );

    if (
      !validMovementTypes.includes(
        String(movement.movement_type),
      ) ||
      Number(movement.quantity) === 0
    ) {
      throw new Error(
        'Invalid backup data: an inventory movement contains invalid values.',
      );
    }
  }
};

export const validateBackup = (value: unknown): BackupFile => {
  if (!isRecord(value)) {
    throw new Error(
      'The selected file is not a valid DastakPOS backup.',
    );
  }

  if (
    value.format !== BACKUP_FORMAT ||
    (value.version !== 1 && value.version !== BACKUP_VERSION) ||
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

  validateDomainRules(backup.data);

  return backup;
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