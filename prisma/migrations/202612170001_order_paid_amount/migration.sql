ALTER TABLE "SalesOrder" ADD COLUMN "paidAmount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SalesOrder" ADD CONSTRAINT "SalesOrder_paidAmount_check"
  CHECK ("paidAmount" >= 0 AND "paidAmount" <= "totalAmount");
