export function localDateInTimezone(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function nextStreak(currentStreak: number, lastDate: string | null, today: string): number {
  if (lastDate === today) return currentStreak;
  if (lastDate && daysBetween(lastDate, today) === 1) return currentStreak + 1;
  return 1;
}

export function isStreakActive(currentStreak: number, lastDate: string | null, today: string): boolean {
  return currentStreak > 0 && lastDate !== null && daysBetween(lastDate, today) <= 1;
}

function daysBetween(first: string, second: string): number {
  const firstUtc = Date.parse(`${first}T00:00:00.000Z`);
  const secondUtc = Date.parse(`${second}T00:00:00.000Z`);
  return Math.round((secondUtc - firstUtc) / 86_400_000);
}
