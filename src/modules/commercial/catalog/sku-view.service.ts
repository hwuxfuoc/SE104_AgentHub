import type { Prisma } from '@prisma/client';
import prisma from '../../../config/prisma.js';
import { activeAt, calculateExportPrice, currentExportRatio } from './pricing.service.js';

// One SKU is one stock unit. Never pass Product.id as skuId on a voucher.
export async function readSkuViews(where: Prisma.SkuWhereInput, dealer: boolean,
  options: { skip?: number; take?: number; orderBy?: Prisma.SkuOrderByWithRelationInput[] } = {}) {
  const at = new Date();
  if (dealer) where = { AND: [where, { product: { isActive: true }, unitOfMeasure: { isActive: true } }] };
  const [total, rows, ratio] = await prisma.$transaction(async (tx) => Promise.all([
    tx.sku.count({ where }),
    tx.sku.findMany({ where, ...options, include: {
      product: { include: { category: true } },
      unitOfMeasure: true,
      pricings: { where: activeAt(at), orderBy: [{ effectiveFrom: 'desc' }, { id: 'desc' }], take: 1 },
      inventories: { where: { warehouse: { isActive: true } } },
    } }),
    currentExportRatio(tx),
  ]));
  const data = rows.map(({ pricings, inventories, ...sku }) => {
    const price = pricings[0];
    return { ...sku, price: price ? {
      id: price.id, exportPrice: calculateExportPrice(price.importPrice, ratio),
      ...(dealer ? {} : { importPrice: price.importPrice }),
      effectiveFrom: price.effectiveFrom,
    } : null,
    availableStock: inventories.reduce((sum, row) => sum + row.onHand - row.reserved, 0) };
  });
  return [total, data] as const;
}
