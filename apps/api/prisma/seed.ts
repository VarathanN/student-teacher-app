import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const password = process.env.DEMO_PASSWORD;

if (!password || password.length < 8) {
  throw new Error("Set DEMO_PASSWORD to at least 8 characters before seeding demo accounts.");
}

const passwordHash = await bcrypt.hash(password, 12);
const teacher = await prisma.user.upsert({
  where: { email: "teacher@example.test" },
  create: {
    name: "Demo Teacher",
    email: "teacher@example.test",
    passwordHash,
    role: "TEACHER",
  },
  update: { passwordHash, role: "TEACHER" },
});
const student = await prisma.user.upsert({
  where: { email: "student@example.test" },
  create: {
    name: "Demo Student",
    email: "student@example.test",
    passwordHash,
    role: "STUDENT",
  },
  update: { passwordHash, role: "STUDENT" },
});
const learningClass = await prisma.class.upsert({
  where: { joinCode: "LEARN123" },
  create: {
    name: "Science 101",
    subject: "Science",
    joinCode: "LEARN123",
    teacherId: teacher.id,
  },
  update: { name: "Science 101", subject: "Science", teacherId: teacher.id },
});
await prisma.classStudent.upsert({
  where: { classId_studentId: { classId: learningClass.id, studentId: student.id } },
  create: { classId: learningClass.id, studentId: student.id },
  update: {},
});

console.log("Demo accounts seeded:");
console.log("  Teacher: teacher@example.test");
console.log("  Student: student@example.test");
console.log("  Class join code: LEARN123");
await prisma.$disconnect();
