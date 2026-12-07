import express from "express";
import { resolve } from "node:path";
import cors from "cors";
import { errorHandler } from "./errors.js";
import authRoutes from "./routes/authRoutes.js";
import classRoutes from "./routes/classRoutes.js";
import documentRoutes from "./routes/documentRoutes.js";
import lessonRoutes from "./routes/lessonRoutes.js";
import studentRoutes from "./routes/studentRoutes.js";

const app = express();
const origins = process.env.CORS_ORIGIN?.split(",").map((origin) => origin.trim()) ?? ["*"];

app.use(cors({ origin: origins.includes("*") ? true : origins }));
app.use(express.json({ limit: "1mb" }));
app.get("/health", (_req, res) => res.json({ status: "ok" }));
app.use("/auth", authRoutes);
app.use("/classes", classRoutes);
app.use("/classes", documentRoutes);
app.use("/", lessonRoutes);
app.use("/student", studentRoutes);
app.use(express.static(resolve(process.cwd(), "public")));
app.use(errorHandler);

export default app;
