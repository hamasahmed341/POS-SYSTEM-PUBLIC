import RNPrint from 'react-native-print';

import {
  businessProfileRepository,
  salesRepository,
} from '../../db/repositories';

import type {
  Payment,
  Sale,
  SaleItem,
} from '../../types/sale';

const formatCurrency = (amount: number): string =>
  `Rs. ${amount.toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

const formatDate = (value: string): string => {
  const normalized = value.includes('T')
    ? value
    : value.replace(' ', 'T');

  const date = new Date(
    /(?:Z|[+-]\d{2}:\d{2})$/.test(normalized)
      ? normalized
      : `${normalized}Z`,
  );

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString('en-PK', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
};

const buildReceiptHtml = (
  sale: Sale,
  items: SaleItem[],
  payments: Payment[],
  businessName: string,
  phone: string,
  address: string,
): string => {
  const itemRows = items
    .map(
      item => `
        <tr>
          <td class="item-name">
            ${escapeHtml(item.product_name)}
            <div class="item-meta">
              ${item.quantity} × ${formatCurrency(item.unit_price)}
            </div>
          </td>
          <td class="amount">
            ${formatCurrency(item.total_amount)}
          </td>
        </tr>
      `,
    )
    .join('');

  const paymentRows = payments
    .map(
      payment => `
        <tr>
          <td>
            ${escapeHtml(payment.payment_method.toUpperCase())}
            <div class="item-meta">
              ${escapeHtml(formatDate(payment.created_at))}
            </div>
          </td>
          <td class="amount">
            ${formatCurrency(payment.amount)}
          </td>
        </tr>
      `,
    )
    .join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />

        <style>
          * {
            box-sizing: border-box;
          }

          body {
            font-family: Arial, sans-serif;
            color: #111827;
            margin: 0;
            padding: 12px;
            font-size: 12px;
          }

          .receipt {
            width: 100%;
            max-width: 340px;
            margin: 0 auto;
          }

          .center {
            text-align: center;
          }

          .business-name {
            font-size: 21px;
            font-weight: 800;
            margin-bottom: 5px;
          }

          .business-detail {
            color: #4b5563;
            font-size: 11px;
            margin: 3px 0;
          }

          .receipt-title {
            font-size: 15px;
            font-weight: 700;
            margin-top: 15px;
          }

          .divider {
            border-top: 1px dashed #6b7280;
            margin: 12px 0;
          }

          .meta-row {
            display: flex;
            justify-content: space-between;
            margin: 5px 0;
            gap: 10px;
          }

          .meta-label {
            color: #4b5563;
          }

          table {
            width: 100%;
            border-collapse: collapse;
          }

          th {
            text-align: left;
            padding: 7px 0;
            border-bottom: 1px solid #9ca3af;
          }

          td {
            padding: 8px 0;
            vertical-align: top;
            border-bottom: 1px dashed #d1d5db;
          }

          .amount {
            text-align: right;
            white-space: nowrap;
          }

          .item-name {
            font-weight: 700;
            padding-right: 8px;
          }

          .item-meta {
            color: #6b7280;
            font-size: 10px;
            font-weight: 400;
            margin-top: 4px;
          }

          .summary-row {
            display: flex;
            justify-content: space-between;
            margin: 7px 0;
          }

          .total-row {
            font-size: 16px;
            font-weight: 800;
            margin-top: 10px;
          }

          .paid {
            color: #15803d;
          }

          .due {
            color: #dc2626;
          }

          .section-title {
            font-weight: 800;
            font-size: 12px;
            margin-bottom: 7px;
          }

          .footer {
            text-align: center;
            color: #4b5563;
            font-size: 11px;
            margin-top: 18px;
            line-height: 1.6;
          }

          @media print {
            body {
              padding: 0;
            }

            .receipt {
              max-width: 100%;
            }
          }
        </style>
      </head>

      <body>
        <div class="receipt">
          <div class="center">
            <div class="business-name">
              ${escapeHtml(businessName)}
            </div>

            ${
              phone
                ? `<div class="business-detail">${escapeHtml(phone)}</div>`
                : ''
            }

            ${
              address
                ? `<div class="business-detail">${escapeHtml(address)}</div>`
                : ''
            }

            <div class="receipt-title">SALES RECEIPT</div>
          </div>

          <div class="divider"></div>

          <div class="meta-row">
            <span class="meta-label">Invoice</span>
            <strong>${escapeHtml(sale.invoice_number)}</strong>
          </div>

          <div class="meta-row">
            <span class="meta-label">Date</span>
            <span>${escapeHtml(formatDate(sale.created_at))}</span>
          </div>

          <div class="meta-row">
            <span class="meta-label">Status</span>
            <strong>${escapeHtml(sale.status.toUpperCase())}</strong>
          </div>

          <div class="divider"></div>

          <div class="section-title">Items</div>

          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th class="amount">Amount</th>
              </tr>
            </thead>

            <tbody>
              ${itemRows}
            </tbody>
          </table>

          <div class="divider"></div>

          <div class="summary-row">
            <span>Subtotal</span>
            <span>${formatCurrency(sale.subtotal)}</span>
          </div>

          <div class="summary-row">
            <span>Discount</span>
            <span>${formatCurrency(sale.discount)}</span>
          </div>

          <div class="summary-row">
            <span>Tax</span>
            <span>${formatCurrency(sale.tax_amount)}</span>
          </div>

          <div class="divider"></div>

          <div class="summary-row total-row">
            <span>Total</span>
            <span>${formatCurrency(sale.total_amount)}</span>
          </div>

          <div class="summary-row paid">
            <span>Paid</span>
            <strong>${formatCurrency(sale.paid_amount)}</strong>
          </div>

          <div class="summary-row due">
            <span>Remaining due</span>
            <strong>${formatCurrency(sale.due_amount)}</strong>
          </div>

          <div class="divider"></div>

          <div class="section-title">Payment history</div>

          <table>
            <tbody>
              ${
                paymentRows ||
                '<tr><td colspan="2">No payments recorded.</td></tr>'
              }
            </tbody>
          </table>

          <div class="footer">
            Thank you for your purchase.<br />
            Powered by DastakPOS
          </div>
        </div>
      </body>
    </html>
  `;
};

const printSaleReceipt = async (saleId: number): Promise<void> => {
  const [sale, items, payments, profile] = await Promise.all([
    salesRepository.getById(saleId),
    salesRepository.getItems(saleId),
    salesRepository.getPayments(saleId),
    businessProfileRepository.getProfile(),
  ]);

  if (!sale) {
    throw new Error('Sale not found.');
  }

  if (items.length === 0) {
    throw new Error('No sale items found for this invoice.');
  }

  const html = buildReceiptHtml(
    sale,
    items,
    payments,
    profile?.business_name || 'DastakPOS',
    profile?.phone || '',
    profile?.address || '',
  );

  await RNPrint.print({
    html,
    jobName: `Receipt-${sale.invoice_number}`,
  });
};

const receiptPrinter = {
  printSaleReceipt,
};

export default receiptPrinter;