-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "parasut_product_id" TEXT NOT NULL,
    "code" TEXT,
    "name" TEXT NOT NULL,
    "unit" TEXT,
    "vat_rate" DECIMAL(5,2) NOT NULL DEFAULT 20,
    "list_price" DECIMAL(18,4),
    "currency" TEXT NOT NULL DEFAULT 'TRL',
    "buying_price" DECIMAL(18,4),
    "buying_currency" TEXT,
    "inventory_tracking" BOOLEAN NOT NULL DEFAULT false,
    "stock_count" DECIMAL(18,4),
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "missing_in_parasut" BOOLEAN NOT NULL DEFAULT false,
    "last_synced_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "products_parasut_product_id_key" ON "products"("parasut_product_id");

-- CreateIndex
CREATE INDEX "products_name_idx" ON "products"("name");

-- CreateIndex
CREATE INDEX "products_code_idx" ON "products"("code");
