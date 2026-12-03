CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE "UserRole" AS ENUM ('TEACHER', 'STUDENT');
CREATE TYPE "DocumentStatus" AS ENUM ('PROCESSING', 'READY', 'FAILED');
CREATE TYPE "ActivityType" AS ENUM ('QUIZ', 'FLASHCARDS', 'FACTS');
CREATE TYPE "ActivityStatus" AS ENUM ('DRAFT', 'PUBLISHED');

CREATE TABLE "users" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "role" "UserRole" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "classes" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "joinCode" TEXT NOT NULL,
  "teacherId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "classes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "class_students" (
  "classId" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "class_students_pkey" PRIMARY KEY ("classId", "studentId")
);

CREATE TABLE "documents" (
  "id" UUID NOT NULL,
  "classId" UUID NOT NULL,
  "filename" TEXT NOT NULL,
  "storagePath" TEXT NOT NULL,
  "pageCount" INTEGER NOT NULL,
  "status" "DocumentStatus" NOT NULL DEFAULT 'PROCESSING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document_chunks" (
  "id" UUID NOT NULL,
  "documentId" UUID NOT NULL,
  "content" TEXT NOT NULL,
  "pageNumber" INTEGER NOT NULL,
  "embedding" vector(1536) NOT NULL,
  CONSTRAINT "document_chunks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "lessons" (
  "id" UUID NOT NULL,
  "classId" UUID NOT NULL,
  "documentId" UUID NOT NULL,
  "startPage" INTEGER NOT NULL,
  "endPage" INTEGER NOT NULL,
  "date" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lessons_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "activities" (
  "id" UUID NOT NULL,
  "lessonId" UUID NOT NULL,
  "type" "ActivityType" NOT NULL,
  "status" "ActivityStatus" NOT NULL DEFAULT 'DRAFT',
  "content" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "publishedAt" TIMESTAMP(3),
  CONSTRAINT "activities_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "student_progress" (
  "id" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "activityId" UUID NOT NULL,
  "score" INTEGER NOT NULL,
  "activityDate" DATE NOT NULL,
  "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_progress_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "student_streaks" (
  "studentId" UUID NOT NULL,
  "currentStreak" INTEGER NOT NULL DEFAULT 0,
  "longestStreak" INTEGER NOT NULL DEFAULT 0,
  "lastActivityDate" DATE,
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  CONSTRAINT "student_streaks_pkey" PRIMARY KEY ("studentId")
);

CREATE TABLE "lesson_completions" (
  "id" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "lessonId" UUID NOT NULL,
  "bonusPoints" INTEGER NOT NULL DEFAULT 0,
  "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lesson_completions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "classes_joinCode_key" ON "classes"("joinCode");
CREATE INDEX "classes_teacherId_idx" ON "classes"("teacherId");
CREATE INDEX "class_students_studentId_idx" ON "class_students"("studentId");
CREATE INDEX "documents_classId_idx" ON "documents"("classId");
CREATE INDEX "document_chunks_documentId_pageNumber_idx" ON "document_chunks"("documentId", "pageNumber");
CREATE INDEX "document_chunks_embedding_idx" ON "document_chunks" USING hnsw ("embedding" vector_cosine_ops);
CREATE INDEX "lessons_classId_date_idx" ON "lessons"("classId", "date");
CREATE UNIQUE INDEX "activities_lessonId_type_key" ON "activities"("lessonId", "type");
CREATE UNIQUE INDEX "student_progress_studentId_activityId_key" ON "student_progress"("studentId", "activityId");
CREATE INDEX "student_progress_studentId_completedAt_idx" ON "student_progress"("studentId", "completedAt");
CREATE UNIQUE INDEX "lesson_completions_studentId_lessonId_key" ON "lesson_completions"("studentId", "lessonId");

ALTER TABLE "classes" ADD CONSTRAINT "classes_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "class_students" ADD CONSTRAINT "class_students_classId_fkey" FOREIGN KEY ("classId") REFERENCES "classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "class_students" ADD CONSTRAINT "class_students_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_classId_fkey" FOREIGN KEY ("classId") REFERENCES "classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_classId_fkey" FOREIGN KEY ("classId") REFERENCES "classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "activities" ADD CONSTRAINT "activities_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_progress" ADD CONSTRAINT "student_progress_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_progress" ADD CONSTRAINT "student_progress_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_streaks" ADD CONSTRAINT "student_streaks_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_completions" ADD CONSTRAINT "lesson_completions_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_completions" ADD CONSTRAINT "lesson_completions_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
