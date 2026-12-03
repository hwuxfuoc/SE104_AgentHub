-- The approved reporting design retains only the current/latest change metadata.
-- Move the most recent row from the legacy history/audit tables onto its entity
-- before removing those tables, so an upgrade does not silently discard it.
BEGIN;

ALTER TABLE "BusinessRule"
  ADD COLUMN "lastUpdatedById" TEXT,
  ADD COLUMN "lastUpdatedByRole" TEXT,
  ADD COLUMN "lastUpdateAction" TEXT,
  ADD COLUMN "lastUpdateDetails" TEXT,
  ADD COLUMN "lastUpdateReason" TEXT,
  ADD COLUMN "lastUpdatedAt" TIMESTAMP(3);

ALTER TABLE "Dealer"
  ADD COLUMN "lastUpdatedById" TEXT,
  ADD COLUMN "lastUpdatedByRole" TEXT,
  ADD COLUMN "lastUpdateAction" TEXT,
  ADD COLUMN "lastUpdateDetails" TEXT,
  ADD COLUMN "lastUpdatedAt" TIMESTAMP(3);

ALTER TABLE "Invoice"
  ADD COLUMN "lastUpdatedById" TEXT,
  ADD COLUMN "lastUpdatedByRole" TEXT,
  ADD COLUMN "lastUpdateAction" TEXT,
  ADD COLUMN "lastUpdateDetails" TEXT,
  ADD COLUMN "lastUpdatedAt" TIMESTAMP(3);

ALTER TABLE "Payment"
  ADD COLUMN "lastUpdatedById" TEXT,
  ADD COLUMN "lastUpdatedByRole" TEXT,
  ADD COLUMN "lastUpdateAction" TEXT,
  ADD COLUMN "lastUpdateDetails" TEXT,
  ADD COLUMN "lastUpdatedAt" TIMESTAMP(3);

ALTER TABLE "SalesOrder"
  ADD COLUMN "lastUpdatedById" TEXT,
  ADD COLUMN "lastUpdatedByRole" TEXT,
  ADD COLUMN "lastUpdateAction" TEXT,
  ADD COLUMN "lastUpdateDetails" TEXT,
  ADD COLUMN "lastUpdatedAt" TIMESTAMP(3);

ALTER TABLE "Warehouse"
  ADD COLUMN "lastUpdatedById" TEXT,
  ADD COLUMN "lastUpdatedByRole" TEXT,
  ADD COLUMN "lastUpdateAction" TEXT,
  ADD COLUMN "lastUpdateDetails" TEXT,
  ADD COLUMN "lastUpdatedAt" TIMESTAMP(3);

ALTER TABLE "PurchaseReceipt"
  ADD COLUMN "lastUpdatedById" TEXT,
  ADD COLUMN "lastUpdatedByRole" TEXT,
  ADD COLUMN "lastUpdateAction" TEXT,
  ADD COLUMN "lastUpdateDetails" TEXT,
  ADD COLUMN "lastUpdatedAt" TIMESTAMP(3);

ALTER TABLE "Shipment"
  ADD COLUMN "lastUpdatedById" TEXT,
  ADD COLUMN "lastUpdatedByRole" TEXT,
  ADD COLUMN "lastUpdateAction" TEXT,
  ADD COLUMN "lastUpdateDetails" TEXT,
  ADD COLUMN "lastUpdatedAt" TIMESTAMP(3);

ALTER TABLE "Return"
  ADD COLUMN "lastUpdatedById" TEXT,
  ADD COLUMN "lastUpdatedByRole" TEXT,
  ADD COLUMN "lastUpdateAction" TEXT,
  ADD COLUMN "lastUpdateDetails" TEXT,
  ADD COLUMN "lastUpdatedAt" TIMESTAMP(3);

-- Business-rule history carries the last editor and reason even in databases
-- that never wrote a corresponding generic audit row.
WITH ranked_history AS (
  SELECT h.*, row_number() OVER (PARTITION BY h."ruleId" ORDER BY h."changedAt" DESC, h."id" DESC) AS row_no
  FROM "BusinessRuleHistory" h
)
UPDATE "BusinessRule" br
SET
  "lastUpdatedById" = history."changedById",
  "lastUpdateAction" = 'UPDATE_BUSINESS_RULE',
  "lastUpdateDetails" = json_build_object(
    'oldValue', history."oldValue",
    'newValue', history."newValue",
    'changeReason', history."changeReason"
  )::text,
  "lastUpdateReason" = history."changeReason",
  "lastUpdatedAt" = history."changedAt",
  "updatedAt" = GREATEST(br."updatedAt", history."changedAt")
FROM ranked_history history
WHERE history.row_no = 1 AND history."ruleId" = br."id";

-- Each generic audit record has a stable target in the shared schema. Keep only
-- the latest record per target, as required by the current-state design.
WITH ranked_audit AS (
  SELECT a.*, row_number() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS row_no
  FROM "AuditLog" a
  WHERE a."entity" = 'BUSINESS_RULE' AND a."entityId" IS NOT NULL
)
UPDATE "BusinessRule" br
SET
  "lastUpdatedById" = audit."userId",
  "lastUpdatedByRole" = audit."userRole",
  "lastUpdateAction" = audit."action",
  "lastUpdateDetails" = audit."details",
  "lastUpdatedAt" = audit."createdAt",
  "updatedAt" = GREATEST(br."updatedAt", audit."createdAt")
FROM ranked_audit audit
WHERE audit.row_no = 1
  AND audit."entityId" = br."id"
  AND (br."lastUpdatedAt" IS NULL OR audit."createdAt" >= br."lastUpdatedAt");

WITH ranked_audit AS (
  SELECT a.*, row_number() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS row_no
  FROM "AuditLog" a
  WHERE a."entity" IN ('DEALER', 'DEBT') AND a."entityId" IS NOT NULL
)
UPDATE "Dealer" dealer
SET
  "lastUpdatedById" = audit."userId",
  "lastUpdatedByRole" = audit."userRole",
  "lastUpdateAction" = audit."action",
  "lastUpdateDetails" = audit."details",
  "lastUpdatedAt" = audit."createdAt"
FROM ranked_audit audit
WHERE audit.row_no = 1 AND audit."entityId" = dealer."id";

WITH ranked_audit AS (
  SELECT a.*, row_number() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS row_no
  FROM "AuditLog" a
  WHERE a."entity" = 'INVOICE' AND a."entityId" IS NOT NULL
)
UPDATE "Invoice" invoice
SET
  "lastUpdatedById" = audit."userId",
  "lastUpdatedByRole" = audit."userRole",
  "lastUpdateAction" = audit."action",
  "lastUpdateDetails" = audit."details",
  "lastUpdatedAt" = audit."createdAt"
FROM ranked_audit audit
WHERE audit.row_no = 1 AND audit."entityId" = invoice."id";

WITH ranked_audit AS (
  SELECT a.*, row_number() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS row_no
  FROM "AuditLog" a
  WHERE a."entity" = 'PAYMENT' AND a."entityId" IS NOT NULL
)
UPDATE "Payment" payment
SET
  "lastUpdatedById" = audit."userId",
  "lastUpdatedByRole" = audit."userRole",
  "lastUpdateAction" = audit."action",
  "lastUpdateDetails" = audit."details",
  "lastUpdatedAt" = audit."createdAt"
FROM ranked_audit audit
WHERE audit.row_no = 1 AND audit."entityId" = payment."id";

WITH ranked_audit AS (
  SELECT a.*, row_number() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS row_no
  FROM "AuditLog" a
WHERE a."entity" IN ('ORDER', 'SALES_ORDER') AND a."entityId" IS NOT NULL
)
UPDATE "SalesOrder" sales_order
SET
  "lastUpdatedById" = audit."userId",
  "lastUpdatedByRole" = audit."userRole",
  "lastUpdateAction" = audit."action",
  "lastUpdateDetails" = audit."details",
  "lastUpdatedAt" = audit."createdAt"
FROM ranked_audit audit
WHERE audit.row_no = 1 AND audit."entityId" = sales_order."id";

WITH ranked_audit AS (
  SELECT a.*, row_number() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS row_no
  FROM "AuditLog" a
  WHERE a."entity" = 'WAREHOUSE' AND a."entityId" IS NOT NULL
)
UPDATE "Warehouse" warehouse
SET
  "lastUpdatedById" = audit."userId",
  "lastUpdatedByRole" = audit."userRole",
  "lastUpdateAction" = audit."action",
  "lastUpdateDetails" = audit."details",
  "lastUpdatedAt" = audit."createdAt"
FROM ranked_audit audit
WHERE audit.row_no = 1 AND audit."entityId" = warehouse."id";

WITH ranked_audit AS (
  SELECT a.*, row_number() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS row_no
  FROM "AuditLog" a
  WHERE a."entity" = 'PURCHASE_RECEIPT' AND a."entityId" IS NOT NULL
)
UPDATE "PurchaseReceipt" receipt
SET
  "lastUpdatedById" = audit."userId",
  "lastUpdatedByRole" = audit."userRole",
  "lastUpdateAction" = audit."action",
  "lastUpdateDetails" = audit."details",
  "lastUpdatedAt" = audit."createdAt"
FROM ranked_audit audit
WHERE audit.row_no = 1 AND audit."entityId" = receipt."id";

WITH ranked_audit AS (
  SELECT a.*, row_number() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS row_no
  FROM "AuditLog" a
  WHERE a."entity" = 'SHIPMENT' AND a."entityId" IS NOT NULL
)
UPDATE "Shipment" shipment
SET
  "lastUpdatedById" = audit."userId",
  "lastUpdatedByRole" = audit."userRole",
  "lastUpdateAction" = audit."action",
  "lastUpdateDetails" = audit."details",
  "lastUpdatedAt" = audit."createdAt"
FROM ranked_audit audit
WHERE audit.row_no = 1 AND audit."entityId" = shipment."id";

WITH ranked_audit AS (
  SELECT a.*, row_number() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS row_no
  FROM "AuditLog" a
  WHERE a."entity" = 'RETURN' AND a."entityId" IS NOT NULL
)
UPDATE "Return" sales_return
SET
  "lastUpdatedById" = audit."userId",
  "lastUpdatedByRole" = audit."userRole",
  "lastUpdateAction" = audit."action",
  "lastUpdateDetails" = audit."details",
  "lastUpdatedAt" = audit."createdAt"
FROM ranked_audit audit
WHERE audit.row_no = 1 AND audit."entityId" = sales_return."id";

-- Legacy P5 refunds used the sales-order id as the RETURN audit target. Keep
-- such rows on SalesOrder only when that id is not an actual Return id.
WITH ranked_audit AS (
  SELECT a.*, row_number() OVER (PARTITION BY a."entityId" ORDER BY a."createdAt" DESC, a."id" DESC) AS row_no
  FROM "AuditLog" a
  WHERE a."entity" = 'RETURN' AND a."entityId" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "Return" r WHERE r."id" = a."entityId")
)
UPDATE "SalesOrder" sales_order
SET
  "lastUpdatedById" = audit."userId",
  "lastUpdatedByRole" = audit."userRole",
  "lastUpdateAction" = audit."action",
  "lastUpdateDetails" = audit."details",
  "lastUpdatedAt" = audit."createdAt"
FROM ranked_audit audit
WHERE audit.row_no = 1 AND audit."entityId" = sales_order."id"
  AND (sales_order."lastUpdatedAt" IS NULL OR audit."createdAt" >= sales_order."lastUpdatedAt");

ALTER TABLE "BusinessRule"
  ADD CONSTRAINT "BusinessRule_lastUpdatedById_fkey"
  FOREIGN KEY ("lastUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Dealer"
  ADD CONSTRAINT "Dealer_lastUpdatedById_fkey"
  FOREIGN KEY ("lastUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Invoice"
  ADD CONSTRAINT "Invoice_lastUpdatedById_fkey"
  FOREIGN KEY ("lastUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_lastUpdatedById_fkey"
  FOREIGN KEY ("lastUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SalesOrder"
  ADD CONSTRAINT "SalesOrder_lastUpdatedById_fkey"
  FOREIGN KEY ("lastUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Warehouse"
  ADD CONSTRAINT "Warehouse_lastUpdatedById_fkey"
  FOREIGN KEY ("lastUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PurchaseReceipt"
  ADD CONSTRAINT "PurchaseReceipt_lastUpdatedById_fkey"
  FOREIGN KEY ("lastUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Shipment"
  ADD CONSTRAINT "Shipment_lastUpdatedById_fkey"
  FOREIGN KEY ("lastUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Return"
  ADD CONSTRAINT "Return_lastUpdatedById_fkey"
  FOREIGN KEY ("lastUpdatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DROP TABLE "BusinessRuleHistory";
DROP TABLE "AuditLog";

COMMIT;
