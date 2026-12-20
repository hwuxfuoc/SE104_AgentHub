import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import prisma from '../../src/config/prisma.js';
import { generateToken } from '../../src/middleware/auth.middleware.js';

describe('Finance dealer access boundaries', () => {
  const app = createApp();
  let ownId: string;
  let otherId: string;
  let token: string;
  const unlinked = generateToken({ id: 'unlinked', email: 'unlinked@example.com', fullName: 'Unlinked', role: 'DEALER' });
  beforeAll(async () => {
    const dealers = await prisma.dealer.findMany({ take: 2 });
    ownId = dealers[0].id;
    otherId = dealers[1].id;
    token = generateToken({ id: 'dealer', email: 'dealer@example.com', fullName: 'Dealer', role: 'DEALER', dealerId: ownId });
  });
  it('denies anonymous and dealer overview while allowing finance staff', async () => {
    expect((await request(app).get('/api/v1/dealers/overview')).status).toBe(401);
    for (const auth of [token, unlinked]) {
      expect((await request(app).get('/api/v1/dealers/overview').auth(auth, { type: 'bearer' })).status).toBe(403);
    }
    const staff = generateToken({ id: 'staff', email: 'staff@example.com', fullName: 'Staff', role: 'ACCOUNTANT' });
    expect((await request(app).get('/api/v1/dealers/overview').auth(staff, { type: 'bearer' })).status).toBe(200);
  });
  it('allows own debt and ledger but denies another dealer and unlinked accounts', async () => {
    for (const route of ['debt', 'debt-ledger']) {
      expect((await request(app).get(`/api/v1/dealers/${ownId}/${route}`).auth(token, { type: 'bearer' })).status).toBe(200);
      expect((await request(app).get(`/api/v1/dealers/${otherId}/${route}`).auth(token, { type: 'bearer' })).status).toBe(403);
      expect((await request(app).get(`/api/v1/dealers/${ownId}/${route}`).auth(unlinked, { type: 'bearer' })).status).toBe(403);
    }
  });
  it('rejects unlinked lists and prevents dealer query overrides', async () => {
    for (const route of ['invoices', 'payments']) {
      expect((await request(app).get(`/api/v1/${route}`).auth(unlinked, { type: 'bearer' })).status).toBe(403);
      const result = await request(app).get(`/api/v1/${route}?dealerId=${otherId}`).auth(token, { type: 'bearer' });
      expect(result.status).toBe(200);
      for (const item of result.body.data) expect(item.dealerId).toBe(ownId);
      const record = route === 'invoices' ? await prisma.invoice.findFirst() : await prisma.payment.findFirst();
      if (record) {
        expect((await request(app).get(`/api/v1/${route}/${record.id}`).auth(unlinked, { type: 'bearer' })).status).toBe(403);
      }
    }
  });
});
