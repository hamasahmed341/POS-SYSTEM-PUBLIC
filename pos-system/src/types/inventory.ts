
export type InventoryMovementType =
  | 'opening'
  | 'purchase'
  | 'sale'
  | 'adjustment'
  | 'return';

export interface InventoryMovement {
  id: number;
  product_id: number;
  movement_type: InventoryMovementType;
  quantity: number;
  reference_type: string | null;
  reference_id: number | null;
  notes: string | null;
  created_at: string;
}

export interface AdjustStockInput {
  product_id: number;

  /**
   * For opening, purchase, and return: positive quantity.
   * For adjustment: positive to add stock, negative to remove stock.
   */
  quantity: number;

  movement_type: 'opening' | 'purchase' | 'adjustment' | 'return';
  notes?: string | null;
}
