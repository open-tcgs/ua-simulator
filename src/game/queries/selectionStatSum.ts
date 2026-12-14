export function isWithinSelectionStatLimit(
  ids: readonly string[],
  limit: number,
  readValue: (id: string) => unknown,
): boolean {
  if (new Set(ids).size !== ids.length) return false;
  let total = 0;
  for (const id of ids) {
    const value = readValue(id);
    if (typeof value !== 'number' || !Number.isFinite(value)) return false;
    total += value;
  }
  return Number.isFinite(total) && total <= limit;
}
