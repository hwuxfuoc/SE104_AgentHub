-- Preserve existing dealer codes; new admissions use the report's DL0001 format.
CREATE SEQUENCE dealer_code_seq;
SELECT setval('dealer_code_seq', COALESCE(MAX(substring("code" FROM 3)::bigint), 0) + 1, false)
FROM "Dealer" WHERE "code" ~ '^DL[0-9]{4}$';

ALTER TABLE "Product" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "UnitOfMeasure" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

-- A SKU with stock or voucher history must keep its product and stock unit.
CREATE FUNCTION protect_sku_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."productId" IS DISTINCT FROM OLD."productId" OR
    (NEW."unit" IS DISTINCT FROM OLD."unit" AND EXISTS (SELECT 1 FROM "UnitOfMeasure" WHERE "name" = OLD."unit")) THEN
    IF EXISTS (SELECT 1 FROM "Inventory" WHERE "skuId" = OLD."id")
      OR EXISTS (SELECT 1 FROM "PurchaseReceiptLine" WHERE "skuId" = OLD."id")
      OR EXISTS (SELECT 1 FROM "OrderItem" WHERE "skuId" = OLD."id") THEN
      RAISE EXCEPTION 'SKU_IDENTITY_IN_USE' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Sku_identity_guard" BEFORE UPDATE OF "productId", "unit" ON "Sku"
  FOR EACH ROW EXECUTE FUNCTION protect_sku_identity();
