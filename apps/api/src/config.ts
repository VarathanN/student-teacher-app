import dotenv from "dotenv";
import { resolve } from "node:path";
import { HttpError } from "./errors.js";

dotenv.config({ path: resolve(process.cwd(), "../../.env") });
dotenv.config();

export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be set to a value of at least 32 characters.");
  }
  return secret;
}

export function openAiKey(): string {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    throw new HttpError(503, "Configure OPENAI_API_KEY to enable document embeddings and activity generation.");
  }
  return key;
}
