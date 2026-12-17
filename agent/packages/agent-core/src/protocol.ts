import { z } from 'zod';

export const PrintItemSchema = z.object({
  name: z.string().min(1).max(200),
  quantity: z.number().finite(),
  unitPrice: z.number().finite(),
  lineTotal: z.number().finite(),
});

export const ReceiptSchema = z.object({
  receiptNo: z.string().min(1).max(80),
  businessName: z.string().max(160).optional(),
  address: z.string().max(300).optional(),
  currency: z.string().length(3).default('PKR'),
  items: z.array(PrintItemSchema).max(300),
  subtotal: z.number().finite(),
  discount: z.number().finite().optional(),
  tax: z.number().finite().optional(),
  total: z.number().finite(),
  footer: z.string().max(500).optional(),
});

export const AgentCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('PRINT_RECEIPT'), jobId: z.string().uuid(), receipt: ReceiptSchema, printerId: z.string().optional() }),
  z.object({ type: z.literal('OPEN_CASH_DRAWER'), jobId: z.string().uuid(), printerId: z.string().optional() }),
  z.object({ type: z.literal('PING'), requestId: z.string().min(1) }),
]);

export type Receipt = z.infer<typeof ReceiptSchema>;
export type AgentCommand = z.infer<typeof AgentCommandSchema>;

export type AgentAck = {
  type: 'COMMAND_ACK';
  jobId: string;
  status: 'SUCCEEDED' | 'FAILED' | 'UNKNOWN' | 'DUPLICATE';
  message?: string;
  completedAt: string;
};
