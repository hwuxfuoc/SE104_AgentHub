import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import prisma from '../../src/config/prisma.js';
import { generateToken } from '../../src/middleware/auth.middleware.js';

describe('P3 reference administration and BM1 frontend contract', () => {
  const app = createApp();
  let admin: string, sales: string, dealerToken: string, districtId: string, tierId: string;
  let savedQd1: string, savedQd3: string;
  const ids: string[] = [];
  const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, body = {}, token = admin) =>
    request(app)[method](`/api/v1/${path}`).set('Authorization', `Bearer ${token}`).send(body);
  beforeAll(async () => {
    admin = generateToken(await prisma.user.findUniqueOrThrow({ where: { email: 'admin@agenthub.vn' } }));
    sales = generateToken(await prisma.user.findUniqueOrThrow({ where: { email: 'sales@agenthub.vn' } }));
    dealerToken = generateToken(await prisma.user.findUniqueOrThrow({ where: { email: 'dealer1@agenthub.vn' } }));
    savedQd1 = (await prisma.businessRule.findUniqueOrThrow({ where: { code: 'QD1' } })).value;
    savedQd3 = (await prisma.businessRule.findUniqueOrThrow({ where: { code: 'QD3' } })).value;
  });
  afterAll(async () => {
    await prisma.dealer.deleteMany({ where: { id: { in: ids } } });
    if (tierId) await prisma.dealerTier.deleteMany({ where: { id: tierId } });
    if (districtId) await prisma.district.deleteMany({ where: { id: districtId } });
    await prisma.businessRule.update({ where: { code: 'QD1' }, data: { value: savedQd1 } });
    await prisma.businessRule.update({ where: { code: 'QD3' }, data: { value: savedQd3 } });
    await prisma.$disconnect();
  });
  it('keeps districts read-only and restricts tier changes to Admin', async () => {
    districtId = (await prisma.district.create({ data: { code: 'REF-Q', name: 'Quận P3' } })).id;
    expect((await call('get', 'districts')).body.data).toBeInstanceOf(Array);
    expect((await call('post', 'districts', { code: 'NOT-ALLOWED', name: 'Extra' })).status).toBe(404);
    expect((await call('post', 'dealer-tiers', { name: 'Forbidden', maxDebt: 0 }, sales)).status).toBe(403);
  });
  it('enforces tier capacity and atomically synchronizes tier names and limits with QD3', async () => {
    const body = { name: 'Loại P3 test', maxDebt: 123456 };
    expect((await call('post', 'dealer-tiers', body)).status).toBe(422);
    expect((await call('patch', 'business-rules/QD1', { value: { ...JSON.parse(savedQd1), maxDealerTypes: 3 } })).status).toBe(200);
    const created = await call('post', 'dealer-tiers', body);
    expect(created.status).toBe(201);
    tierId = created.body.data.id;
    const config = () => call('get', 'business-rules/QD3');
    expect((await config()).body.data.config.tierDebtLimits[body.name]).toBe(body.maxDebt);
    expect((await call('patch', `dealer-tiers/${tierId}`, { name: 'Loại P3 renamed' })).status).toBe(200);
    const renamed = (await config()).body.data.config;
    expect(renamed.tierDebtLimits).not.toHaveProperty(body.name);
    expect(renamed.tierDebtLimits['Loại P3 renamed']).toBe(body.maxDebt);
    expect((await call('patch', `dealer-tiers/${tierId}`, { maxDebt: 1 })).body.code).toBe('USE_QD3_FOR_DEBT_LIMIT');
    const next = { ...renamed, tierDebtLimits: { ...renamed.tierDebtLimits, 'Loại P3 renamed': 100 } };
    expect((await call('patch', 'business-rules/QD3', { value: next })).status).toBe(409);
    expect((await call('patch', 'business-rules/QD3', { value: next, confirmDebtLimitReduction: true })).status).toBe(200);
    expect((await call('get', `dealer-tiers/${tierId}`)).body.data.maxDebt).toBe(100);
  });
  it('accepts blank email from Admin and edits historical references without reactivating them', async () => {
    const input = { name: 'Đại Lý Kiểm Thử', phone: '0901234567', address: '123 ABC', email: '', districtId, tierId };
    const created = await call('post', 'dealers', input, sales);
    expect(created.status).toBe(201);
    const dealerId = created.body.data.id;
    ids.push(dealerId);
    const higherTier = await prisma.dealerTier.findUniqueOrThrow({ where: { name: 'Loại 1' } });
    expect((await call('patch', `dealers/${dealerId}`, { tierId: higherTier.id }, sales)).status).toBe(200);
    await prisma.dealer.update({ where: { id: dealerId }, data: { currentDebt: 101 } });
    const overLimit = await call('patch', `dealers/${dealerId}`, { tierId }, sales);
    expect(overLimit.status).toBe(422);
    expect(overLimit.body.code).toBe('RULE_VIOLATION_QD3');
    expect((await prisma.dealer.findUniqueOrThrow({ where: { id: dealerId } })).tierId).toBe(higherTier.id);
    await prisma.dealer.update({ where: { id: dealerId }, data: { currentDebt: 100 } });
    expect((await call('patch', `dealers/${dealerId}`, { tierId }, sales)).status).toBe(200);

    expect((await call('delete', `dealer-tiers/${tierId}`)).status).toBe(409);
    await prisma.district.update({ where: { id: districtId }, data: { isActive: false } });
    expect((await call('patch', `dealer-tiers/${tierId}`, { isActive: false })).status).toBe(200);
    const updated = await call('patch', `dealers/${dealerId}`, { ...input, address: '456 ABC' }, sales);
    expect(updated.status).toBe(200);
    expect(updated.body.data.email).toBe('');
    expect((await call('post', 'dealers', input, sales)).status).toBe(422);

    expect((await call('get', 'dealer-tiers?includeInactive=true', {}, dealerToken)).body.data.some((t: { id: string }) => t.id === tierId)).toBe(false);
    expect((await call('get', 'dealers?search=kiểm%20thử', {}, sales)).body.data.some((d: { id: string }) => d.id === dealerId)).toBe(true);
    await prisma.dealer.delete({ where: { id: dealerId } });
    expect((await call('delete', `dealer-tiers/${tierId}`)).status).toBe(204);
    const config = await call('get', 'business-rules/QD3');
    expect(config.body.data.config.tierDebtLimits).not.toHaveProperty('Loại P3 renamed');
  });
});
