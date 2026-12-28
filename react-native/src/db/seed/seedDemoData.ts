
import {
  businessProfileRepository,
  categoryRepository,
  productRepository,
  salesRepository,
  saleClosureRepository,
} from '../repositories';

import type { Category } from '../../types/category';
import type { Product } from '../../types/product';
import type { Sale } from '../../types/sale';

const SEED_MARKER = '[DASTAKPOS_DEMO_SEED_V1]';

const DEMO_CATEGORIES = [
  {
    name: 'Demo Grocery',
    description: 'Sample grocery products for testing.',
  },
  {
    name: 'Demo Stationery',
    description: 'Sample stationery products for testing.',
  },
];

const DEMO_PRODUCTS = [
  {
    sku: 'DEMO-001',
    barcode: '890000000001',
    name: 'Demo Water Bottle',
    purchase_price: 35,
    selling_price: 60,
    stock_quantity: 50,
    low_stock_threshold: 5,
    unit: 'piece' as const,
    category: 'Demo Grocery',
  },
  {
    sku: 'DEMO-002',
    barcode: '890000000002',
    name: 'Demo Notebook',
    purchase_price: 80,
    selling_price: 120,
    stock_quantity: 40,
    low_stock_threshold: 5,
    unit: 'piece' as const,
    category: 'Demo Stationery',
  },
  {
    sku: 'DEMO-003',
    barcode: '890000000003',
    name: 'Demo Pen',
    purchase_price: 15,
    selling_price: 25,
    stock_quantity: 100,
    low_stock_threshold: 10,
    unit: 'piece' as const,
    category: 'Demo Stationery',
  },
];

const DEMO_INVOICES = {
  cash: 'DEMO-CASH-001',
  partial: 'DEMO-PARTIAL-001',
  collection: 'DEMO-COLLECT-001',
  cancellation: 'DEMO-CANCEL-001',
  refund: 'DEMO-REFUND-001',
} as const;

export interface SeedDemoDataResult {
  categoriesCreated: number;
  productsCreated: number;
  invoicesCreated: number;
  invoices: string[];
  message: string;
}

const getOrCreateCategory = async (
  name: string,
): Promise<{ category: Category; created: boolean }> => {
  const categories = await categoryRepository.getAll(true);

  const existing = categories.find(
    category => category.name.toLowerCase() === name.toLowerCase(),
  );

  if (existing) {
    if (existing.is_active !== 1) {
      await categoryRepository.update(existing.id, {
        is_active: true,
      });

      const updated = await categoryRepository.getById(existing.id);

      if (!updated) {
        throw new Error(`Unable to activate category: ${name}`);
      }

      return {
        category: updated,
        created: false,
      };
    }

    return {
      category: existing,
      created: false,
    };
  }

  const id = await categoryRepository.create({
    name,
    description:
      DEMO_CATEGORIES.find(item => item.name === name)?.description,
  });

  const category = await categoryRepository.getById(id);

  if (!category) {
    throw new Error(`Unable to load created category: ${name}`);
  }

  return {
    category,
    created: true,
  };
};

const getOrCreateProduct = async (
  input: (typeof DEMO_PRODUCTS)[number],
  categoryId: number,
): Promise<{ product: Product; created: boolean }> => {
  const existing = await productRepository.getBySku(input.sku);

  if (existing) {
    if (existing.name !== input.name) {
      throw new Error(
        `Demo SKU conflict: ${input.sku} is already assigned to another product.`,
      );
    }

    return {
      product: existing,
      created: false,
    };
  }

  const id = await productRepository.create({
    category_id: categoryId,
    name: input.name,
    sku: input.sku,
    barcode: input.barcode,
    purchase_price: input.purchase_price,
    selling_price: input.selling_price,
    stock_quantity: input.stock_quantity,
    low_stock_threshold: input.low_stock_threshold,
    unit: input.unit,
  });

  const product = await productRepository.getById(id);

  if (!product) {
    throw new Error(`Unable to load created product: ${input.name}`);
  }

  return {
    product,
    created: true,
  };
};

interface EnsureSaleInput {
  invoiceNumber: string;
  productId: number;
  quantity: number;
  paidAmount: number;
  paymentMethod: 'cash' | 'card' | 'bank' | 'other';
  description: string;
}

const ensureDemoSale = async (
  input: EnsureSaleInput,
): Promise<{ sale: Sale; created: boolean }> => {
  let sale = await salesRepository.getByInvoiceNumber(
    input.invoiceNumber,
  );

  if (sale) {
    if (!sale.notes?.includes(SEED_MARKER)) {
      throw new Error(
        `Invoice conflict: ${input.invoiceNumber} already exists and is not a DastakPOS demo invoice.`,
      );
    }

    return {
      sale,
      created: false,
    };
  }

  await salesRepository.create({
    invoice_number: input.invoiceNumber,
    customer_id: null,
    items: [
      {
        product_id: input.productId,
        quantity: input.quantity,
      },
    ],
    paid_amount: input.paidAmount,
    payment_method: input.paymentMethod,
    notes: `${SEED_MARKER} ${input.description}`,
  });

  sale = await salesRepository.getByInvoiceNumber(
    input.invoiceNumber,
  );

  if (!sale) {
    throw new Error(
      `Unable to verify created invoice: ${input.invoiceNumber}`,
    );
  }

  return {
    sale,
    created: true,
  };
};

const seedDemoData = async (): Promise<SeedDemoDataResult> => {
  let categoriesCreated = 0;
  let productsCreated = 0;
  let invoicesCreated = 0;

  const profile = await businessProfileRepository.getProfile();

  if (!profile) {
    await businessProfileRepository.saveProfile({
      business_name: 'DastakPOS Demo Store',
      phone: null,
      address: 'Demo Address',
      tax_enabled: false,
      tax_rate: 0,
    });
  }

  const categoryMap = new Map<string, Category>();

  for (const item of DEMO_CATEGORIES) {
    const result = await getOrCreateCategory(item.name);

    categoryMap.set(item.name, result.category);

    if (result.created) {
      categoriesCreated += 1;
    }
  }

  const productMap = new Map<string, Product>();

  for (const item of DEMO_PRODUCTS) {
    const category = categoryMap.get(item.category);

    if (!category) {
      throw new Error(`Demo category not found: ${item.category}`);
    }

    const result = await getOrCreateProduct(item, category.id);

    productMap.set(item.sku, result.product);

    if (result.created) {
      productsCreated += 1;
    }
  }

  const water = productMap.get('DEMO-001');
  const notebook = productMap.get('DEMO-002');
  const pen = productMap.get('DEMO-003');

  if (!water || !notebook || !pen) {
    throw new Error('Demo products could not be loaded.');
  }

  const createdInvoices: string[] = [];

  const ensureAndTrack = async (
    input: EnsureSaleInput,
  ): Promise<Sale> => {
    const result = await ensureDemoSale(input);

    if (result.created) {
      invoicesCreated += 1;
      createdInvoices.push(input.invoiceNumber);
    }

    return result.sale;
  };

  // 1. Normal fully paid cash sale.
  await ensureAndTrack({
    invoiceNumber: DEMO_INVOICES.cash,
    productId: water.id,
    quantity: 2,
    paidAmount: 120,
    paymentMethod: 'cash',
    description: 'Fully paid cash sale.',
  });

  // 2. Partial payment sale. This invoice intentionally remains pending.
  await ensureAndTrack({
    invoiceNumber: DEMO_INVOICES.partial,
    productId: notebook.id,
    quantity: 5,
    paidAmount: 300,
    paymentMethod: 'cash',
    description: 'Partial payment sale. Outstanding balance is intentional.',
  });

  // 3. Create an unpaid sale and collect its full outstanding balance.
  let collectionSale = await ensureAndTrack({
    invoiceNumber: DEMO_INVOICES.collection,
    productId: pen.id,
    quantity: 2,
    paidAmount: 0,
    paymentMethod: 'cash',
    description: 'Payment collection workflow test.',
  });

  if (
    collectionSale.status === 'pending' &&
    collectionSale.due_amount > 0
  ) {
    await salesRepository.collectPayment({
      sale_id: collectionSale.id,
      amount: collectionSale.due_amount,
      payment_method: 'cash',
      notes: `${SEED_MARKER} Final demo payment.`,
    });

    collectionSale = await salesRepository.getById(collectionSale.id) as Sale;

    if (
      collectionSale.status !== 'completed' ||
      collectionSale.due_amount > 0
    ) {
      throw new Error('Demo payment collection could not be verified.');
    }
  }

  // 4. Create an unpaid sale and cancel it. Stock should be restored.
  const cancellationSale = await ensureAndTrack({
    invoiceNumber: DEMO_INVOICES.cancellation,
    productId: water.id,
    quantity: 1,
    paidAmount: 0,
    paymentMethod: 'cash',
    description: 'Unpaid sale cancellation workflow test.',
  });

  if (cancellationSale.status === 'pending') {
    await saleClosureRepository.cancelUnpaidSale(
      cancellationSale.id,
    );
  }

  // 5. Create a paid sale and refund it with stock restocking.
  const refundSale = await ensureAndTrack({
    invoiceNumber: DEMO_INVOICES.refund,
    productId: notebook.id,
    quantity: 1,
    paidAmount: 120,
    paymentMethod: 'cash',
    description: 'Full refund and stock restocking workflow test.',
  });

  if (refundSale.status === 'completed') {
    await saleClosureRepository.refundSale({
      sale_id: refundSale.id,
      payment_method: 'cash',
      restock_items: true,
      notes: `${SEED_MARKER} Demo refund with stock restocking.`,
    });
  }

  // Verify the important workflow states before reporting success.
  const [partial, collected, cancelled, refunded] = await Promise.all([
    salesRepository.getByInvoiceNumber(DEMO_INVOICES.partial),
    salesRepository.getByInvoiceNumber(DEMO_INVOICES.collection),
    salesRepository.getByInvoiceNumber(DEMO_INVOICES.cancellation),
    salesRepository.getByInvoiceNumber(DEMO_INVOICES.refund),
  ]);

  if (!partial || partial.status !== 'pending' || partial.due_amount <= 0) {
    throw new Error('Partial payment demo invoice verification failed.');
  }

  if (!collected || collected.status !== 'completed' || collected.due_amount > 0) {
    throw new Error('Payment collection demo invoice verification failed.');
  }

  if (!cancelled || cancelled.status !== 'cancelled') {
    throw new Error('Sale cancellation demo invoice verification failed.');
  }

  if (!refunded || refunded.status !== 'refunded') {
    throw new Error('Refund demo invoice verification failed.');
  }

  return {
    categoriesCreated,
    productsCreated,
    invoicesCreated,
    invoices: Object.values(DEMO_INVOICES),
    message:
      'Demo data loaded and all sale, payment, cancellation and refund workflows were verified.',
  };
};

export default seedDemoData;
