/**
 * Read an Immer Proxy draft's current own value without drafting nested objects.
 * ES5 draft getters may draft the value, so this optimization relies on Proxy mode.
 */
export function readOwn<T>(value: object | null | undefined, key: PropertyKey): T | undefined {
  if (!value) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor) return undefined;
  return 'value' in descriptor ? (descriptor.value as T) : descriptor.get?.call(value);
}

export function rawArrayValues<T>(value: object | null | undefined): T[] {
  return rawArrayEntries<T>(value).map((entry) => entry.value);
}

export function rawArrayEntries<T>(
  value: object | null | undefined,
): Array<{ index: number; value: T }> {
  const length = readOwn<number>(value, 'length') ?? 0;
  const result: Array<{ index: number; value: T }> = [];
  for (let index = 0; index < length; index += 1) {
    const item = readOwn<T>(value, String(index));
    if (item !== undefined) result.push({ index, value: item });
  }
  return result;
}
