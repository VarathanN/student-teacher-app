import OpenAI from "openai";
import { ZodError } from "zod";
import { openAiKey } from "./config.js";
import {
  generatedActivitiesSchema,
  hasVerifiableEvidence,
  type GeneratedActivities,
} from "./activities.js";
import { HttpError } from "./errors.js";

function client(): OpenAI {
  return new OpenAI({ apiKey: openAiKey() });
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const response = await client().embeddings.create({
    model: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
    input: texts,
    dimensions: 1536,
  });
  return response.data.map(({ embedding }) => embedding);
}

export async function generateActivities(
  subject: string,
  pages: Array<{ pageNumber: number; content: string }>,
): Promise<GeneratedActivities> {
  const source = pages.map(({ pageNumber, content }) => `[Page ${pageNumber}]\n${content}`).join("\n\n");
  const response = await client().chat.completions.create({
    model: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "Create learning activities using only the supplied source. Do not rely on outside knowledge. " +
          "Every question, answer, flashcard, and fact must be directly supported by the source. " +
          "For every item, include evidence as an exact quote copied from one cited source page. " +
          "Cite the source page number(s) for every item. Return JSON with keys quiz, flashcards, and facts. " +
          "quiz must contain exactly 5 objects with question, options (4 strings), correctIndex (0-3), " +
          "explanation, sourcePages, evidence. flashcards must contain exactly 5 objects with front, back, " +
          "sourcePages, evidence. facts must contain exactly 2 objects with fact, sourcePages, evidence.",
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

  let activities: GeneratedActivities;
  try {
    activities = generatedActivitiesSchema.parse(parsed);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new HttpError(502, "The AI response did not match the activity format; please generate again.");
    }
    throw error;
  }
  const allowedPages = new Set(pages.map(({ pageNumber }) => pageNumber));
  const citedPages = [
    ...activities.quiz.flatMap((item) => item.sourcePages),
    ...activities.flashcards.flatMap((item) => item.sourcePages),
    ...activities.facts.flatMap((item) => item.sourcePages),
  ];
  if (citedPages.some((page) => !allowedPages.has(page))) {
    throw new HttpError(502, "The AI response cited pages outside the selected lesson source.");
  }
  if (!hasVerifiableEvidence(activities, pages)) {
    throw new HttpError(502, "The AI response included evidence that was not quoted from the lesson source.");
  }
  return activities;
}
