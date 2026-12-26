export type ReportRange = 'today' | '7days' | '30days' | 'all';

export interface ReportDateRange {
  startDate: string | null;
  endDate: string | null;
}

export interface ReportSummary {
  salesCount: number;
  revenue: number;
  collected: number;
  outstanding: number;
  estimatedProfit: number;
  refundAmount: number;
  refundsCount: number;
}

export interface SalesTrendPoint {
  period: string;
  revenue: number;
  salesCount: number;
}

export interface TopSellingProduct {
  productName: string;
  quantitySold: number;
  revenue: number;
}