import { describe, expect, it } from "vitest";
import {
  attachSourceEvidence,
  hasVerifiableEvidence,
  parseModelActivities,
  type GeneratedActivities,
} from "./activities.js";
import { splitPageText, splitPages } from "./chunking.js";
import { isStreakActive, localDateInTimezone, nextStreak } from "./streak.js";

describe("page-aware chunking", () => {
  it("keeps each chunk attached to its original page", () => {
    expect(splitPages(["first page", "", "third page"])).toEqual([
      { pageNumber: 1, content: "first page" },
      { pageNumber: 3, content: "third page" },
    ]);
  });

  it("overlaps long chunks without losing text", () => {
    const text = `${"alpha ".repeat(260)}omega`;
    const chunks = splitPageText(text, 4);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.pageNumber === 4)).toBe(true);
    expect(chunks.map((chunk) => chunk.content).join(" ")).toContain("omega");
    expect(chunks[1].content.slice(0, 40)).toContain(chunks[0].content.slice(-20).trim().split(" ")[0]);
  });
});

describe("streak calculation", () => {
  it("uses the student's local calendar date", () => {
    expect(localDateInTimezone(new Date("2026-01-01T01:00:00.000Z"), "America/Los_Angeles"))
      .toBe("2025-12-31");
  });

  it("does not extend a streak twice on one local calendar day", () => {
    expect(nextStreak(3, "2026-12-03", "2026-12-03")).toBe(3);
  });

  it("extends only from the prior calendar day and resets after a gap", () => {
    expect(nextStreak(3, "2026-12-02", "2026-12-03")).toBe(4);
    expect(nextStreak(3, "2026-11-30", "2026-12-03")).toBe(1);
  });

  it("reports a saved streak as inactive after a missed calendar day", () => {
    expect(isStreakActive(3, "2026-12-02", "2026-12-03")).toBe(true);
    expect(isStreakActive(3, "2026-12-01", "2026-12-03")).toBe(false);
  });
});

describe("activity source evidence", () => {
  const activities: GeneratedActivities = {
    quiz: Array.from({ length: 5 }, () => ({
      question: "What is needed?",
      options: ["Light", "Sound", "Metal", "Salt"],
      correctIndex: 0,
      explanation: "The text says light is needed.",
      sourcePages: [10],
      evidence: "Plants use light energy for photosynthesis.",
    })),
    flashcards: Array.from({ length: 5 }, () => ({
      front: "What do plants use?",
      back: "Light energy",
      sourcePages: [10],
      evidence: "Plants use light energy for photosynthesis.",
    })),
    facts: Array.from({ length: 2 }, () => ({
      fact: "Light energy is stored in chemical bonds.",
      sourcePages: [10],
      evidence: "Plants use light energy for photosynthesis.",
    })),
  };

  it("accepts exact quotes from the cited lesson page", () => {
    expect(hasVerifiableEvidence(activities, [{
      pageNumber: 10,
      content: "Plants use light energy for photosynthesis. It stores energy.",
    }])).toBe(true);
  });

  it("rejects evidence that is not present on its cited page", () => {
    expect(hasVerifiableEvidence(activities, [{
      pageNumber: 10,
      content: "Plants need water and carbon dioxide.",
    }])).toBe(false);
  });

  it("normalizes local model page citations and attaches exact source sentences", () => {
    const source = "Plants use carbon dioxide and water to make sugars during photosynthesis.";
    const modelItem = {
      question: "What do plants use to make sugars during photosynthesis?",
      options: ["Carbon dioxide and water", "Oxygen", "Sunlight", "Soil"],
      correctIndex: 0,
      explanation: "Plants use carbon dioxide and water to make sugars.",
      sourcePages: "10",
      evidence: "Plants need carbon dioxide and water for photosynthesis.",
    };
    const modelActivities = parseModelActivities({
      quiz: Array.from({ length: 5 }, () => modelItem),
      flashcards: Array.from({ length: 5 }, () => ({
        front: "What do plants use during photosynthesis?",
        back: "Carbon dioxide and water to make sugars.",
        sourcePages: "10",
      })),
      facts: Array.from({ length: 2 }, () => ({
        fact: "Plants use carbon dioxide and water to make sugars.",
        sourcePages: [10],
      })),
    });
    const grounded = attachSourceEvidence(modelActivities, [{ pageNumber: 10, content: source }]);

    expect(grounded?.quiz[0].sourcePages).toEqual([10]);
    expect(grounded?.quiz[0].evidence).toBe(source);
    expect(grounded ? hasVerifiableEvidence(grounded, [{ pageNumber: 10, content: source }]) : false).toBe(true);
  });

  it("uses exact model quotes when activity wording paraphrases selected pages", () => {
    const pages = [
      {
        pageNumber: 1,
        content:
          "Energy moves through the Earth system in several forms. Sunlight is the main energy source for weather, oceans, and most life. Energy can be transferred or transformed, but it is not created from nothing.",
      },
      {
        pageNumber: 2,
        content:
          "The Sun releases energy that travels through space as electromagnetic radiation. Some sunlight reaches Earth's surface. Clouds, ice, and bright surfaces reflect part of it back into space.",
      },
    ];
    const modelActivities = parseModelActivities({
      quiz: Array.from({ length: 5 }, () => ({
        question: "Which natural process receives energy from our nearest star?",
        options: ["Weather", "Tides", "Earthquakes", "Volcanoes"],
        correctIndex: 0,
        explanation: "It is powered by light arriving on the planet.",
        sourcePages: [1],
        evidence: "Sunlight is the main energy source for weather, oceans, and most life.",
      })),
      flashcards: Array.from({ length: 5 }, () => ({
        front: "What is the distant celestial source behind these changes?",
        back: "Radiant output from its star.",
        sourcePages: [2],
        evidence: "The Sun releases energy that travels through space as electromagnetic radiation.",
      })),
      facts: Array.from({ length: 2 }, () => ({
        fact: "The planet receives illumination from the celestial body.",
        sourcePages: [2],
        evidence: "Some sunlight reaches Earth's surface.",
      })),
    });

    const grounded = attachSourceEvidence(modelActivities, pages);

    expect(grounded?.quiz[0].evidence).toBe(modelActivities.quiz[0].evidence);
    expect(grounded?.flashcards[0].evidence).toBe(modelActivities.flashcards[0].evidence);
    expect(grounded?.facts[0].evidence).toBe(modelActivities.facts[0].evidence);
    expect(grounded ? hasVerifiableEvidence(grounded, pages) : false).toBe(true);
  });
});
