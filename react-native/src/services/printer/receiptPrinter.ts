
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
  `Rs. ${Number(amount || 0).toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatQuantity = (quantity: number): string =>
  Number(quantity).toLocaleString('en-PK', {
    maximumFractionDigits: 3,
  });

const escapeHtml = (value: string): string =>
  String(value)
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
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const getPaymentMethodLabel = (method: string): string => {
  const labels: Record<string, string> = {
    cash: 'Cash',
    card: 'Card',
    bank: 'Bank transfer',
    other: 'Other',
  };

  return labels[method] || method;
};

const renderItem = (item: SaleItem): string => {
  const productName = escapeHtml(item.product_name);
  const quantity = formatQuantity(item.quantity);
  const unitPrice = formatCurrency(item.unit_price);
  const total = formatCurrency(item.total_amount);

  const sku = item.sku
    ? `<div class="item-sku">SKU: ${escapeHtml(item.sku)}</div>`
    : '';

  const discount =
    item.discount > 0
      ? `<div class="item-extra">Item discount: ${formatCurrency(item.discount)}</div>`
      : '';

  return `
    <div class="product">
      <div class="product-name">${productName}</div>
      ${sku}
      <div class="product-bottom">
        <div class="product-calculation">
          ${quantity} × ${unitPrice}
          ${discount}
        </div>
        <div class="product-price">${total}</div>
      </div>
    </div>
  `;
};

const renderPayment = (payment: Payment): string => {
  const method = escapeHtml(
    getPaymentMethodLabel(payment.payment_method),
  );

  const reference = payment.reference_number
    ? `<div class="payment-reference">Ref: ${escapeHtml(payment.reference_number)}</div>`
    : '';

  return `
    <div class="payment-row">
      <div class="payment-information">
        <div class="payment-method">${method}</div>
        <div class="payment-date">${escapeHtml(formatDate(payment.created_at))}</div>
        ${reference}
      </div>
      <div class="payment-amount">${formatCurrency(payment.amount)}</div>
    </div>
  `;
};

const buildReceiptHtml = (
  sale: Sale,
  items: SaleItem[],
  payments: Payment[],
  businessName: string,
  phone: string,
  address: string,
): string => {
  const itemMarkup = items.map(renderItem).join('');
  const paymentMarkup = payments.map(renderPayment).join('');

  const safeBusinessName = escapeHtml(businessName);
  const safePhone = escapeHtml(phone);
  const safeAddress = escapeHtml(address);
  const safeInvoice = escapeHtml(sale.invoice_number);
  const safeDate = escapeHtml(formatDate(sale.created_at));
  const safeStatus = escapeHtml(sale.status.toUpperCase());

  const statusClass =
    sale.status === 'completed'
      ? 'status-completed'
      : sale.status === 'pending'
        ? 'status-pending'
        : 'status-other';

  const totalQuantity = items.reduce(
    (total, item) => total + item.quantity,
    0,
  );

  const paymentSection =
    payments.length > 0
      ? `
        <div class="section-heading">PAYMENT DETAILS</div>
        ${paymentMarkup}
      `
      : `
        <div class="section-heading">PAYMENT DETAILS</div>
        <div class="empty-payment">No payment recorded</div>
      `;

  const dueSection =
    sale.due_amount > 0
      ? `
        <div class="balance-box">
          <div class="balance-label">BALANCE DUE</div>
          <div class="balance-amount">${formatCurrency(sale.due_amount)}</div>
        </div>
      `
      : `
        <div class="settled-box">
          <span>✓</span>
          <strong>FULLY PAID</strong>
        </div>
      `;

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, maximum-scale=1"
        />

        <title>Receipt ${safeInvoice}</title>

        <style>
          @page {
            size: 80mm auto;
            margin: 3mm;
          }

          * {
            box-sizing: border-box;
          }

          html,
          body {
            width: 100%;
            margin: 0;
            padding: 0;
            background: #ffffff;
            color: #000000;
            font-family: Arial, Helvetica, sans-serif;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          body {
            font-size: 10px;
            line-height: 1.4;
          }

          .receipt {
            width: 100%;
            max-width: 72mm;
            margin: 0 auto;
            padding: 0;
          }

          .header {
            text-align: center;
            padding: 2mm 0 3mm;
          }

          .brand-mark {
            display: inline-block;
            width: 35px;
            height: 35px;
            line-height: 35px;
            border: 2px solid #000000;
            border-radius: 9px;
            font-size: 14px;
            font-weight: 900;
            letter-spacing: -1px;
            margin-bottom: 7px;
          }

          .business-name {
            font-size: 19px;
            line-height: 1.2;
            font-weight: 900;
            letter-spacing: -0.5px;
            overflow-wrap: anywhere;
          }

          .business-details {
            margin-top: 5px;
            font-size: 9px;
            line-height: 1.5;
            color: #333333;
            overflow-wrap: anywhere;
          }

          .receipt-label {
            display: inline-block;
            margin-top: 12px;
            padding: 4px 12px;
            border: 1px solid #000000;
            border-radius: 20px;
            font-size: 9px;
            font-weight: 800;
            letter-spacing: 2px;
          }

          .divider {
            border: 0;
            border-top: 1px dashed #555555;
            margin: 10px 0;
            height: 0;
          }

          .solid-divider {
            border-top: 1.5px solid #000000;
          }

          .invoice-box {
            padding: 2px 0;
          }

          .invoice-number {
            font-size: 14px;
            font-weight: 900;
            overflow-wrap: anywhere;
            margin-bottom: 7px;
          }

          .invoice-meta {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            margin-top: 4px;
            font-size: 9px;
          }

          .muted {
            color: #555555;
          }

          .status {
            display: inline-block;
            padding: 2px 7px;
            border: 1px solid #000000;
            border-radius: 3px;
            font-size: 8px;
            font-weight: 800;
            letter-spacing: 0.5px;
          }

          .status-completed {
            background: #ffffff;
          }

          .status-pending {
            border-style: dashed;
          }

          .status-other {
            border-style: double;
          }

          .section-heading {
            font-size: 10px;
            font-weight: 900;
            letter-spacing: 1.2px;
            margin-bottom: 8px;
          }

          .items-heading {
            display: flex;
            justify-content: space-between;
            padding-bottom: 6px;
            border-bottom: 1.5px solid #000000;
            font-size: 9px;
            font-weight: 900;
            letter-spacing: 0.5px;
          }

          .product {
            padding: 8px 0;
            border-bottom: 1px dashed #aaaaaa;
            page-break-inside: avoid;
          }

          .product-name {
            font-size: 11px;
            line-height: 1.35;
            font-weight: 800;
            overflow-wrap: anywhere;
          }

          .item-sku {
            color: #555555;
            font-size: 8px;
            margin-top: 2px;
          }

          .product-bottom {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 8px;
            margin-top: 4px;
          }

          .product-calculation {
            color: #444444;
            font-size: 9px;
            flex: 1;
          }

          .item-extra {
            font-size: 8px;
            margin-top: 2px;
          }

          .product-price {
            font-size: 10px;
            font-weight: 800;
            white-space: nowrap;
            text-align: right;
          }

          .quantity-summary {
            display: flex;
            justify-content: space-between;
            padding: 8px 0 2px;
            font-size: 9px;
            color: #444444;
          }

          .summary-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            margin: 6px 0;
            font-size: 10px;
          }

          .summary-label {
            color: #444444;
          }

          .summary-value {
            text-align: right;
            font-weight: 600;
            white-space: nowrap;
          }

          .grand-total {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            margin-top: 9px;
            padding: 10px 9px;
            background: #000000;
            color: #ffffff;
            border-radius: 5px;
          }

          .grand-total-label {
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 0.8px;
          }

          .grand-total-value {
            font-size: 15px;
            font-weight: 900;
            white-space: nowrap;
          }

          .paid-row {
            color: #000000;
            font-weight: 800;
          }

          .balance-box {
            border: 1.5px solid #000000;
            border-radius: 5px;
            padding: 9px;
            margin-top: 9px;
            text-align: center;
          }

          .balance-label {
            font-size: 9px;
            font-weight: 900;
            letter-spacing: 1.3px;
          }

          .balance-amount {
            font-size: 17px;
            font-weight: 900;
            margin-top: 3px;
          }

          .settled-box {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            margin-top: 9px;
            padding: 8px;
            border: 1px dashed #000000;
            border-radius: 5px;
            font-size: 10px;
            letter-spacing: 1px;
          }

          .settled-box span {
            font-size: 14px;
            font-weight: 900;
          }

          .payment-row {
            display: flex;
            justify-content: space-between;
            gap: 8px;
            padding: 7px 0;
            border-bottom: 1px dashed #aaaaaa;
            page-break-inside: avoid;
          }

          .payment-information {
            flex: 1;
            min-width: 0;
          }

          .payment-method {
            font-size: 10px;
            font-weight: 800;
          }

          .payment-date,
          .payment-reference {
            font-size: 8px;
            color: #555555;
            margin-top: 2px;
            overflow-wrap: anywhere;
          }

          .payment-amount {
            font-size: 10px;
            font-weight: 800;
            white-space: nowrap;
            text-align: right;
          }

          .empty-payment {
            color: #555555;
            font-size: 9px;
          }

          .footer {
            text-align: center;
            padding: 12px 0 3px;
          }

          .thank-you {
            font-size: 13px;
            font-weight: 900;
            letter-spacing: 0.3px;
          }

          .footer-message {
            color: #444444;
            font-size: 9px;
            margin-top: 4px;
          }

          .footer-brand {
            font-size: 8px;
            font-weight: 800;
            letter-spacing: 1.5px;
            margin-top: 10px;
          }

          .footer-end {
            border-top: 1px dashed #555555;
            margin-top: 10px;
            padding-top: 7px;
            color: #555555;
            font-size: 8px;
          }

          @media print {
            html,
            body {
              width: 100%;
              margin: 0;
              padding: 0;
            }

            .receipt {
              width: 100%;
              max-width: none;
            }

            .product,
            .payment-row,
            .grand-total,
            .balance-box {
              page-break-inside: avoid;
            }
          }
        </style>
      </head>

      <body>
        <main class="receipt">
          <header class="header">
            <div class="brand-mark">DP</div>

            <div class="business-name">${safeBusinessName}</div>

            <div class="business-details">
              ${safePhone ? `<div>${safePhone}</div>` : ''}
              ${safeAddress ? `<div>${safeAddress}</div>` : ''}
            </div>

            <div class="receipt-label">SALES RECEIPT</div>
          </header>

          <hr class="divider solid-divider" />

          <section class="invoice-box">
            <div class="muted">INVOICE NUMBER</div>
            <div class="invoice-number">${safeInvoice}</div>

            <div class="invoice-meta">
              <span class="muted">Date</span>
              <strong>${safeDate}</strong>
            </div>

            <div class="invoice-meta">
              <span class="muted">Payment status</span>
              <span class="status ${statusClass}">${safeStatus}</span>
            </div>
          </section>

          <hr class="divider" />

          <section>
            <div class="section-heading">ORDER SUMMARY</div>

            <div class="items-heading">
              <span>ITEM DESCRIPTION</span>
              <span>AMOUNT</span>
            </div>

            ${itemMarkup}

            <div class="quantity-summary">
              <span>Total items</span>
              <strong>${formatQuantity(totalQuantity)}</strong>
            </div>
          </section>

          <hr class="divider" />

          <section>
            <div class="section-heading">BILL SUMMARY</div>

            <div class="summary-row">
              <span class="summary-label">Subtotal</span>
              <span class="summary-value">${formatCurrency(sale.subtotal)}</span>
            </div>

            ${
              sale.discount > 0
                ? `
                  <div class="summary-row">
                    <span class="summary-label">Discount</span>
                    <span class="summary-value">- ${formatCurrency(sale.discount)}</span>
                  </div>
                `
                : ''
            }

            ${
              sale.tax_amount > 0
                ? `
                  <div class="summary-row">
                    <span class="summary-label">Tax</span>
                    <span class="summary-value">${formatCurrency(sale.tax_amount)}</span>
                  </div>
                `
                : ''
            }

            <div class="grand-total">
              <span class="grand-total-label">GRAND TOTAL</span>
              <span class="grand-total-value">${formatCurrency(sale.total_amount)}</span>
            </div>

            <div class="summary-row paid-row">
              <span>Amount paid</span>
              <span class="summary-value">${formatCurrency(sale.paid_amount)}</span>
            </div>

            ${dueSection}
          </section>

          <hr class="divider" />

          <section>
            ${paymentSection}
          </section>

          <hr class="divider solid-divider" />

          <footer class="footer">
            <div class="thank-you">Thank You!</div>
            <div class="footer-message">
              We appreciate your business.
            </div>

            <div class="footer-brand">POWERED BY DASTAKPOS</div>

            <div class="footer-end">
              Please keep this receipt for your records.
            </div>
          </footer>
        </main>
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
