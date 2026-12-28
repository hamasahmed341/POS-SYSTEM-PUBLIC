
import seedDemoData from '../src/db/seed/seedDemoData';

import {
  businessProfileRepository,
  categoryRepository,
  productRepository,
  salesRepository,
  saleClosureRepository,
} from '../src/db/repositories';

import type { Category } from '../src/types/category';
import type { Product } from '../src/types/product';
import type { Sale } from '../src/types/sale';

jest.mock('../src/db/repositories', () => ({
  businessProfileRepository: {
    getProfile: jest.fn(),
    saveProfile: jest.fn(),
  },
  categoryRepository: {
    getAll: jest.fn(),
    getById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  productRepository: {
    getBySku: jest.fn(),
    getById: jest.fn(),
    create: jest.fn(),
  },
  salesRepository: {
    getByInvoiceNumber: jest.fn(),
    getById: jest.fn(),
    create: jest.fn(),
    collectPayment: jest.fn(),
  },
  saleClosureRepository: {
    cancelUnpaidSale: jest.fn(),
    refundSale: jest.fn(),
  },
}));

const categories: Category[] = [];
const products: Product[] = [];
const sales: Sale[] = [];

const timestamp = '2026-12-27 10:00:00';

const createSale = (
  invoiceNumber: string,
  product: Product,
  quantity: number,
  paidAmount: number,
  notes: string | null,
): Sale => {
  const totalAmount = product.selling_price * quantity;

  return {
    id: sales.length + 1,
    invoice_number: invoiceNumber,
    customer_id: null,
    subtotal: totalAmount,
    discount: 0,
    tax_amount: 0,
    total_amount: totalAmount,
    paid_amount: paidAmount,
    due_amount: totalAmount - paidAmount,
    status: paidAmount >= totalAmount ? 'completed' : 'pending',
    notes,
    created_at: timestamp,
    updated_at: timestamp,
  };
};

describe('seedDemoData', () => {
  beforeEach(() => {
    categories.length = 0;
    products.length = 0;
    sales.length = 0;

    jest.clearAllMocks();

    jest.mocked(businessProfileRepository.getProfile)
      .mockResolvedValue(null);

    jest.mocked(businessProfileRepository.saveProfile)
      .mockResolvedValue(undefined);

    jest.mocked(categoryRepository.getAll)
      .mockImplementation(async () => [...categories]);

    jest.mocked(categoryRepository.getById)
      .mockImplementation(async id =>
        categories.find(item => item.id === id) ?? null,
      );

    jest.mocked(categoryRepository.create)
      .mockImplementation(async input => {
        const id = categories.length + 1;

        categories.push({
          id,
          name: input.name,
          description: input.description ?? null,
          is_active: 1,
          created_at: timestamp,
          updated_at: timestamp,
        });

        return id;
      });

    jest.mocked(categoryRepository.update)
      .mockImplementation(async (id, input) => {
        const category = categories.find(item => item.id === id);

        if (category && input.is_active !== undefined) {
          category.is_active = input.is_active ? 1 : 0;
        }
      });

    jest.mocked(productRepository.getBySku)
      .mockImplementation(async sku =>
        products.find(item => item.sku === sku) ?? null,
      );

    jest.mocked(productRepository.getById)
      .mockImplementation(async id =>
        products.find(item => item.id === id) ?? null,
      );

    jest.mocked(productRepository.create)
      .mockImplementation(async input => {
        const id = products.length + 1;

        products.push({
          id,
          category_id: input.category_id ?? null,
          name: input.name,
          sku: input.sku ?? null,
          barcode: input.barcode ?? null,
          description: input.description ?? null,
          purchase_price: input.purchase_price,
          selling_price: input.selling_price,
          stock_quantity: input.stock_quantity ?? 0,
          low_stock_threshold: input.low_stock_threshold ?? 0,
          unit: input.unit ?? 'piece',
          is_active: 1,
          created_at: timestamp,
          updated_at: timestamp,
        });

        return id;
      });

    jest.mocked(salesRepository.getByInvoiceNumber)
      .mockImplementation(async invoice =>
        sales.find(item => item.invoice_number === invoice) ?? null,
      );

    jest.mocked(salesRepository.getById)
      .mockImplementation(async id =>
        sales.find(item => item.id === id) ?? null,
      );

    jest.mocked(salesRepository.create)
      .mockImplementation(async input => {
        const item = input.items[0];
        const product = products.find(
          entry => entry.id === item.product_id,
        );

        if (!product) {
          throw new Error('Test product not found.');
        }

        const sale = createSale(
          input.invoice_number,
          product,
          item.quantity,
          input.paid_amount,
          input.notes ?? null,
        );

        sales.push(sale);

        return {
          saleId: sale.id,
          invoiceNumber: sale.invoice_number,
          totalAmount: sale.total_amount,
          paidAmount: sale.paid_amount,
          dueAmount: sale.due_amount,
        };
      });

    jest.mocked(salesRepository.collectPayment)
      .mockImplementation(async input => {
        const sale = sales.find(
          item => item.id === input.sale_id,
        );

        if (!sale) {
          throw new Error('Test sale not found.');
        }

        sale.paid_amount += input.amount;
        sale.due_amount = Math.max(
          0,
          sale.total_amount - sale.paid_amount,
        );
        sale.status = sale.due_amount === 0
          ? 'completed'
          : 'pending';

        return {
          saleId: sale.id,
          invoiceNumber: sale.invoice_number,
          totalAmount: sale.total_amount,
          paidAmount: sale.paid_amount,
          dueAmount: sale.due_amount,
          status: sale.status as 'completed' | 'pending',
        };
      });

    jest.mocked(saleClosureRepository.cancelUnpaidSale)
      .mockImplementation(async saleId => {
        const sale = sales.find(item => item.id === saleId);

        if (!sale) {
          throw new Error('Test sale not found.');
        }

        sale.status = 'cancelled';
        sale.due_amount = 0;
      });

    jest.mocked(saleClosureRepository.refundSale)
      .mockImplementation(async input => {
        const sale = sales.find(
          item => item.id === input.sale_id,
        );

        if (!sale) {
          throw new Error('Test sale not found.');
        }

        sale.status = 'refunded';
        sale.due_amount = 0;
      });
  });

  it('creates demo data and verifies the complete sales workflow', async () => {
    const result = await seedDemoData();

    expect(result.categoriesCreated).toBe(2);
    expect(result.productsCreated).toBe(3);
    expect(result.invoicesCreated).toBe(5);

    expect(categories).toHaveLength(2);
    expect(products).toHaveLength(3);
    expect(sales).toHaveLength(5);

    expect(
      sales.find(item => item.invoice_number === 'DEMO-CASH-001')
        ?.status,
    ).toBe('completed');

    const partialSale = sales.find(
      item => item.invoice_number === 'DEMO-PARTIAL-001',
    );

    expect(partialSale?.status).toBe('pending');
    expect(partialSale?.due_amount).toBe(300);

    const collectedSale = sales.find(
      item => item.invoice_number === 'DEMO-COLLECT-001',
    );

    expect(collectedSale?.status).toBe('completed');
    expect(collectedSale?.due_amount).toBe(0);

    const cancelledSale = sales.find(
      item => item.invoice_number === 'DEMO-CANCEL-001',
    );

    expect(cancelledSale?.status).toBe('cancelled');
    expect(saleClosureRepository.cancelUnpaidSale)
      .toHaveBeenCalledTimes(1);

    const refundedSale = sales.find(
      item => item.invoice_number === 'DEMO-REFUND-001',
    );

    expect(refundedSale?.status).toBe('refunded');
    expect(saleClosureRepository.refundSale)
      .toHaveBeenCalledWith(
        expect.objectContaining({
          restock_items: true,
          payment_method: 'cash',
        }),
      );

    expect(
      sales.every(item => item.customer_id === null),
    ).toBe(true);
  });

  it('does not create duplicate demo records when executed again', async () => {
    await seedDemoData();

    const secondRun = await seedDemoData();

    expect(secondRun.categoriesCreated).toBe(0);
    expect(secondRun.productsCreated).toBe(0);
    expect(secondRun.invoicesCreated).toBe(0);

    expect(categories).toHaveLength(2);
    expect(products).toHaveLength(3);
    expect(sales).toHaveLength(5);
  });
});
