import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../db.js";
import { createToken } from "../auth.js";
import { HttpError } from "../errors.js";

const router = Router();
const credentialsSchema = z.object({
  email: z.string().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(8).max(128),
});

router.post("/register", async (req, res) => {
  const input = z.object({
    name: z.string().trim().min(1).max(80),
    role: z.enum(["TEACHER", "STUDENT"]),
  }).merge(credentialsSchema).parse(req.body);

  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw new HttpError(409, "An account with that email already exists.");

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash: await bcrypt.hash(input.password, 12),
      role: input.role,
    },
    select: { id: true, name: true, email: true, role: true },
  });
  res.status(201).json({ token: createToken({ id: user.id, role: user.role }), user });
});

router.post("/login", async (req, res) => {
  const input = credentialsSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new HttpError(401, "Email or password is incorrect.");
  }

  res.json({
    token: createToken({ id: user.id, role: user.role }),
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
});

export default router;
