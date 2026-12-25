
export type ProductUnit =
  | 'piece'
  | 'kg'
  | 'gram'
  | 'liter'
  | 'ml'
  | 'pack'
  | 'box';

export interface Product {
  id: number;
  category_id: number | null;
  name: string;
  sku: string | null;
  barcode: string | null;
  description: string | null;
  purchase_price: number;
  selling_price: number;
  stock_quantity: number;
  low_stock_threshold: number;
  unit: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface CreateProductInput {
  category_id?: number | null;
  name: string;
  sku?: string | null;
  barcode?: string | null;
  description?: string | null;
  purchase_price: number;
  selling_price: number;
  stock_quantity?: number;
  low_stock_threshold?: number;
  unit?: ProductUnit;
}

export interface UpdateProductInput {
  category_id?: number | null;
  name?: string;
  sku?: string | null;
  barcode?: string | null;
  description?: string | null;
  purchase_price?: number;
  selling_price?: number;
  stock_quantity?: number;
  low_stock_threshold?: number;
  unit?: ProductUnit;
  is_active?: boolean;
}
