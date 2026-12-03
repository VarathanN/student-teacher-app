const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 160;

export type PageChunk = { pageNumber: number; content: string };

export function splitPageText(text: string, pageNumber: number): PageChunk[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  const chunks: PageChunk[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + CHUNK_SIZE, normalized.length);
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf(" ", end);
      if (boundary > start + CHUNK_SIZE / 2) end = boundary;
    }
    const content = normalized.slice(start, end).trim();
    if (content) chunks.push({ pageNumber, content });
    if (end === normalized.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP);
  }
  return chunks;
}

export function splitPages(pages: string[]): PageChunk[] {
  return pages.flatMap((page, index) => splitPageText(page, index + 1));
}
