import {z} from 'zod';

const money = z.string().regex(/^\d{1,8}(\.\d{1,3})?$/, 'Enter a non-negative amount with at most three decimals.').refine(value => {
  const [whole, fraction = ''] = value.split('.');
  const mills = Number(whole) * 1000 + Number(fraction.padEnd(3, '0').slice(0, 3));
  return Number.isSafeInteger(mills) && mills <= 2147483647;
}, 'Amount is too large.');
const choice = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).nullable();
export const productBulkChanges = z.object({
  price: money.optional(),
  salePrice: money.nullable().optional(),
  stockQuantity: z.number().int().min(0).max(2147483647).optional(),
  categoryId: choice.optional(),
  brandId: choice.optional(),
  published: z.boolean().optional(),
  featured: z.boolean().optional(),
  trackInventory: z.boolean().optional(),
  shortDescription: z.string().max(240).optional(),
  description: z.string().max(5000).optional(),
  specifications: z.record(z.string().trim().min(1).max(80), z.string().max(300)).refine(value => Object.keys(value).length <= 30, 'Use at most 30 specifications.').optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'No changed fields.');
export type ProductBulkChanges = z.infer<typeof productBulkChanges>;
