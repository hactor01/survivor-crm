-- CreateEnum
CREATE TYPE "InvoiceRequestStatus" AS ENUM ('PENDING', 'CREATED', 'SENDING', 'SENT', 'ERROR');

-- CreateEnum
CREATE TYPE "EDocKind" AS ENUM ('E_INVOICE', 'E_ARCHIVE');

-- CreateTable
CREATE TABLE "invoice_requests" (
    "id" TEXT NOT NULL,
    "quote_id" TEXT,
    "installment_id" TEXT,
    "external_reference_key" UUID NOT NULL,
    "status" "InvoiceRequestStatus" NOT NULL DEFAULT 'PENDING',
    "issue_date" DATE NOT NULL,
    "due_date" DATE,
    "method" TEXT,
    "parasut_estimate_id" TEXT,
    "parasut_invoice_id" TEXT,
    "invoice_no" TEXT,
    "e_doc_kind" "EDocKind",
    "e_doc_to" TEXT,
    "trackable_job_id" TEXT,
    "net_total" DECIMAL(18,2),
    "currency" TEXT,
    "error" TEXT,
    "requested_by" TEXT NOT NULL,
    "sent_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoice_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "invoice_requests_quote_id_key" ON "invoice_requests"("quote_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_requests_installment_id_key" ON "invoice_requests"("installment_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_requests_external_reference_key_key" ON "invoice_requests"("external_reference_key");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_requests_parasut_invoice_id_key" ON "invoice_requests"("parasut_invoice_id");

-- CreateIndex
CREATE INDEX "invoice_requests_status_idx" ON "invoice_requests"("status");

-- AddForeignKey
ALTER TABLE "invoice_requests" ADD CONSTRAINT "invoice_requests_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_requests" ADD CONSTRAINT "invoice_requests_installment_id_fkey" FOREIGN KEY ("installment_id") REFERENCES "installments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
