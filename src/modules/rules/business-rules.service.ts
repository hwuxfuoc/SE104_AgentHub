import { z } from 'zod';
import prisma from '../../config/prisma.js';
import { BusinessRuleCodes } from '../../config/constants.js';
import { AppError, BusinessRuleViolationError, NotFoundError, ValidationError } from '../../middleware/error.middleware.js';

export interface QD1Config {
  maxDealerTypes: number;
  totalDistricts: number;
  maxDealersPerDistrict: number;
}

export interface QD2Config {
  maxProductCount: number;
  maxUnitCount: number;
}

export interface QD3Config {
  tierDebtLimits: Record<string, number>;
  exportPriceRatio: number;
}

export interface QD5Config {
  strictPaymentLessThanDebt: boolean;
}

export interface RuleUpdateActor {
  id: string;
  role?: string | null;
}

export interface RuleUpdateOptions {
  /** Required when a QD3 edit lowers at least one dealer tier's credit limit. */
  confirmDebtLimitReduction?: boolean;
}

const qd1ConfigSchema = z.object({
  maxDealerTypes: z.number().int().positive(),
  totalDistricts: z.literal(20).default(20),
  maxDealersPerDistrict: z.number().int().positive(),
});

const qd2ConfigSchema = z.object({
  maxProductCount: z.number().int().positive(),
  maxUnitCount: z.number().int().positive(),
});

const qd3ConfigSchema = z.object({
  exportPriceRatio: z.number().finite().positive(),
  tierDebtLimits: z.record(z.number().int().nonnegative()),
});

export class BusinessRulesService {
  public static invalidateCache(code: string) { this.cache.delete(code); }
  private static cache: Map<string, { value: unknown; expiresAt: number }> = new Map();
  private static readonly CACHE_TTL_MS = 60 * 1000;

  public static async getRuleConfig<T>(ruleCode: string): Promise<T> {
    const cached = this.cache.get(ruleCode);
    if (cached && cached.expiresAt > Date.now()) return cached.value as T;

    const rule = await prisma.businessRule.findUnique({ where: { code: ruleCode } });
    if (!rule) return this.getDefaultConfig(ruleCode) as T;

    try {
      const parsed = JSON.parse(rule.value) as T;
      this.cache.set(ruleCode, { value: parsed, expiresAt: Date.now() + this.CACHE_TTL_MS });
      return parsed;
    } catch {
      return this.getDefaultConfig(ruleCode) as T;
    }
  }

  /**
   * QD7 updates retain only the latest change metadata on BusinessRule. For QD3,
   * the JSON configuration and DealerTier.maxDebt are updated atomically.
   */
  public static async updateRuleConfig(
    ruleCode: string,
    newValue: unknown,
    actor: RuleUpdateActor | string,
    changeReason?: string,
    options: RuleUpdateOptions = {},
  ) {
    const updatedBy = typeof actor === 'string' ? { id: actor, role: null } : actor;
    const qd1 = ruleCode === BusinessRuleCodes.QD1 ? qd1ConfigSchema.parse(newValue) : undefined;
    const qd2 = ruleCode === BusinessRuleCodes.QD2 ? qd2ConfigSchema.parse(newValue) : undefined;
    const qd3 = ruleCode === BusinessRuleCodes.QD3 ? qd3ConfigSchema.parse(newValue) : undefined;
    const newValueStr = JSON.stringify(newValue);

    const updated = await prisma.$transaction(async (tx) => {
      if (qd1 || qd2 || qd3) {
        await tx.$executeRaw`UPDATE "CommercialCatalogGuard" SET "id" = 1 WHERE "id" = 1`;
      }
      if (qd1) {
        // Match admission's district-before-rule lock order.
        await tx.$queryRaw`SELECT "id" FROM "District" ORDER BY "id" FOR NO KEY UPDATE`;
        const counts = await tx.dealer.groupBy({ by: ['districtId'], _count: { _all: true } });
        const over = counts.find((row) => row._count._all > qd1.maxDealersPerDistrict);
        if (over) throw new BusinessRuleViolationError('QD1', 'Giới hạn mới thấp hơn số đại lý đang có trong quận', {
          districtId: over.districtId, count: over._count._all,
        });
        const activeTierCount = await tx.dealerTier.count({ where: { isActive: true } });
        if (qd1.maxDealerTypes < activeTierCount) {
          throw new BusinessRuleViolationError('QD1', 'Số loại đại lý tối đa mới thấp hơn số loại đang hoạt động', {
            activeTierCount,
            requestedMaxDealerTypes: qd1.maxDealerTypes,
          });
        }
      }

      if (qd2) {
        // Serializes configuration lowering with catalog inserts.
        await tx.$executeRaw`UPDATE "CommercialCatalogGuard" SET "id" = 1 WHERE "id" = 1`;
        const productCount = await tx.product.count();
        const unitCount = await tx.unitOfMeasure.count();
        if (qd2.maxProductCount < productCount || qd2.maxUnitCount < unitCount) {
          throw new BusinessRuleViolationError('QD2', 'Giới hạn mới thấp hơn số lượng đang có', {
            productCount,
            unitCount,
          });
        }
      }

      if (qd3) {
        // DealerTier is read by finance and by the lookup endpoint. Lock every
        // row so a QD3 edit cannot leave either representation half-updated.
        await tx.$queryRaw`SELECT "id" FROM "DealerTier" FOR UPDATE`;
        const tiers = await tx.dealerTier.findMany({ orderBy: { name: 'asc' } });
        const tierNames = tiers.map((tier) => tier.name).sort();
        const configuredTierNames = Object.keys(qd3.tierDebtLimits).sort();
        if (tierNames.length !== configuredTierNames.length ||
            tierNames.some((name, index) => name !== configuredTierNames[index])) {
          throw new ValidationError('Cấu hình QĐ3 phải khai báo hạn mức cho đúng tất cả các loại đại lý hiện có.', {
            dealerTiers: tierNames,
            configuredTiers: configuredTierNames,
          });
        }

        const reductions = tiers
          .map((tier) => ({ tier, newMaxDebt: qd3.tierDebtLimits[tier.name]! }))
          .filter(({ tier, newMaxDebt }) => newMaxDebt < tier.maxDebt)
          .map(({ tier, newMaxDebt }) => ({
            tierId: tier.id,
            tierName: tier.name,
            previousMaxDebt: tier.maxDebt,
            newMaxDebt,
          }));

        if (reductions.length > 0 && !options.confirmDebtLimitReduction) {
          const affectedDealers = await tx.dealer.findMany({
            where: {
              OR: reductions.map((reduction) => ({
                tierId: reduction.tierId,
                currentDebt: { gt: reduction.newMaxDebt },
              })),
            },
            select: { id: true, code: true, name: true, tierId: true, currentDebt: true },
            orderBy: { code: 'asc' },
          });
          throw new AppError(
            'Việc giảm hạn mức nợ cần được xác nhận rõ ràng trước khi áp dụng.',
            409,
            'DEBT_LIMIT_REDUCTION_CONFIRMATION_REQUIRED',
            { reductions, affectedDealers },
          );
        }

        await Promise.all(tiers.map((tier) => tx.dealerTier.update({
          where: { id: tier.id },
          data: { maxDebt: qd3.tierDebtLimits[tier.name]! },
        })));
      }

      const rule = await tx.businessRule.findUnique({ where: { code: ruleCode } });
      if (!rule) throw new NotFoundError('Business rule', ruleCode);

      return tx.businessRule.update({
        where: { code: ruleCode },
        data: {
          value: newValueStr,
          lastUpdatedById: updatedBy.id,
          lastUpdatedByRole: updatedBy.role ?? null,
          lastUpdateAction: 'UPDATE_BUSINESS_RULE',
          lastUpdateDetails: JSON.stringify({
            ruleCode,
            oldValue: this.safeParse(rule.value),
            newValue,
            changeReason: changeReason ?? null,
          }),
          lastUpdateReason: changeReason || 'Cập nhật theo QĐ7',
          lastUpdatedAt: new Date(),
        },
      });
    });

    this.cache.delete(ruleCode);
    return updated;
  }

  public static async getAllRules() {
    const rules = await prisma.businessRule.findMany({
      include: {
        lastUpdatedBy: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
    });

    return rules.map((rule) => ({
      ...rule,
      value: this.safeParse(rule.value),
      lastUpdateDetails: rule.lastUpdateDetails ? this.safeParse(rule.lastUpdateDetails) : null,
    }));
  }

  /** Finance reads the synchronized current attribute rather than a stale rule snapshot. */
  public static async getQD3DebtLimit(tier: string | { name: string; maxDebt: number }): Promise<number> {
    if (typeof tier !== 'string') return tier.maxDebt;

    const dealerTier = await prisma.dealerTier.findUnique({
      where: { name: tier },
      select: { maxDebt: true },
    });
    if (dealerTier) return dealerTier.maxDebt;

    const config = await this.getRuleConfig<QD3Config>(BusinessRuleCodes.QD3);
    if (config.tierDebtLimits?.[tier] !== undefined) return config.tierDebtLimits[tier];
    if (tier.toLowerCase().includes('1')) return 10_000_000;
    if (tier.toLowerCase().includes('2')) return 5_000_000;
    return 10_000_000;
  }

  public static async getQD3ExportRatio(): Promise<number> {
    const config = await this.getRuleConfig<QD3Config>(BusinessRuleCodes.QD3);
    return config.exportPriceRatio ?? 1.02;
  }

  public static getDefaultConfig(ruleCode: string): QD1Config | QD2Config | QD3Config | QD5Config | Record<string, never> {
    switch (ruleCode) {
      case BusinessRuleCodes.QD1:
        return { maxDealerTypes: 2, totalDistricts: 20, maxDealersPerDistrict: 4 };
      case BusinessRuleCodes.QD2:
        return { maxProductCount: 5, maxUnitCount: 3 };
      case BusinessRuleCodes.QD3:
        return { tierDebtLimits: { 'Loại 1': 10_000_000, 'Loại 2': 5_000_000 }, exportPriceRatio: 1.02 };
      case BusinessRuleCodes.QD5:
        return { strictPaymentLessThanDebt: true };
      default:
        return {};
    }
  }

  private static safeParse(value: string): unknown {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
}
