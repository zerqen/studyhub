-- StudyHub: статусы изучения тем, разделы-чеклист и порядок тем. Только добавления, можно запускать повторно.

ALTER TABLE "Lecture" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'NOT_STARTED';
ALTER TABLE "Lecture" ADD COLUMN IF NOT EXISTS "sections" JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "Lecture" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Lecture" ADD COLUMN IF NOT EXISTS "studiedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Lecture_userId_status_idx" ON "Lecture"("userId", "status");
CREATE INDEX IF NOT EXISTS "Lecture_subjectId_sortOrder_idx" ON "Lecture"("subjectId", "sortOrder");
