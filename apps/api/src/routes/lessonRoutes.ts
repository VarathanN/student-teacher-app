import { Router } from "express";
import { z } from "zod";
import { generateActivities, embedTexts } from "../ai.js";
import { requireAuth, requireRole } from "../auth.js";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";

const router = Router();
const lessonSchema = z.object({
  documentId: z.string().uuid(),
  startPage: z.number().int().positive(),
  endPage: z.number().int().positive(),
  date: z.string().refine((value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, "Enter a valid calendar date.").optional(),
}).refine((value) => value.endPage >= value.startPage, {
  path: ["endPage"],
  message: "End page must be greater than or equal to start page.",
});

router.post("/classes/:classId/lessons", requireAuth, requireRole("TEACHER"), async (req, res) => {
  const input = lessonSchema.parse(req.body);
  const learningClass = await prisma.class.findFirst({
    where: { id: String(req.params.classId), teacherId: req.user!.id },
    select: { id: true },
  });
  if (!learningClass) throw new HttpError(404, "Class not found.");

  const document = await prisma.document.findFirst({
    where: { id: input.documentId, classId: learningClass.id, status: "READY" },
  });
  if (!document) throw new HttpError(404, "A processed document for this class was not found.");
  if (input.endPage > document.pageCount) {
    throw new HttpError(400, `The document has ${document.pageCount} pages.`);
  }
  const lesson = await prisma.lesson.create({
    data: {
      classId: learningClass.id,
      documentId: document.id,
      startPage: input.startPage,
      endPage: input.endPage,
      ...(input.date ? { date: new Date(`${input.date}T00:00:00.000Z`) } : {}),
    },
  });
  res.status(201).json(lesson);
});

router.post("/lessons/:lessonId/generate", requireAuth, requireRole("TEACHER"), async (req, res) => {
  const lesson = await prisma.lesson.findFirst({
    where: { id: String(req.params.lessonId), class: { teacherId: req.user!.id } },
    include: { class: true },
  });
  if (!lesson) throw new HttpError(404, "Lesson not found.");
  const publishedActivity = await prisma.activity.findFirst({
    where: { lessonId: lesson.id, status: "PUBLISHED" },
    select: { id: true },
  });
  if (publishedActivity) throw new HttpError(409, "Published activities cannot be regenerated.");

  const [queryVector] = await embedTexts([
    `Important learning concepts in ${lesson.class.subject}, pages ${lesson.startPage}-${lesson.endPage}.`,
  ]);
  const vector = JSON.stringify(queryVector);
  const source = await prisma.$queryRaw<Array<{ content: string; pageNumber: number }>>`
    SELECT c.content, c."pageNumber"
    FROM document_chunks c
    INNER JOIN documents d ON d.id = c."documentId"
    WHERE d.id = ${lesson.documentId}::uuid
      AND d."classId" = ${lesson.classId}::uuid
      AND c."pageNumber" BETWEEN ${lesson.startPage} AND ${lesson.endPage}
    ORDER BY c.embedding <=> ${vector}::vector
    LIMIT 16
  `;
  if (source.length === 0) {
    throw new HttpError(422, "No text chunks exist for the selected page range.");
  }

  const generated = await generateActivities(lesson.class.subject, source);
  const activityData = [
    { type: "QUIZ" as const, content: { quiz: generated.quiz } },
    { type: "FLASHCARDS" as const, content: { flashcards: generated.flashcards } },
    { type: "FACTS" as const, content: { facts: generated.facts } },
  ];
  const activities = await prisma.$transaction(
    activityData.map(({ type, content }) =>
      prisma.activity.upsert({
        where: { lessonId_type: { lessonId: lesson.id, type } },
        create: { lessonId: lesson.id, type, content },
        update: { status: "DRAFT", content, publishedAt: null },
      }),
    ),
  );
  res.json({ lessonId: lesson.id, activities });
});

router.get("/lessons/:lessonId/activities", requireAuth, requireRole("TEACHER"), async (req, res) => {
  const lesson = await prisma.lesson.findFirst({
    where: { id: String(req.params.lessonId), class: { teacherId: req.user!.id } },
    select: { id: true },
  });
  if (!lesson) throw new HttpError(404, "Lesson not found.");
  const activities = await prisma.activity.findMany({
    where: { lessonId: lesson.id },
    orderBy: { type: "asc" },
  });
  res.json(activities);
});

router.post("/activities/:activityId/publish", requireAuth, requireRole("TEACHER"), async (req, res) => {
  const activity = await prisma.activity.findFirst({
    where: { id: String(req.params.activityId), lesson: { class: { teacherId: req.user!.id } } },
    select: { id: true, lessonId: true },
  });
  if (!activity) throw new HttpError(404, "Activity not found.");
  const published = await prisma.activity.update({
    where: { id: activity.id },
    data: { status: "PUBLISHED", publishedAt: new Date() },
  });
  res.json(published);
});

export default router;
