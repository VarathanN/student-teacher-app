import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Router } from "express";
import multer from "multer";
import { requireAuth, requireRole } from "../auth.js";
import { embedTexts } from "../ai.js";
import { splitPages } from "../chunking.js";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (file.mimetype !== "application/pdf") {
      callback(new HttpError(400, "Only PDF documents are supported."));
      return;
    }
    callback(null, true);
  },
});
const uploadsDirectory = resolve(process.cwd(), "uploads");

router.use(requireAuth, requireRole("TEACHER"));

router.post("/:classId/documents", upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, "Choose a PDF file to upload.");
  if (file.buffer.subarray(0, 5).toString() !== "%PDF-") {
    throw new HttpError(400, "The selected file is not a valid PDF.");
  }

  const learningClass = await prisma.class.findFirst({
    where: { id: String(req.params.classId), teacherId: req.user!.id },
  });
  if (!learningClass) throw new HttpError(404, "Class not found.");

  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(file.buffer), useSystemFonts: true }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const text = await page.getTextContent();
    pages.push(text.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }

  const chunks = splitPages(pages);
  if (chunks.length === 0) throw new HttpError(422, "No readable text was found in the PDF.");

  const id = randomUUID();
  await mkdir(uploadsDirectory, { recursive: true });
  const storagePath = resolve(uploadsDirectory, `${id}.pdf`);
  await writeFile(storagePath, file.buffer);
  const document = await prisma.document.create({
    data: {
      id,
      classId: learningClass.id,
      filename: file.originalname.slice(0, 255),
      storagePath,
      pageCount: pdf.numPages,
      status: "PROCESSING",
    },
  });

  try {
    const vectors: number[][] = [];
    for (let offset = 0; offset < chunks.length; offset += 100) {
      vectors.push(...(await embedTexts(chunks.slice(offset, offset + 100).map((chunk) => chunk.content))));
    }

    await prisma.$transaction(async (transaction) => {
      for (let index = 0; index < chunks.length; index += 1) {
        const embedding = JSON.stringify(vectors[index]);
        await transaction.$executeRaw`
          INSERT INTO document_chunks (id, "documentId", content, "pageNumber", embedding)
          VALUES (${randomUUID()}::uuid, ${document.id}::uuid, ${chunks[index].content}, ${chunks[index].pageNumber}, ${embedding}::vector)
        `;
      }
      await transaction.document.update({
        where: { id: document.id },
        data: { status: "READY" },
      });
    });
    res.status(201).json({ ...document, status: "READY", chunkCount: chunks.length });
  } catch (error) {
    await prisma.document.update({ where: { id: document.id }, data: { status: "FAILED" } });
    throw error;
  }
});

router.get("/:classId/documents", async (req, res) => {
  const learningClass = await prisma.class.findFirst({
    where: { id: String(req.params.classId), teacherId: req.user!.id },
    select: { id: true },
  });
  if (!learningClass) throw new HttpError(404, "Class not found.");
  const documents = await prisma.document.findMany({
    where: { classId: learningClass.id },
    select: { id: true, filename: true, pageCount: true, status: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  res.json(documents);
});

export default router;
