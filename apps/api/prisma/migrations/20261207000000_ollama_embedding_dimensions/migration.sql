DROP INDEX IF EXISTS "document_chunks_embedding_idx";

DELETE FROM "document_chunks";
UPDATE "documents" SET "status" = 'FAILED' WHERE "status" = 'READY';

ALTER TABLE "document_chunks"
  ALTER COLUMN "embedding" TYPE vector(768);
