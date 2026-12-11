export const PERMISSION_CATALOG = [
  // Dashboard
  {
    code: "dashboard.read",
    name: "View dashboard",
    description: "View the POS dashboard and operational summary.",
    module: "dashboard",
  },

  // Products
  {
    code: "products.read",
    name: "View products",
    description: "View products and product details.",
    module: "products",
  },
  {
    code: "products.create",
    name: "Create products",
    description: "Create new products.",
    module: "products",
  },
  {
    code: "products.update",
    name: "Update products",
    description: "Update existing product details.",
    module: "products",
  },
  {
    code: "products.delete",
    name: "Delete products",
    description: "Delete or archive products.",
    module: "products",
  },

  // Categories
  {
    code: "categories.read",
    name: "View categories",
    description: "View product categories.",
    module: "categories",
  },
  {
    code: "categories.create",
    name: "Create categories",
    description: "Create product categories.",
    module: "categories",
  },
  {
    code: "categories.update",
    name: "Update categories",
    description: "Update product categories.",
    module: "categories",
  },
  {
    code: "categories.delete",
    name: "Delete categories",
    description: "Delete product categories.",
    module: "categories",
  },

  // Inventory
  {
    code: "inventory.read",
    name: "View inventory",
    description: "View stock levels and inventory movements.",
    module: "inventory",
  },
  {
    code: "inventory.adjust",
    name: "Adjust inventory",
    description: "Manually adjust product stock.",
    module: "inventory",
  },
  {
    code: "inventory.transfer",
    name: "Transfer inventory",
    description: "Transfer stock between stores.",
    module: "inventory",
  },

  // Sales
  {
    code: "sales.read",
    name: "View sales",
    description: "View sales and transaction details.",
    module: "sales",
  },
  {
    code: "sales.create",
    name: "Create sales",
    description: "Create and complete POS sales.",
    module: "sales",
  },
  {
    code: "sales.void",
    name: "Void sales",
    description: "Void completed sales where permitted.",
    module: "sales",
  },
  {
    code: "sales.return",
    name: "Return sale items",
    description: "Create returns for eligible completed sales.",
    module: "sales",
  },
  {
    code: "sales.refund",
    name: "Refund sales",
    description: "Authorize and process refunds for returned sale items.",
    module: "sales",
  },

  // Payments
  {
    code: "payments.read",
    name: "View payments",
    description: "View payment records.",
    module: "payments",
  },
  {
    code: "payments.record",
    name: "Record payments",
    description: "Record payments against sales.",
    module: "payments",
  },
  {
    code: "payments.refund",
    name: "Refund payments",
    description: "Process payment-level refunds.",
    module: "payments",
  },

  // Shifts
  {
    code: "shifts.read",
    name: "View shifts",
    description: "View cashier shifts.",
    module: "shifts",
  },
  {
    code: "shifts.open",
    name: "Open shifts",
    description: "Open a cashier shift.",
    module: "shifts",
  },
  {
    code: "shifts.close",
    name: "Close shifts",
    description: "Close a cashier shift.",
    module: "shifts",
  },

  // Reports
  {
    code: "reports.read",
    name: "View reports",
    description: "View business and operational reports.",
    module: "reports",
  },
  {
    code: "reports.export",
    name: "Export reports",
    description: "Export business and operational reports.",
    module: "reports",
  },

  // Users
  {
    code: "users.read",
    name: "View users",
    description: "View tenant users and their assignments.",
    module: "users",
  },
  {
    code: "users.create",
    name: "Create users",
    description: "Create tenant users.",
    module: "users",
  },
  {
    code: "users.update",
    name: "Update users",
    description: "Update tenant user details.",
    module: "users",
  },
  {
    code: "users.manage",
    name: "Manage users",
    description: "Manage tenant users and their store assignments.",
    module: "users",
  },

  // Roles and permissions
  {
    code: "roles.read",
    name: "View roles",
    description: "View tenant roles and their permissions.",
    module: "roles",
  },
  {
    code: "roles.manage",
    name: "Manage roles",
    description: "Create roles and assign permissions to roles.",
    module: "roles",
  },

  // Stores
  {
    code: "stores.read",
    name: "View stores",
    description: "View tenant stores.",
    module: "stores",
  },
  {
    code: "stores.manage",
    name: "Manage stores",
    description: "Create and update tenant stores.",
    module: "stores",
  },

  // Terminals
  {
    code: "terminals.read",
    name: "View terminals",
    description: "View POS terminals.",
    module: "terminals",
  },
  {
    code: "terminals.manage",
    name: "Manage terminals",
    description: "Create, update, and deactivate POS terminals.",
    module: "terminals",
  },

  // Settings
  {
    code: "settings.read",
    name: "View settings",
    description: "View tenant business settings.",
    module: "settings",
  },
  {
    code: "settings.update",
    name: "Update settings",
    description: "Update tenant business settings.",
    module: "settings",
  },

  // Suppliers
  {
    code: "suppliers.read",
    name: "View suppliers",
    description: "View tenant business suppliers.",
    module: "suppliers",
  },
  {
    code: "suppliers.create",
    name: "Create suppliers",
    description: "Create tenant business suppliers.",
    module: "suppliers",
  },
  {
    code: "suppliers.update",
    name: "Update suppliers",
    description: "Update tenant business suppliers.",
    module: "suppliers",
  },
  {
    code: "suppliers.manage",
    name: "Manage suppliers",
    description: "Manage supplier activation and deactivation.",
    module: "suppliers",
  },

  // Purchasing
  {
    code: "purchases.read",
    name: "View purchases",
    description: "View purchase orders and goods receipts.",
    module: "purchases",
  },
  {
    code: "purchases.create",
    name: "Create purchases",
    description: "Create purchase orders.",
    module: "purchases",
  },
  {
    code: "purchases.update",
    name: "Update purchases",
    description: "Update draft purchase orders.",
    module: "purchases",
  },
  {
    code: "purchases.approve",
    name: "Approve purchases",
    description: "Approve and place purchase orders.",
    module: "purchases",
  },
  {
    code: "purchases.receive",
    name: "Receive purchases",
    description: "Record goods received against purchase orders.",
    module: "purchases",
  },
  {
    code: "purchases.cancel",
    name: "Cancel purchases",
    description: "Cancel eligible purchase orders.",
    module: "purchases",
  },
] as const;

export type PermissionCode = (typeof PERMISSION_CATALOG)[number]["code"];

export type SystemRoleName = "Owner" | "Admin" | "Manager" | "Cashier";

const ALL_PERMISSION_CODES = PERMISSION_CATALOG.map(
  (permission) => permission.code,
);

export const DEFAULT_ROLE_PERMISSIONS: Record<
  SystemRoleName,
  readonly PermissionCode[]
> = {
  Owner: ALL_PERMISSION_CODES,

  Admin: ALL_PERMISSION_CODES.filter(
    (permission) => permission !== "settings.update",
  ),

  Manager: [
    "dashboard.read",

    "products.read",
    "products.create",
    "products.update",

    "categories.read",
    "categories.create",
    "categories.update",

    "inventory.read",
    "inventory.adjust",

    "sales.read",
    "sales.create",
    "sales.void",
    "sales.return",

    "payments.read",
    "payments.record",

    "shifts.read",
    "shifts.open",
    "shifts.close",

    "reports.read",

    "users.read",

    "stores.read",
    "terminals.read",

    "settings.read",

    "suppliers.read",
    "suppliers.create",
    "suppliers.update",

    "purchases.read",
    "purchases.create",
    "purchases.update",
    "purchases.receive",
  ],

  Cashier: [
    "dashboard.read",

    "products.read",
    "categories.read",

    "inventory.read",

    "sales.read",
    "sales.create",

    "payments.read",
    "payments.record",

    "shifts.read",
    "shifts.open",
    "shifts.close",
  ],
};
