import { describe, expect, it } from "vitest";
import { hasVerifiableEvidence, type GeneratedActivities } from "./activities.js";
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
});
