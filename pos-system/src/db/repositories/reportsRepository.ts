import type { SQLiteValue } from 'react-native-nitro-sqlite';

import database from '../connection/database';
import type {
  ReportDateRange,
  ReportSummary,
  SalesTrendPoint,
  TopSellingProduct,
} from '../../types/report';

type DatabaseRow<T> = T & Record<string, SQLiteValue>;

interface SummaryRow {
  sales_count: number;
  revenue: number;
  outstanding: number;
  estimated_profit: number;
}

interface CollectedRow {
  collected: number;
}

interface RefundSummaryRow {
  refund_amount: number;
  refunds_count: number;
}

interface TrendRow {
  period: string;
  revenue: number;
  sales_count: number;
}

interface TopProductRow {
  product_name: string;
  quantity_sold: number;
  revenue: number;
}

const getDateCondition = (
  column: string,
  range: ReportDateRange,
): { condition: string; params: SQLiteValue[] } => {
  if (!range.startDate || !range.endDate) {
    return {
      condition: '1 = 1',
      params: [],
    };
  }

  return {
    condition: `date(${column}) BETWEEN date(?) AND date(?)`,
    params: [range.startDate, range.endDate],
  };
};

const getSummary = async (
  range: ReportDateRange,
): Promise<ReportSummary> => {
  const salesFilter = getDateCondition('s.created_at', range);
  const paymentFilter = getDateCondition('p.created_at', range);
  const refundFilter = getDateCondition('r.created_at', range);

  const summaryResult = await database.executeAsync<
    DatabaseRow<SummaryRow>
  >(
    `SELECT
       COUNT(s.id) AS sales_count,
       COALESCE(SUM(s.total_amount), 0) AS revenue,
       COALESCE(SUM(s.due_amount), 0) AS outstanding,
       COALESCE(
         SUM(
           (
             SELECT COALESCE(
               SUM(
                 si.total_amount
                 - si.tax_amount
                 - (si.purchase_price * si.quantity)
               ),
               0
             )
             FROM sale_items si
             WHERE si.sale_id = s.id
           ) - s.discount
         ),
         0
       ) AS estimated_profit
     FROM sales s
     WHERE ${salesFilter.condition}
       AND s.status NOT IN ('cancelled', 'refunded')`,
    salesFilter.params,
  );

  const collectedResult = await database.executeAsync<
    DatabaseRow<CollectedRow>
  >(
    `SELECT COALESCE(SUM(p.amount), 0) AS collected
     FROM payments p
     INNER JOIN sales s ON s.id = p.sale_id
     WHERE ${paymentFilter.condition}
       AND s.status NOT IN ('cancelled', 'refunded')`,
    paymentFilter.params,
  );

  const refundsResult = await database.executeAsync<
    DatabaseRow<RefundSummaryRow>
  >(
    `SELECT
       COALESCE(SUM(r.amount), 0) AS refund_amount,
       COUNT(r.id) AS refunds_count
     FROM refunds r
     WHERE ${refundFilter.condition}`,
    refundFilter.params,
  );

  const summary = summaryResult.rows._array[0];
  const collected = collectedResult.rows._array[0];
  const refundSummary = refundsResult.rows._array[0];

  return {
    salesCount: Number(summary?.sales_count ?? 0),
    revenue: Number(summary?.revenue ?? 0),
    collected: Number(collected?.collected ?? 0),
    outstanding: Number(summary?.outstanding ?? 0),
    estimatedProfit: Number(summary?.estimated_profit ?? 0),
    refundAmount: Number(refundSummary?.refund_amount ?? 0),
    refundsCount: Number(refundSummary?.refunds_count ?? 0),
  };
};

const getSalesTrend = async (
  range: ReportDateRange,
  isAllTime = false,
): Promise<SalesTrendPoint[]> => {
  const filter = getDateCondition('s.created_at', range);

  const periodExpression = isAllTime
    ? "strftime('%Y-%m', s.created_at)"
    : 'date(s.created_at)';

  const limit = isAllTime
    ? 12
    : range.startDate === range.endDate
      ? 1
      : 30;

  const result = await database.executeAsync<DatabaseRow<TrendRow>>(
    `SELECT
       ${periodExpression} AS period,
       COALESCE(SUM(s.total_amount), 0) AS revenue,
       COUNT(s.id) AS sales_count
     FROM sales s
     WHERE ${filter.condition}
       AND s.status NOT IN ('cancelled', 'refunded')
     GROUP BY period
     ORDER BY period DESC
     LIMIT ?`,
    [...filter.params, limit],
  );

  return result.rows._array.reverse().map(item => ({
    period: item.period,
    revenue: Number(item.revenue ?? 0),
    salesCount: Number(item.sales_count ?? 0),
  }));
};

const getTopProducts = async (
  range: ReportDateRange,
): Promise<TopSellingProduct[]> => {
  const filter = getDateCondition('s.created_at', range);

  const result = await database.executeAsync<
    DatabaseRow<TopProductRow>
  >(
    `SELECT
       si.product_name AS product_name,
       COALESCE(SUM(si.quantity), 0) AS quantity_sold,
       COALESCE(
         SUM(si.total_amount - si.tax_amount),
         0
       ) AS revenue
     FROM sale_items si
     INNER JOIN sales s ON s.id = si.sale_id
     WHERE ${filter.condition}
       AND s.status NOT IN ('cancelled', 'refunded')
     GROUP BY si.product_name
     ORDER BY quantity_sold DESC, revenue DESC
     LIMIT 5`,
    filter.params,
  );

  return result.rows._array.map(item => ({
    productName: item.product_name,
    quantitySold: Number(item.quantity_sold ?? 0),
    revenue: Number(item.revenue ?? 0),
  }));
};

const reportsRepository = {
  getSummary,
  getSalesTrend,
  getTopProducts,
};

export default reportsRepository;