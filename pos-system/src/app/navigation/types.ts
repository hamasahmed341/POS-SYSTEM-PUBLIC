export type RootStackParamList = {
  // Main tab destinations (used by nested navigation).
  Dashboard: undefined;
  Sales: undefined;
  Products: undefined;
  Inventory: undefined;
  Settings: undefined;

  // Stack screens opened from tabs.
  NewSale: undefined;
  ProductForm: {
    productId?: number;
  } | undefined;
  Categories: undefined;
  Reports: undefined;
  BusinessProfile: undefined;
  BackupRestore: undefined;
};

export type MainTabParamList = {
  Dashboard: undefined;
  Sales: undefined;
  Products: undefined;
  Inventory: undefined;
  Settings: undefined;
};