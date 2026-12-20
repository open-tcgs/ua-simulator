import { it, expect } from 'vitest';
import { canonicalJsonHash } from './provenance';
it('orders distinct Unicode keys even if they collate equally', () => {
  expect(canonicalJsonHash({ nested: { '\u00e9': 1, 'e\u0301': 2 } })).toEqual(
    canonicalJsonHash({ nested: { 'e\u0301': 2, '\u00e9': 1 } }),
  );
});
