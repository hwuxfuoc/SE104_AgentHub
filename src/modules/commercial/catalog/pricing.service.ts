import { Prisma } from '@prisma/client';
import { z } from 'zod';
import prisma from '../../../config/prisma.js';
import { AppError, BusinessRuleViolationError, NotFoundError } from '../../../middleware/error.middleware.js';
import { BusinessRulesService } from '../../rules/business-rules.service.js';

const ratioSchema = z.object({ exportPriceRatio: z.number().finite().positive() });
export async function currentExportRatio(db: Prisma.TransactionClient = prisma) {
  const rule = await db.businessRule.findUnique({ where: { code: 'QD3' } });
  let config: unknown;
  try { config = rule ? JSON.parse(rule.value) : BusinessRulesService.getDefaultConfig('QD3'); }
  catch { throw new AppError('Cấu hình QĐ3 không hợp lệ', 500, 'INVALID_QD3_CONFIG'); }
  const parsed = ratioSchema.safeParse(config);
  if (!parsed.success) throw new AppError('Cấu hình QĐ3 không hợp lệ', 500, 'INVALID_QD3_CONFIG');
  return parsed.data.exportPriceRatio;
}

export function calculateExportPrice(importPrice: number, ratio: number) {
  const value = Number(new Prisma.Decimal(importPrice).times(ratio)
    .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP));
  if (!Number.isSafeInteger(value) || value < 1 || value > 2_147_483_647) {
    throw new BusinessRuleViolationError('QD3', 'Đơn giá xuất sau khi làm tròn ngoài khoảng cho phép');
  }
  return value;
}
export const activeAt = (at: Date) => ({
  effectiveFrom: { lte: at }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: at } }],
});
export async function revisePrice(skuId: string, importPrice: number, currentId?: string) {
  return prisma.$transaction(async (tx) => {
    const sku = await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql(['SELECT "id" FROM "Sku" WHERE "id" = ', ' FOR UPDATE'], skuId),
    );
    if (sku.length === 0) throw new NotFoundError('SKU', skuId);
    const exportPrice = calculateExportPrice(importPrice, await currentExportRatio(tx));
    const latest = await tx.pricing.findFirst({
      where: { skuId }, orderBy: [{ effectiveFrom: 'desc' }, { id: 'desc' }],
    });
    if (currentId && latest?.id !== currentId) {
      throw new AppError('Phiên bản giá đã thay đổi', 409, 'PRICE_VERSION_CONFLICT');
    }
    const now = new Date(Math.max(Date.now(), (latest?.effectiveFrom.getTime() ?? 0) + 1));
    await tx.pricing.updateMany({
      where: { skuId, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
      data: { effectiveTo: now },
    });
    return tx.pricing.create({ data: { skuId, importPrice, exportPrice, effectiveFrom: now } });
  });
}
// P4 can pass its order transaction to resolve the version used for that order.
export async function getEffectivePrice(
  skuId: string,
  at = new Date(),
  db: Prisma.TransactionClient = prisma,
) {
  const price = await db.pricing.findFirst({
    where: { skuId, ...activeAt(at) },
    orderBy: [{ effectiveFrom: 'desc' }, { id: 'desc' }],
  });
  if (!price) throw new NotFoundError('Effective price for SKU', skuId);
  return { ...price, exportPrice: calculateExportPrice(price.importPrice, await currentExportRatio(db)) };
}
