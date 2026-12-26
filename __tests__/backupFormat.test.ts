import {
  getBackupSummary,
  validateBackup,
} from '../src/services/backup/backupFormat';

const createValidBackup = (): Record<string, any> => ({
  format: 'dastakpos-backup',
  version: 2,
  app: 'DastakPOS',
  exportedAt: '2026-12-26T09:00:00.000Z',
  data: {
    business_profile: [],
    categories: [
      {
        id: 1,
        name: 'General',
        description: null,
        is_active: 1,
        created_at: '2026-12-26 09:00:00',
        updated_at: '2026-12-26 09:00:00',
      },
    ],
    products: [
      {
        id: 10,
        category_id: 1,
        name: 'Test product',
        sku: 'SKU-001',
        barcode: '123456',
        description: null,
        purchase_price: 50,
        selling_price: 100,
        stock_quantity: 10,
        low_stock_threshold: 2,
        unit: 'piece',
        is_active: 1,
        created_at: '2026-12-26 09:00:00',
        updated_at: '2026-12-26 09:00:00',
      },
    ],
    sales: [
      {
        id: 100,
        invoice_number: 'INV-100',
        customer_id: 25,
        subtotal: 100,
        discount: 0,
        tax_amount: 0,
        total_amount: 100,
        paid_amount: 100,
        due_amount: 0,
        status: 'completed',
        notes: null,
        created_at: '2026-12-26 09:00:00',
        updated_at: '2026-12-26 09:00:00',
      },
    ],
    sale_items: [
      {
        id: 200,
        sale_id: 100,
        product_id: 10,
        product_name: 'Test product',
        sku: 'SKU-001',
        quantity: 1,
        unit_price: 100,
        purchase_price: 50,
        discount: 0,
        tax_amount: 0,
        total_amount: 100,
        created_at: '2026-12-26 09:00:00',
      },
    ],
    payments: [
      {
        id: 300,
        sale_id: 100,
        amount: 100,
        payment_method: 'cash',
        reference_number: null,
        notes: null,
        created_at: '2026-12-26 09:00:00',
      },
    ],
    refunds: [],
    inventory_movements: [
      {
        id: 400,
        product_id: 10,
        movement_type: 'opening',
        quantity: 10,
        reference_type: null,
        reference_id: null,
        notes: null,
        created_at: '2026-12-26 09:00:00',
      },
    ],
  },
});

describe('DastakPOS backup validation', () => {
  test('accepts a valid backup', () => {
    const backup = validateBackup(createValidBackup());

    expect(backup.format).toBe('dastakpos-backup');
    expect(backup.version).toBe(2);
    expect(backup.data.products).toHaveLength(1);
    expect(backup.data.sales).toHaveLength(1);
  });

  test('rejects an unsupported backup format', () => {
    const backup = createValidBackup();
    backup.format = 'unknown-backup';

    expect(() => validateBackup(backup)).toThrow(
      'Unsupported backup file',
    );
  });

  test('rejects a product missing a required field', () => {
    const backup = createValidBackup();

    delete backup.data.products[0].name;

    expect(() => validateBackup(backup)).toThrow(
      'missing "name"',
    );
  });

  test('rejects products referencing missing categories', () => {
    const backup = createValidBackup();

    backup.data.products[0].category_id = 999;

    expect(() => validateBackup(backup)).toThrow(
      'references a record that does not exist',
    );
  });

  test('rejects sale items referencing missing sales', () => {
    const backup = createValidBackup();

    backup.data.sale_items[0].sale_id = 999;

    expect(() => validateBackup(backup)).toThrow(
      'references a record that does not exist',
    );
  });

  test('rejects invalid payment methods', () => {
    const backup = createValidBackup();

    backup.data.payments[0].payment_method = 'crypto';

    expect(() => validateBackup(backup)).toThrow(
      'invalid amount or method',
    );
  });

  test('rejects non-finite numeric values', () => {
    const backup = createValidBackup();

    backup.data.products[0].selling_price = Infinity;

    expect(() => validateBackup(backup)).toThrow(
      'invalid numeric "selling_price"',
    );
  });

  test('converts legacy version 1 backups without refunds', () => {
    const backup = createValidBackup();

    backup.version = 1;
    delete backup.data.refunds;

    const validated = validateBackup(backup);

    expect(validated.version).toBe(2);
    expect(validated.data.refunds).toEqual([]);
  });

  test('does not restore customer references', () => {
    const backup = createValidBackup();

    const validated = validateBackup(backup);

    expect(validated.data.sales[0].customer_id).toBeNull();
  });

  test('provides accurate backup summary counts', () => {
    const backup = validateBackup(createValidBackup());
    const summary = getBackupSummary(backup);

    expect(summary.products).toBe(1);
    expect(summary.categories).toBe(1);
    expect(summary.sales).toBe(1);
    expect(summary.saleItems).toBe(1);
    expect(summary.payments).toBe(1);
    expect(summary.refunds).toBe(0);
    expect(summary.inventoryMovements).toBe(1);
  });
});