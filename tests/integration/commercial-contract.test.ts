import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import prisma from '../../src/config/prisma.js';
import { createApp } from '../../src/app.js';
import { generateToken } from '../../src/middleware/auth.middleware.js';

describe('P3 report alignment and P1/P2/P4 contracts', () => {
  const app = createApp();
  let admin: string;
  let dealer: string;
  let skuId: string;
  let productId: string;
  let warehouseId: string;
  let dealerId: string;
  const orders: string[] = [];
  const get = (path: string, token = admin) => request(app).get(`/api/v1/${path}`)
    .set('Authorization', `Bearer ${token}`);
  const patch = (path: string, body: object) => request(app).patch(`/api/v1/${path}`)
    .set('Authorization', `Bearer ${admin}`).send(body);
  const order = () => request(app).post('/api/v1/sales-orders').set('Authorization', `Bearer ${admin}`)
    .send({ dealerId, warehouseId, items: [{ skuId, quantity: 1 }] });
  beforeAll(async () => {
    admin = generateToken(await prisma.user.findUniqueOrThrow({ where: { email: 'admin@agenthub.vn' } }));
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'dealer1@agenthub.vn' } });
    dealer = generateToken(user);
    dealerId = user.dealerId!;
    const sku = await prisma.sku.findUniqueOrThrow({ where: { code: 'SKU-SP001' } });
    skuId = sku.id;
    productId = sku.productId;
    warehouseId = (await prisma.warehouse.findUniqueOrThrow({ where: { code: 'KHO-CHINH' } })).id;
  });
  afterAll(async () => {
    await prisma.salesOrder.deleteMany({ where: { id: { in: orders } } });
    await prisma.$disconnect();
  });

  it('keeps product and SKU identities distinct and protects import prices', async () => {
    const products = await get('products');
    expect(products.status).toBe(200);
    expect(products.body.pagination).toBeDefined();
    expect(products.body.data.some((p: { id: string }) => p.id === productId)).toBe(true);
    const sku = await get(`skus/${skuId}`, dealer);
    expect(sku.status).toBe(200);
    expect(sku.body.data.product.id).toBe(productId);
    expect(sku.body.data.price).not.toHaveProperty('importPrice');
    expect(sku.body.data.availableStock).toEqual(expect.any(Number));
    expect((await get(`skus/${skuId}`)).body.data.price.importPrice).toEqual(expect.any(Number));
    const operational = await get('fulfillment/products');
    expect(operational.status).toBe(200);
    expect(operational.body.data.some((p: { skuId: string }) => p.skuId === skuId)).toBe(true);
    expect((await get('fulfillment/products', dealer)).status).toBe(403);
  });

  it('uses a new QD3 ratio immediately while preserving existing order prices', async () => {
    const rule = await prisma.businessRule.findUniqueOrThrow({ where: { code: 'QD3' } });
    const before = await order();
    expect(before.status).toBe(201);
    orders.push(before.body.data.id);
    try {
      const config = { ...JSON.parse(rule.value), exportPriceRatio: 1.1 };
      expect((await patch('business-rules/QD3', { value: config })).status).toBe(200);
      const prices = await get(`pricing?skuId=${skuId}`);
      const expected = Math.round(prices.body.data[0].importPrice * 1.1);
      expect(prices.body.data[0].exportPrice).toBe(expected);
      expect((await get(`skus/${skuId}`, dealer)).body.data.price.exportPrice).toBe(expected);
      const next = await order();
      expect(next.status).toBe(201);
      orders.push(next.body.data.id);
      expect(next.body.data.items[0].unitPrice).toBe(expected);
      const persisted = await prisma.orderItem.findFirstOrThrow({ where: { salesOrderId: before.body.data.id } });
      expect(persisted.unitPrice).toBe(before.body.data.items[0].unitPrice);
      const anotherUnit = await prisma.unitOfMeasure.findFirstOrThrow({ where: { name: { not: next.body.data.items[0].unit } } });
      expect((await patch(`skus/${skuId}`, { unit: anotherUnit.name })).status).toBe(409);
    } finally {
      await patch('business-rules/QD3', { value: JSON.parse(rule.value) });
    }
  });

  it('retains inactive catalog records but excludes them from new dealer transactions', async () => {
    try {
      expect((await patch(`products/${productId}`, { isActive: false })).status).toBe(200);
      expect((await get(`products/${productId}`, dealer)).status).toBe(404);
      expect((await get(`skus/${skuId}`, dealer)).status).toBe(404);
      expect((await get(`products/${productId}`)).body.data.isActive).toBe(false);
      expect((await order()).status).toBe(400);
      const receipt = await request(app).post('/api/v1/purchase-receipts')
        .set('Authorization', `Bearer ${admin}`).send({ warehouseId, lines: [{ skuId, quantity: 1, unitCost: 100 }] });
      expect(receipt.status).toBe(404);
    } finally {
      await patch(`products/${productId}`, { isActive: true });
    }
  });
  it('renames a unit without rewriting the unit stored on existing order items', async () => {
    const sku = await prisma.sku.findUniqueOrThrow({ where: { id: skuId }, include: { unitOfMeasure: true } });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { salesOrderId: { in: orders } } });
    try {
      expect((await patch(`units/${sku.unitOfMeasure.id}`, { name: 'P3 renamed unit' })).status).toBe(200);
      expect((await prisma.sku.findUniqueOrThrow({ where: { id: skuId } })).unit).toBe('P3 renamed unit');
      expect((await prisma.orderItem.findUniqueOrThrow({ where: { id: item.id } })).unit).toBe(item.unit);
    } finally {
      await patch(`units/${sku.unitOfMeasure.id}`, { name: sku.unit });
    }
  });
});
