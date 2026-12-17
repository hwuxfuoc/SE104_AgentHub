BEGIN;

ALTER TABLE "SalesOrder"
  ADD COLUMN "paidAmount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "remainingAmount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "issueDate" TIMESTAMP(3);

UPDATE "SalesOrder"
SET "remainingAmount" = "totalAmount",
    "issueDate" = "createdAt";

ALTER TABLE "SalesOrder"
  ALTER COLUMN "issueDate" SET NOT NULL,
  ALTER COLUMN "issueDate" SET DEFAULT CURRENT_TIMESTAMP,
  ADD CONSTRAINT "SalesOrder_payment_amounts_check"
    CHECK ("paidAmount" >= 0 AND "remainingAmount" >= 0 AND "paidAmount" + "remainingAmount" = "totalAmount");

COMMIT;
