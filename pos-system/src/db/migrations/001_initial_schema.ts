const initialSchemaMigration = {
  version: 1,
  name: 'initial_schema',

  statements: [
    `CREATE TABLE IF NOT EXISTS business_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      business_name TEXT NOT NULL,
      owner_name TEXT,
      phone TEXT,
      email TEXT,
      address TEXT,
      currency_code TEXT NOT NULL DEFAULT 'PKR',
      tax_enabled INTEGER NOT NULL DEFAULT 0,
      tax_rate REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,

    `CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,

    `CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name
      ON categories(name COLLATE NOCASE)`,

    `CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER,
      name TEXT NOT NULL,
      sku TEXT,
      barcode TEXT,
      description TEXT,
      purchase_price REAL NOT NULL DEFAULT 0,
      selling_price REAL NOT NULL DEFAULT 0,
      stock_quantity REAL NOT NULL DEFAULT 0,
      low_stock_threshold REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'piece',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (category_id) REFERENCES categories(id)
        ON DELETE SET NULL
    )`,

    `CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku
      ON products(sku)
      WHERE sku IS NOT NULL AND sku != ''`,

    `CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode
      ON products(barcode)
      WHERE barcode IS NOT NULL AND barcode != ''`,

    `CREATE INDEX IF NOT EXISTS idx_products_category
      ON products(category_id)`,

    `CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      address TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,

    `CREATE INDEX IF NOT EXISTS idx_customers_phone
      ON customers(phone)`,

    `CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER,
      subtotal REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      due_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'completed'
        CHECK (status IN ('completed', 'pending', 'cancelled', 'refunded')),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (customer_id) REFERENCES customers(id)
        ON DELETE SET NULL
    )`,

    `CREATE INDEX IF NOT EXISTS idx_sales_created_at
      ON sales(created_at)`,

    `CREATE INDEX IF NOT EXISTS idx_sales_customer
      ON sales(customer_id)`,

    `CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      product_id INTEGER,
      product_name TEXT NOT NULL,
      sku TEXT,
      quantity REAL NOT NULL,
      unit_price REAL NOT NULL,
      purchase_price REAL NOT NULL DEFAULT 0,
      discount REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sale_id) REFERENCES sales(id)
        ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id)
        ON DELETE SET NULL
    )`,

    `CREATE INDEX IF NOT EXISTS idx_sale_items_sale
      ON sale_items(sale_id)`,

    `CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'cash'
        CHECK (payment_method IN ('cash', 'card', 'bank', 'other')),
      reference_number TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sale_id) REFERENCES sales(id)
        ON DELETE CASCADE
    )`,

    `CREATE INDEX IF NOT EXISTS idx_payments_sale
      ON payments(sale_id)`,

    `CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      movement_type TEXT NOT NULL
        CHECK (movement_type IN ('opening', 'purchase', 'sale', 'adjustment', 'return')),
      quantity REAL NOT NULL,
      reference_type TEXT,
      reference_id INTEGER,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products(id)
        ON DELETE RESTRICT
    )`,

    `CREATE INDEX IF NOT EXISTS idx_inventory_product
      ON inventory_movements(product_id)`,

    `CREATE INDEX IF NOT EXISTS idx_inventory_created_at
      ON inventory_movements(created_at)`,
  ],
};

export default initialSchemaMigration;