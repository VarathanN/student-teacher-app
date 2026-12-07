import OpenAI from "openai";
import { ZodError } from "zod";
import { openAiKey } from "./config.js";
import {
  attachSourceEvidence,
  hasVerifiableEvidence,
  parseModelActivities,
  type GeneratedActivities,
} from "./activities.js";
import { HttpError } from "./errors.js";

const EMBEDDING_DIMENSIONS = 768;

function client(): OpenAI {
  return new OpenAI({ apiKey: openAiKey() });
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const response = await client().embeddings.create({
    model: process.env.OPENAI_EMBEDDING_MODEL || "nomic-embed-text",
    input: texts,
  });
  const embeddings = response.data.map(({ embedding }) => embedding);
  if (embeddings.some((embedding) => embedding.length !== EMBEDDING_DIMENSIONS)) {
    throw new HttpError(
      502,
      `The embedding model must return ${EMBEDDING_DIMENSIONS}-dimension vectors. ` +
        "Check OPENAI_EMBEDDING_MODEL and the database vector dimension.",
    );
  }
  return embeddings;
}

export async function generateActivities(
  subject: string,
  pages: Array<{ pageNumber: number; content: string }>,
): Promise<GeneratedActivities> {
  const source = pages.map(({ pageNumber, content }) => `[Page ${pageNumber}]\n${content}`).join("\n\n");
  const response = await client().chat.completions.create({
    model: process.env.OPENAI_CHAT_MODEL || "qwen2.5:3b",
    temperature: 0.1,
    max_tokens: 3000,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "Generate student activities using only the supplied lesson text. Return one JSON object with exactly " +
          "these keys: quiz, flashcards, facts. Include exactly 5 quiz items, 5 flashcards, and 2 facts. " +
          "For every item, sourcePages MUST be a JSON array of integer page numbers, like [10], never a string. " +
          "Evidence MUST be a short, exact, uninterrupted quote copied from the cited page, with no paraphrase, " +
          "explanation, or page label added. Every activity must be directly supported by that quote. " +
          "Use this exact shape:\n" +
          '{"quiz":[{"question":"...","options":["...","...","...","..."],"correctIndex":0,' +
          '"explanation":"...","sourcePages":[10],"evidence":"exact source quote"}],' +
          '"flashcards":[{"front":"...","back":"...","sourcePages":[10],"evidence":"exact source quote"}],' +
          '"facts":[{"fact":"...","sourcePages":[10],"evidence":"exact source quote"}]}\n' +
          "Repeat quiz and flashcard items to the required count. correctIndex is zero-based (0-3). " +
          "Do not add markdown or any text outside the JSON object.",
      },
      {
        role: "user",
        content: `Subject: ${subject}\nRetrieved lesson source:\n${source}`,
      },
    ],
  });

  const content = response.choices[0]?.message.content;
  if (!content) throw new HttpError(502, "The AI provider returned an empty activity response.");

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new HttpError(502, "The AI provider returned invalid JSON; please generate the activities again.");
  }

  let modelActivities;
  try {
    modelActivities = parseModelActivities(parsed);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new HttpError(502, "The AI response did not match the activity format; please generate again.");
    }
    throw error;
  }
  const activities = attachSourceEvidence(modelActivities, pages);
  if (!activities) {
    throw new HttpError(502, "The AI response could not be grounded in the selected lesson pages.");
  }
  if (!hasVerifiableEvidence(activities, pages)) {
    throw new HttpError(502, "The AI response included evidence that was not quoted from the lesson source.");
  }
  return activities;
}
