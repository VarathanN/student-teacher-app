import { z } from "zod";

const sourcePages = z.array(z.number().int().positive()).min(1);
const evidence = z.string().trim().min(12).max(240);
const modelSourcePages = z.union([
  sourcePages,
  z.string().regex(/^\s*\d+(?:\s*,\s*\d+)*\s*$/).transform((value) =>
    value.split(",").map((page) => Number(page.trim())),
  ),
]);
const sourceKeywordsToIgnore = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "being", "but", "by", "can", "could",
  "did", "do", "does", "during", "for", "from", "had", "has", "have", "how", "in", "into",
  "is", "it", "its", "may", "might", "of", "on", "or", "should", "so", "than", "that", "the",
  "their", "them", "then", "there", "these", "they", "this", "those", "through", "to", "under",
  "was", "were", "what", "when", "where", "which", "who", "why", "will", "with", "would",
]);

const quizItemSchema = z.object({
  question: z.string().min(1),
  options: z.array(z.string().min(1)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().min(1),
  sourcePages,
  evidence,
});
const flashcardSchema = z.object({
  front: z.string().min(1),
  back: z.string().min(1),
  sourcePages,
  evidence,
});
const factSchema = z.object({
  fact: z.string().min(1),
  sourcePages,
  evidence,
});

export const generatedActivitiesSchema = z.object({
  quiz: z.array(quizItemSchema).length(5),
  flashcards: z.array(flashcardSchema).length(5),
  facts: z.array(factSchema).length(2),
});

const modelActivitiesSchema = z.object({
  quiz: z.array(quizItemSchema.extend({
    sourcePages: modelSourcePages,
    evidence: z.string().optional(),
  })).length(5),
  flashcards: z.array(flashcardSchema.extend({
    sourcePages: modelSourcePages,
    evidence: z.string().optional(),
  })).length(5),
  facts: z.array(factSchema.extend({
    sourcePages: modelSourcePages,
    evidence: z.string().optional(),
  })).length(2),
});

export const quizActivitySchema = z.object({ quiz: generatedActivitiesSchema.shape.quiz });
export const flashcardsActivitySchema = z.object({ flashcards: generatedActivitiesSchema.shape.flashcards });
export const factsActivitySchema = z.object({ facts: generatedActivitiesSchema.shape.facts });
export type GeneratedActivities = z.infer<typeof generatedActivitiesSchema>;
export type ModelActivities = z.infer<typeof modelActivitiesSchema>;

export function parseModelActivities(value: unknown): ModelActivities {
  return modelActivitiesSchema.parse(value);
}

export function attachSourceEvidence(
  activities: ModelActivities,
  pages: Array<{ pageNumber: number; content: string }>,
): GeneratedActivities | null {
  const allowedPages = new Set(pages.map(({ pageNumber }) => pageNumber));
  const items = [...activities.quiz, ...activities.flashcards, ...activities.facts];
  if (items.some((item) => item.sourcePages.some((page) => !allowedPages.has(page)))) return null;

  const quiz = activities.quiz.map((item) => ({
    ...item,
    evidence:
      findQuotedEvidence(item.evidence, item.sourcePages, pages) ??
      findSourceEvidence(
        [item.question, item.options[item.correctIndex], item.explanation].join(" "),
        item.sourcePages,
        pages,
      ),
  }));
  const flashcards = activities.flashcards.map((item) => ({
    ...item,
    evidence:
      findQuotedEvidence(item.evidence, item.sourcePages, pages) ??
      findSourceEvidence(`${item.front} ${item.back}`, item.sourcePages, pages),
  }));
  const facts = activities.facts.map((item) => ({
    ...item,
    evidence:
      findQuotedEvidence(item.evidence, item.sourcePages, pages) ??
      findSourceEvidence(item.fact, item.sourcePages, pages),
  }));
  if ([...quiz, ...flashcards, ...facts].some((item) => !item.evidence)) return null;

  return generatedActivitiesSchema.parse({ quiz, flashcards, facts });
}

export function hasVerifiableEvidence(
  activities: GeneratedActivities,
  pages: Array<{ pageNumber: number; content: string }>,
): boolean {
  const items = [...activities.quiz, ...activities.flashcards, ...activities.facts];
  return items.every((item) =>
    item.sourcePages.some((pageNumber) => {
      const sourceText = pages
        .filter((page) => page.pageNumber === pageNumber)
        .map((page) => normalize(page.content))
        .join(" ");
      return sourceText.includes(normalize(item.evidence));
    }),
  );
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

function findQuotedEvidence(
  evidence: string | undefined,
  sourcePages: number[],
  pages: Array<{ pageNumber: number; content: string }>,
): string | null {
  const quote = evidence?.trim();
  if (!quote || quote.length < 12 || quote.length > 240) return null;

  const allowedPages = new Set(sourcePages);
  const sourceText = pages
    .filter((page) => allowedPages.has(page.pageNumber))
    .map((page) => normalize(page.content))
    .join(" ");
  return sourceText.includes(normalize(quote)) ? quote : null;
}

function findSourceEvidence(
  activityText: string,
  sourcePages: number[],
  pages: Array<{ pageNumber: number; content: string }>,
): string | null {
  const allowedPages = new Set(sourcePages);
  const sourceText = pages
    .filter((page) => allowedPages.has(page.pageNumber))
    .map((page) => page.content)
    .join(" ");
  const directQuote = [...sourceText.matchAll(/[^.!?]+[.!?]?/g)]
    .map((match) => match[0].trim())
    .find((sentence) => normalize(activityText).includes(normalize(sentence)) && sentence.length >= 12 && sentence.length <= 240);
  if (directQuote) return directQuote;

  const keywords = getKeywords(activityText);
  if (keywords.size < 2) return null;

  const candidates = pages
    .filter((page) => allowedPages.has(page.pageNumber))
    .flatMap((page) =>
      page.content
        .match(/[^.!?]+[.!?]?/g)
        ?.map((sentence) => sentence.trim())
        .filter((sentence) => sentence.length >= 12 && sentence.length <= 240)
        .map((sentence) => ({ sentence, keywords: getKeywords(sentence) })) ?? [],
    )
    .map(({ sentence, keywords: sourceKeywords }) => {
      const overlap = [...keywords].filter((word) => sourceKeywords.has(word)).length;
      return {
        sentence,
        overlap,
        coverage: overlap / keywords.size,
        score: overlap / keywords.size + overlap / Math.max(sourceKeywords.size, 1) * 0.25,
      };
    })
    .filter(({ overlap, coverage }) => overlap >= 2 && coverage >= 0.25)
    .sort((left, right) => right.score - left.score);

  return candidates[0]?.sentence ?? null;
}

function getKeywords(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
      .filter((word) => word.length > 2 && !sourceKeywordsToIgnore.has(word)),
  );
}
