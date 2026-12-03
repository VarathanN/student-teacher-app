import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  factsActivitySchema,
  flashcardsActivitySchema,
  quizActivitySchema,
} from "../activities.js";
import { requireAuth, requireRole } from "../auth.js";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";
import { isStreakActive, localDateInTimezone, nextStreak } from "../streak.js";

const router = Router();
const validTimezone = z.string().refine((value) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, "Enter a valid IANA timezone.");

router.use(requireAuth, requireRole("STUDENT"));

router.get("/activities", async (req, res) => {
  const activities = await prisma.activity.findMany({
    where: {
      status: "PUBLISHED",
      lesson: { class: { students: { some: { studentId: req.user!.id } } } },
    },
    include: {
      lesson: {
        include: {
          class: { select: { name: true, subject: true } },
          document: { select: { filename: true } },
        },
      },
      progress: {
        where: { studentId: req.user!.id },
        select: { score: true, activityDate: true, completedAt: true },
      },
    },
    orderBy: [{ lesson: { date: "desc" } }, { type: "asc" }],
  });

  res.json(activities.map((activity) => {
    const content =
      activity.type === "QUIZ"
        ? {
            quiz: quizActivitySchema.parse(activity.content).quiz.map(
              ({ question, options, sourcePages }) => ({ question, options, sourcePages }),
            ),
          }
        : activity.type === "FLASHCARDS"
          ? flashcardsActivitySchema.parse(activity.content)
          : factsActivitySchema.parse(activity.content);
    return {
      id: activity.id,
      type: activity.type,
      content,
      lesson: {
        id: activity.lesson.id,
        date: activity.lesson.date,
        startPage: activity.lesson.startPage,
        endPage: activity.lesson.endPage,
        class: activity.lesson.class,
        document: activity.lesson.document,
      },
      completed: activity.progress.length > 0,
      score: activity.progress[0]?.score ?? null,
    };
  }));
});

router.post("/activities/:activityId/submit", async (req, res) => {
  const input = z.object({
    timezone: validTimezone.default("UTC"),
    answers: z.array(z.number().int().min(0).max(3)).length(5).optional(),
    completed: z.boolean().optional(),
  }).parse(req.body);

  const activity = await prisma.activity.findFirst({
    where: {
      id: req.params.activityId,
      status: "PUBLISHED",
      lesson: { class: { students: { some: { studentId: req.user!.id } } } },
    },
    include: { lesson: true },
  });
  if (!activity) throw new HttpError(404, "Published activity not found.");

  let score = 0;
  let result: { correctCount?: number; correctAnswers?: number[] } = {};
  if (activity.type === "QUIZ") {
    if (!input.answers) throw new HttpError(400, "Submit one answer for each quiz question.");
    const correctAnswers = quizActivitySchema.parse(activity.content).quiz.map(
      (question) => question.correctIndex,
    );
    const correctCount = input.answers.reduce(
      (count, answer, index) => count + Number(answer === correctAnswers[index]),
      0,
    );
    score = 10;
    result = { correctCount, correctAnswers };
  } else {
    if (activity.type === "FLASHCARDS") flashcardsActivitySchema.parse(activity.content);
    else factsActivitySchema.parse(activity.content);
    if (input.completed !== true) throw new HttpError(400, "Mark this activity as completed to submit it.");
    score = activity.type === "FLASHCARDS" ? 5 : 0;
  }

  const today = localDateInTimezone(new Date(), input.timezone);
  let bonusPoints = 0;
  let submitted = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await prisma.$transaction(async (transaction) => {
        await transaction.studentProgress.create({
          data: {
            studentId: req.user!.id,
            activityId: activity.id,
            score,
            activityDate: new Date(`${today}T00:00:00.000Z`),
          },
        });

        const existingStreak = await transaction.studentStreak.findUnique({
          where: { studentId: req.user!.id },
        });
        const lastDate = existingStreak?.lastActivityDate?.toISOString().slice(0, 10) ?? null;
        const currentStreak = nextStreak(existingStreak?.currentStreak ?? 0, lastDate, today);
        await transaction.studentStreak.upsert({
          where: { studentId: req.user!.id },
          create: {
            studentId: req.user!.id,
            currentStreak,
            longestStreak: currentStreak,
            lastActivityDate: new Date(`${today}T00:00:00.000Z`),
            timezone: input.timezone,
          },
          update: {
            currentStreak,
            longestStreak: Math.max(existingStreak?.longestStreak ?? 0, currentStreak),
            lastActivityDate: new Date(`${today}T00:00:00.000Z`),
            timezone: input.timezone,
          },
        });

        const [lessonActivityCount, completedCount] = await Promise.all([
          transaction.activity.count({ where: { lessonId: activity.lessonId } }),
          transaction.studentProgress.count({
            where: {
              studentId: req.user!.id,
              activity: { lessonId: activity.lessonId },
            },
          }),
        ]);
        if (lessonActivityCount > 0 && completedCount === lessonActivityCount) {
          const priorCompletion = await transaction.lessonCompletion.findUnique({
            where: { studentId_lessonId: { studentId: req.user!.id, lessonId: activity.lessonId } },
          });
          if (!priorCompletion) {
            await transaction.lessonCompletion.create({
              data: { studentId: req.user!.id, lessonId: activity.lessonId, bonusPoints: 5 },
            });
            bonusPoints = 5;
          }
        }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      submitted = true;
      break;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034" && attempt < 2) {
        continue;
      }
      throw error;
    }
  }
  if (!submitted) throw new HttpError(503, "Could not safely record the submission. Please try again.");

  res.status(201).json({ score, bonusPoints, pointsAwarded: score + bonusPoints, ...result });
});

router.get("/progress", async (req, res) => {
  const [progress, bonus, streak, history] = await Promise.all([
    prisma.studentProgress.aggregate({
      where: { studentId: req.user!.id },
      _sum: { score: true },
      _count: { _all: true },
    }),
    prisma.lessonCompletion.aggregate({
      where: { studentId: req.user!.id },
      _sum: { bonusPoints: true },
    }),
    prisma.studentStreak.findUnique({ where: { studentId: req.user!.id } }),
    prisma.studentProgress.findMany({
      where: { studentId: req.user!.id },
      include: { activity: { include: { lesson: { include: { class: { select: { name: true } } } } } } },
      orderBy: { completedAt: "desc" },
    }),
  ]);
  res.json({
    totalPoints: (progress._sum.score ?? 0) + (bonus._sum.bonusPoints ?? 0),
    completedActivities: progress._count._all,
    currentStreak: streak && isStreakActive(
      streak.currentStreak,
      streak.lastActivityDate?.toISOString().slice(0, 10) ?? null,
      localDateInTimezone(new Date(), streak.timezone),
    ) ? streak.currentStreak : 0,
    longestStreak: streak?.longestStreak ?? 0,
    history: history.map((entry) => ({
      activityId: entry.activityId,
      type: entry.activity.type,
      className: entry.activity.lesson.class.name,
      score: entry.score,
      date: entry.activityDate.toISOString().slice(0, 10),
    })),
  });
});

router.get("/streak", async (req, res) => {
  const [streak, dates] = await Promise.all([
    prisma.studentStreak.findUnique({ where: { studentId: req.user!.id } }),
    prisma.studentProgress.findMany({
      where: { studentId: req.user!.id },
      distinct: ["activityDate"],
      select: { activityDate: true },
      orderBy: { activityDate: "desc" },
    }),
  ]);
  const today = streak ? localDateInTimezone(new Date(), streak.timezone) : "";
  const lastDate = streak?.lastActivityDate?.toISOString().slice(0, 10) ?? null;
  res.json({
    currentStreak: streak && isStreakActive(streak.currentStreak, lastDate, today)
      ? streak.currentStreak
      : 0,
    longestStreak: streak?.longestStreak ?? 0,
    lastActivityDate: streak?.lastActivityDate?.toISOString().slice(0, 10) ?? null,
    activityDates: dates.map(({ activityDate }) => activityDate.toISOString().slice(0, 10)),
  });
});

export default router;
