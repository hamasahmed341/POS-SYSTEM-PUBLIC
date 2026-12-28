export const businessTypes = [
  { id: 'food', label: 'Restaurant / Fast food', trackStock: false },
  { id: 'retail', label: 'Retail / Inventory', trackStock: true },
  { id: 'services', label: 'Services (salon, workshop)', trackStock: false },
] as const;
export type BusinessType = (typeof businessTypes)[number]['id'];

// An item's own choice wins; null means "use the business default".
export function tracksStock(type: BusinessType, itemOverride: boolean | null): boolean {
  return itemOverride ?? businessTypes.find(b => b.id === type)!.trackStock;
}
