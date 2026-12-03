import { PrismaClient } from '@prisma/client';
import { expect, it } from 'vitest';
import { createTestSchema, prismaCli } from '../setup-database.js';

it('baselines a PostgreSQL P5 schema and preserves dealer debt during the P3 upgrade', async () => {
  const database = await createTestSchema('agenthub_upgrade');
  const client = new PrismaClient({ datasources: { db: { url: database.url } } });
  try {
    prismaCli(['db', 'execute', '--file', 'prisma/migrations/0_init/migration.sql', '--url', database.url], database.url);
    await client.$executeRaw`INSERT INTO "District" (id, code, name, "updatedAt") VALUES ('old-q', 'OLD-Q', 'Old district', CURRENT_TIMESTAMP)`;
    await client.$executeRaw`INSERT INTO "DealerTier" (id, name, "updatedAt") VALUES ('old-tier', 'Old tier', CURRENT_TIMESTAMP)`;
    await client.$executeRaw`INSERT INTO "Dealer" (id, code, name, phone, address, email, "districtId", "tierId", "currentDebt", "updatedAt")
      VALUES ('old-dealer', 'OLD-DL', 'Old dealer', '0901234567', 'Old address', 'old@example.com', 'old-q', 'old-tier', 123450, CURRENT_TIMESTAMP)`;
    await client.$executeRaw`INSERT INTO "User" (id, email, "passwordHash", "fullName", role, "updatedAt")
      VALUES ('old-admin', 'old-admin@example.com', 'hash', 'Old admin', 'ADMIN', CURRENT_TIMESTAMP)`;
    await client.$executeRaw`INSERT INTO "Dealer" (id, code, name, phone, address, email, "districtId", "tierId", "updatedAt")
      VALUES ('numbered-dealer', 'DL0042', 'Numbered dealer', '0901234567', 'Old address', '', 'old-q', 'old-tier', CURRENT_TIMESTAMP)`;
    await client.$executeRaw`INSERT INTO "BusinessRule" (id, code, name, value, "updatedAt")
      VALUES ('old-rule', 'QD3', 'Old QD3', '{"tierDebtLimits":{"Old tier":10000000},"exportPriceRatio":1.02}', CURRENT_TIMESTAMP)`;
    await client.$executeRaw`INSERT INTO "BusinessRuleHistory" (id, "ruleId", "changedById", "oldValue", "newValue", "changeReason", "changedAt")
      VALUES ('old-rule-history', 'old-rule', 'old-admin', '{"tierDebtLimits":{"Old tier":12000000}}', '{"tierDebtLimits":{"Old tier":10000000}}', 'Reduced limit', CURRENT_TIMESTAMP)`;
    await client.$executeRaw`INSERT INTO "AuditLog" (id, "userId", "userRole", action, entity, "entityId", details, "createdAt")
      VALUES ('old-rule-audit', 'old-admin', 'ADMIN', 'UPDATE_BUSINESS_RULE', 'BUSINESS_RULE', 'old-rule', '{"source":"legacy"}', CURRENT_TIMESTAMP)`;
    await client.$executeRaw`INSERT INTO "AuditLog" (id, "userId", "userRole", action, entity, "entityId", details, "createdAt")
      VALUES ('old-dealer-audit', 'old-admin', 'ADMIN', 'UPDATE_DEALER', 'DEALER', 'old-dealer', '{"source":"dealer-legacy"}', CURRENT_TIMESTAMP)`;
    prismaCli(['migrate', 'resolve', '--applied', '0_init'], database.url);
    prismaCli(['migrate', 'deploy'], database.url);
    const dealer = await client.dealer.findUniqueOrThrow({ where: { id: 'old-dealer' }, include: { district: true, tier: true } });
    expect(dealer.currentDebt).toBe(123450);
    expect(dealer.code).toBe('OLD-DL');
    expect(dealer.lastUpdatedById).toBe('old-admin');
    expect(dealer.lastUpdateAction).toBe('UPDATE_DEALER');
    const duplicateFields = await client.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'Dealer' AND column_name = 'updatedById'`;
    expect(duplicateFields).toHaveLength(0);
    const [sequence] = await client.$queryRaw<Array<{ value: bigint }>>`SELECT nextval('dealer_code_seq') AS value`;
    expect(sequence.value).toBe(43n);
    expect(dealer.district.isActive).toBe(true);
    expect(dealer.tier.isActive).toBe(true);
    const rule = await client.businessRule.findUniqueOrThrow({ where: { id: 'old-rule' }, include: { lastUpdatedBy: true } });
    expect(rule.lastUpdatedBy?.id).toBe('old-admin');
    expect(rule.lastUpdateAction).toBe('UPDATE_BUSINESS_RULE');
    expect(rule.lastUpdateReason).toBe('Reduced limit');
    expect(rule.lastUpdateDetails).toContain('legacy');
    const droppedTables = await client.$queryRaw<Array<{ history: string | null; audit: string | null }>>`
      SELECT to_regclass('"BusinessRuleHistory"')::text AS history, to_regclass('"AuditLog"')::text AS audit`;
    expect(droppedTables[0]).toEqual({ history: null, audit: null });
    const triggers = await client.$queryRaw<Array<{ trigger_name: string }>>`
      SELECT trigger_name FROM information_schema.triggers
      WHERE trigger_schema = current_schema() AND trigger_name = 'Dealer_qd1_guard'`;
    expect(triggers.length).toBeGreaterThan(0);
  } finally {
    await client.$disconnect();
    await database.cleanup();
  }
});
