import { z } from "zod";

const sourcePages = z.array(z.number().int().positive()).min(1);
const evidence = z.string().trim().min(12);

export const generatedActivitiesSchema = z.object({
  quiz: z.array(
    z.object({
      question: z.string().min(1),
      options: z.array(z.string().min(1)).length(4),
      correctIndex: z.number().int().min(0).max(3),
      explanation: z.string().min(1),
      sourcePages,
      evidence,
    }),
  ).length(5),
  flashcards: z.array(
    z.object({
      front: z.string().min(1),
      back: z.string().min(1),
      sourcePages,
      evidence,
    }),
  ).length(5),
  facts: z.array(
    z.object({
      fact: z.string().min(1),
      sourcePages,
      evidence,
    }),
  ).length(2),
});

export const quizActivitySchema = z.object({ quiz: generatedActivitiesSchema.shape.quiz });
export const flashcardsActivitySchema = z.object({ flashcards: generatedActivitiesSchema.shape.flashcards });
export const factsActivitySchema = z.object({ facts: generatedActivitiesSchema.shape.facts });
export type GeneratedActivities = z.infer<typeof generatedActivitiesSchema>;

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
