const refundsMigration = {
  version: 2,
  name: 'refunds',

  statements: [
    `CREATE TABLE IF NOT EXISTS refunds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      payment_method TEXT NOT NULL
        CHECK (payment_method IN ('cash', 'card', 'bank', 'other')),
      reference_number TEXT,
      notes TEXT,
      stock_restocked INTEGER NOT NULL DEFAULT 1
        CHECK (stock_restocked IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sale_id) REFERENCES sales(id)
        ON DELETE CASCADE
    )`,

    `CREATE INDEX IF NOT EXISTS idx_refunds_sale
      ON refunds(sale_id)`,

    `CREATE INDEX IF NOT EXISTS idx_refunds_created_at
      ON refunds(created_at)`,
  ],
};

export default refundsMigration;