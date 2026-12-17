import { Router, type RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import prisma from '../../../config/prisma.js';
import { authenticate, requireRoles, type AuthUser } from '../../../middleware/auth.middleware.js';
import { AppError, BusinessRuleViolationError, NotFoundError } from '../../../middleware/error.middleware.js';
import { BusinessRulesService } from '../../rules/business-rules.service.js';

const text = (max: number) => z.string().trim().min(1).max(max);
const tierBody = z.object({ name: text(200), maxDebt: z.number().int().min(0).max(2_147_483_647), isActive: z.boolean().optional() });
const listQuery = z.object({
  search: text(200).optional(), includeInactive: z.enum(['true', 'false']).default('false'),
  page: z.coerce.number().int().positive().max(1_000_000).optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  sortBy: z.enum(['name', 'createdAt']).default('name'), sortOrder: z.enum(['asc', 'desc']).default('asc'),
}).strict();
const read = requireRoles('ADMIN', 'SALES', 'ACCOUNTANT', 'WAREHOUSE', 'DEALER');
const write = requireRoles('ADMIN');
const route = (handler: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve().then(() => handler(req, res, next)).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientUnknownRequestError && /code: "23001"/.test(error.message)) {
      return next(new AppError('Danh mục đang được sử dụng', 409, 'REFERENCE_IN_USE'));
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') return next(new AppError('Mã hoặc tên danh mục đã tồn tại', 409, 'REFERENCE_DUPLICATE'));
      if (error.code === 'P2003') return next(new AppError('Danh mục đang được sử dụng', 409, 'REFERENCE_IN_USE'));
      if (error.code === 'P2025') return next(new NotFoundError('Reference'));
      if (error.code === 'P2034') return next(new AppError('Vui lòng thử lại giao dịch', 409, 'WRITE_CONFLICT'));
    }
    next(error);
  });
};

async function syncTierConfig(tx: Prisma.TransactionClient, actor: AuthUser) {
  const rule = await tx.businessRule.findUnique({ where: { code: 'QD3' } });
  if (!rule) throw new NotFoundError('Business rule', 'QD3');
  let config: Record<string, unknown>;
  try { config = JSON.parse(rule.value); }
  catch { throw new AppError('Cấu hình QĐ3 không hợp lệ', 500, 'INVALID_QD3_CONFIG'); }
  const tiers = await tx.dealerTier.findMany();
  const value = { ...config, tierDebtLimits: Object.fromEntries(tiers.map(t => [t.name, t.maxDebt])) };
  await tx.businessRule.update({ where: { id: rule.id }, data: {
    value: JSON.stringify(value), lastUpdatedById: actor.id, lastUpdatedByRole: actor.role,
    lastUpdateAction: 'UPDATE_DEALER_TIER', lastUpdatedAt: new Date(),
    lastUpdateReason: 'Cập nhật danh mục loại đại lý',
    lastUpdateDetails: JSON.stringify({ oldValue: config, newValue: value }),
  } });
}

export function referenceRoutes() {
  const router = Router();
  router.use(authenticate);
  router.get('/', read, route(async (req, res) => {
    const q = listQuery.parse(req.query);
    const where = { ...(q.includeInactive === 'true' && req.user!.role !== 'DEALER' ? {} : { isActive: true }),
      ...(q.search ? { name: { contains: q.search, mode: 'insensitive' as const } } : {}) };
    const paged = q.page !== undefined || q.limit !== undefined;
    const page = q.page ?? 1, limit = q.limit ?? 20;
    const options = { where, orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' as const }],
      ...(paged ? { skip: (page - 1) * limit, take: limit } : {}) };
    const [total, data] = await prisma.$transaction([prisma.dealerTier.count({ where }), prisma.dealerTier.findMany(options)]);
    res.json({ success: true, data, ...(paged ? { pagination: { total, page, limit, totalPages: Math.ceil(total / limit) } } : {}) });
  }));
  router.get('/:id', read, route(async (req, res) => {
    const where = { id: text(100).parse(req.params.id), ...(req.user!.role === 'DEALER' ? { isActive: true } : {}) };
    const data = await prisma.dealerTier.findFirst({ where });
    if (!data) throw new NotFoundError('Reference');
    res.json({ success: true, data });
  }));
  for (const method of ['post', 'patch', 'delete'] as const) {
    router[method](method === 'post' ? '/' : '/:id', write, route(async (req, res) => {
      const key = method === 'post' ? undefined : text(100).parse(req.params.id);
      const schema = tierBody;
      const input = method === 'delete' ? {} : (method === 'post' ? schema : schema.partial())
        .strict().parse(req.body);
      if (method === 'patch' && Object.keys(input).length === 0) throw new AppError('Provide at least one field', 400, 'VALIDATION_ERROR');
      const result = await prisma.$transaction(async tx => {
        // Shared with QD1/QD3 updates: guard -> districts -> tiers -> rule.
        await tx.$executeRaw`UPDATE "CommercialCatalogGuard" SET "id" = 1 WHERE "id" = 1`;
        await tx.$queryRaw`SELECT "id" FROM "DealerTier" ORDER BY "id" FOR UPDATE`;
        const existing = key ? await tx.dealerTier.findUnique({ where: { id: key } }) : null;
        if (key && !existing) throw new NotFoundError('DealerTier', key);
        const data = input as Partial<z.infer<typeof tierBody>>;
        if (existing && data.maxDebt !== undefined && data.maxDebt !== existing.maxDebt) {
          throw new AppError('Đổi hạn mức qua /business-rules/QD3 để xác nhận giảm hạn mức', 409, 'USE_QD3_FOR_DEBT_LIMIT');
        }
        const activates = method === 'post' ? data.isActive !== false : existing?.isActive === false && data.isActive === true;
        if (activates) {
          const rule = await tx.businessRule.findUnique({ where: { code: 'QD1' } });
          const config = z.object({ maxDealerTypes: z.number().int().positive() })
            .parse(rule ? JSON.parse(rule.value) : BusinessRulesService.getDefaultConfig('QD1'));
          if (await tx.dealerTier.count({ where: { isActive: true } }) >= config.maxDealerTypes) {
            throw new BusinessRuleViolationError('QD1', 'Đã đạt giới hạn số loại đại lý');
          }
        }
        const tier = method === 'delete' ? await tx.dealerTier.delete({ where: { id: key! } })
          : method === 'post' ? await tx.dealerTier.create({ data: input as z.infer<typeof tierBody> })
            : await tx.dealerTier.update({ where: { id: key! }, data });
        await syncTierConfig(tx, req.user!);
        return tier;
      });
      BusinessRulesService.invalidateCache('QD3');
      if (method === 'delete') { res.status(204).end(); return; }
      res.status(method === 'post' ? 201 : 200).json({ success: true, data: result });
    }));
  }
  return router;
}
