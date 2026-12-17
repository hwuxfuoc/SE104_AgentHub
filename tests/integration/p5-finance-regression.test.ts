import { beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import prisma from '../../src/config/prisma.js';
import { OrderIntegrationService } from '../../src/modules/integration/order-integration.service.js';
import { PaymentService } from '../../src/modules/finance/payment/payment.service.js';
import { ReportService } from '../../src/modules/finance/reports/report.service.js';

describe('P5 finance regression', () => {
  let districtId: string;
  let tierId: string;

  beforeAll(async () => {
    districtId = (await prisma.district.create({ data: { code: `P5-${randomUUID()}`, name: 'P5 test' } })).id;
    tierId = (await prisma.dealerTier.findUniqueOrThrow({ where: { name: 'Loại 1' } })).id;
  });

  async function dealer(debt = 0) {
    return prisma.dealer.create({ data: {
      code: `P5-${randomUUID()}`, name: 'P5 regression', phone: '0901234567', address: 'Test', email: '',
      districtId, tierId, currentDebt: debt,
    } });
  }

  it('records unpaid, partially paid and fully paid deliveries and retries only once', async () => {
    const d = await dealer();
    for (const [paid, remaining, status] of [[0, 1000, 'UNPAID'], [400, 600, 'PARTIALLY_PAID'], [1000, 0, 'PAID']] as const) {
      const order = await prisma.salesOrder.create({ data: {
        orderNumber: `P5-${randomUUID()}`, dealerId: d.id, totalAmount: 1000, paidAmount: paid, remainingAmount: remaining,
      } });
      const result = await OrderIntegrationService.processShipmentDeliveryToInvoice({ salesOrderId: order.id });
      expect(result.alreadyExists).toBe(false);
      expect(result.invoice).toMatchObject({ totalAmount: 1000, paidAmount: paid, remainingAmount: remaining, status });
      const entry = await prisma.debtLedger.findFirstOrThrow({ where: { referenceId: result.invoice.id } });
      expect(entry.debitAmount).toBe(remaining);
      expect(entry.currentBalance - entry.previousBalance).toBe(remaining);
      expect((await OrderIntegrationService.processShipmentDeliveryToInvoice({ salesOrderId: order.id })).alreadyExists).toBe(true);
      expect(await prisma.invoice.count({ where: { salesOrderId: order.id } })).toBe(1);
    }
    expect((await prisma.dealer.findUniqueOrThrow({ where: { id: d.id } })).currentDebt).toBe(1600);
  });

  it('serializes two receipts that would jointly exceed the same debt', async () => {
    const d = await dealer(1000);
    const attempts = await Promise.allSettled([1, 2].map((n) => PaymentService.createPayment({
      dealerId: d.id, amount: 700, receiptNumber: `P5-RACE-${n}-${d.id}`,
    })));
    expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((a) => a.status === 'rejected')).toHaveLength(1);
    expect((await prisma.dealer.findUniqueOrThrow({ where: { id: d.id } })).currentDebt).toBe(300);
    expect(await prisma.payment.count({ where: { dealerId: d.id } })).toBe(1);
    expect(await prisma.debtLedger.count({ where: { dealerId: d.id, transactionType: 'PAYMENT' } })).toBe(1);
  });

  it('places sales and debt entries at UTC+7 month boundaries, including year rollover', async () => {
    const d = await dealer();
    const times = ['2040-12-31T16:59:59.999Z', '2040-12-31T17:00:00.000Z', '2041-01-31T16:59:59.999Z', '2041-01-31T17:00:00.000Z'];
    for (const [index, time] of times.entries()) {
      await prisma.invoice.create({ data: {
        invoiceNumber: `P5-BOUND-${index}-${d.id}`, dealerId: d.id, totalAmount: 100, remainingAmount: 100, issueDate: new Date(time),
      } });
      await prisma.debtLedger.create({ data: {
        dealerId: d.id, transactionType: 'INVOICE', referenceType: 'INVOICE', debitAmount: 100,
        previousBalance: index * 100, currentBalance: (index + 1) * 100, createdAt: new Date(time),
      } });
    }
    const sales = await ReportService.getSalesReport(1, 2041);
    expect(sales.rows.find((row) => row.dealerId === d.id)).toMatchObject({ exportCount: 2, totalRevenue: 200 });
    const debt = await ReportService.getDebtReport(1, 2041);
    expect(debt.rows.find((row) => row.dealerId === d.id)).toMatchObject({ openingDebt: 100, incurredDebit: 200, closingDebt: 300 });
  });
});
