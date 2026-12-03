import { randomBytes } from "node:crypto";
import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAuth, requireRole } from "../auth.js";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";

const router = Router();
const createClassSchema = z.object({
  name: z.string().trim().min(1).max(100),
  subject: z.string().trim().min(1).max(100),
});

router.use(requireAuth);

router.post("/", requireRole("TEACHER"), async (req, res) => {
  const input = createClassSchema.parse(req.body);
  let created = null;
  for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
    const joinCode = randomBytes(4).toString("hex").toUpperCase();
    try {
      created = await prisma.class.create({
        data: { ...input, joinCode, teacherId: req.user!.id },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
        throw error;
      }
    }
  }
  if (!created) throw new HttpError(503, "Could not create a unique class code. Please try again.");
  res.status(201).json(created);
});

router.get("/", async (req, res) => {
  const classes =
    req.user!.role === "TEACHER"
      ? await prisma.class.findMany({
          where: { teacherId: req.user!.id },
          include: {
            documents: {
              select: { id: true, filename: true, pageCount: true, status: true, createdAt: true },
              orderBy: { createdAt: "desc" },
            },
            lessons: { orderBy: { date: "desc" }, take: 5 },
          },
          orderBy: { createdAt: "desc" },
        })
      : await prisma.class.findMany({
          where: { students: { some: { studentId: req.user!.id } } },
          include: { teacher: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
        });
  res.json(classes);
});

router.post("/join", requireRole("STUDENT"), async (req, res) => {
  const { joinCode } = z.object({ joinCode: z.string().trim().length(8) })
    .parse(req.body);
  const learningClass = await prisma.class.findUnique({
    where: { joinCode: joinCode.toUpperCase() },
  });
  if (!learningClass) throw new HttpError(404, "No class was found for that code.");

  await prisma.classStudent.upsert({
    where: { classId_studentId: { classId: learningClass.id, studentId: req.user!.id } },
    create: { classId: learningClass.id, studentId: req.user!.id },
    update: {},
  });
  res.status(200).json({ class: learningClass, joined: true });
});

export default router;
