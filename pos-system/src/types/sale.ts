export type SaleStatus =
  | 'completed'
  | 'pending'
  | 'cancelled'
  | 'refunded';

export type PaymentMethod = 'cash' | 'card' | 'bank' | 'other';

export interface Sale {
  id: number;
  invoice_number: string;
  customer_id: number | null;
  subtotal: number;
  discount: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
  status: SaleStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaleItem {
  id: number;
  sale_id: number;
  product_id: number | null;
  product_name: string;
  sku: string | null;
  quantity: number;
  unit_price: number;
  purchase_price: number;
  discount: number;
  tax_amount: number;
  total_amount: number;
  created_at: string;
}

export interface Payment {
  id: number;
  sale_id: number;
  amount: number;
  payment_method: PaymentMethod;
  reference_number: string | null;
  notes: string | null;
  created_at: string;
}

export interface Refund {
  id: number;
  sale_id: number;
  amount: number;
  payment_method: PaymentMethod;
  reference_number: string | null;
  notes: string | null;
  stock_restocked: number;
  created_at: string;
}

export interface CreateSaleItemInput {
  product_id: number;
  quantity: number;
  unit_price?: number;
  discount?: number;
  tax_amount?: number;
}

export interface CreateSaleInput {
  invoice_number: string;
  customer_id?: number | null;
  items: CreateSaleItemInput[];
  discount?: number;
  tax_amount?: number;
  paid_amount: number;
  payment_method?: PaymentMethod;
  reference_number?: string | null;
  notes?: string | null;
}

export interface CollectPaymentInput {
  sale_id: number;
  amount: number;
  payment_method: PaymentMethod;
  reference_number?: string | null;
  notes?: string | null;
}

export interface RefundSaleInput {
  sale_id: number;
  payment_method: PaymentMethod;
  restock_items: boolean;
  reference_number?: string | null;
  notes?: string | null;
}