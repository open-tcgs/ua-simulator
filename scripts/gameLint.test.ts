import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint();

async function errors(source: string, path = 'actions/example.ts') {
  const [result] = await eslint.lintText(source, { filePath: 'src/game/' + path });
  return result.messages.filter(({ severity }) => severity === 2).map(({ ruleId }) => ruleId);
}

describe('game lint configuration', () => {
  it('allows ten paths and blocks the eleventh in game logic', async () => {
    const example = (branches: number) =>
      'export function choose(n: number) {\n' +
      Array.from({ length: branches }, (_, i) => 'if (n === ' + i + ') return true;').join('\n') +
      '\nreturn false;\n}';
    expect(await errors(example(9))).toEqual([]);
    expect(await errors(example(10))).toEqual(['complexity']);
  });

  it('checks direct and aliased zone writes outside the movement subsystem', async () => {
    const write = 'export function add(field, card) { const hand = field.hand; hand.push(card); }';
    expect(await errors(write)).toEqual(['movement/no-direct-zone-writes']);
    expect(await errors(write, 'movement/example.ts')).toEqual([]);
    expect(await errors(write, 'actions/example.test.ts')).toEqual([]);
    expect(await errors('export function size(field) { return field.hand.length; }')).toEqual([]);
  });

  it('keeps setup exceptions local to existing writers', async () => {
    const source = 'export function submitDeck(field) { return field.deck.pop(); }';
    expect(await errors(source, 'moves/setup.ts')).toEqual([]);
    expect(await errors(source, 'moves/other.ts')).toEqual(['movement/no-direct-zone-writes']);
  });

  it('rejects retired movement atoms and deep relative move imports', async () => {
    expect(await errors("import { drawCard } from '../atoms'; export { drawCard };")).toEqual([
      'movement/no-legacy-atom-imports',
    ]);
    expect(await errors("import '../../types/card';", 'moves/example.ts')).toEqual([
      'no-restricted-imports',
    ]);
  });

  it('exempts long tests only from the function length limit', async () => {
    const source = 'export function run(input: any) {\n' + 'input();\n'.repeat(51) + '}';
    expect(await errors(source)).toContain('max-lines-per-function');
    expect(await errors(source, 'moves/example.test.ts')).toEqual([
      '@typescript-eslint/no-explicit-any',
    ]);
  });

  it('allows three nested blocks and rejects four', async () => {
    const nested = (depth: number) =>
      'export function run(ok: boolean) {' +
      'if (ok) {'.repeat(depth) +
      'return true;' +
      '}'.repeat(depth + 1);
    expect(await errors(nested(3))).toEqual([]);
    expect(await errors(nested(4))).toEqual(['max-depth']);
  });

  it.each(['moves', 'effectResolver', 'actions'])(
    'retains shared import bans in %s',
    async (dir) => {
      for (const path of [
        'src/types',
        'src/utils/foo',
        'src/types/gameState/state',
        '@types',
        '@coreTypes',
      ]) {
        expect(await errors("import '" + path + "';", dir + '/probe.ts')).toEqual([
          'no-restricted-imports',
        ]);
      }
    },
  );

  it('keeps the resolver three-level relative import boundary', async () => {
    const file = 'effectResolver/logic/example.ts';
    expect(await errors("import '../../../types/actions/publicTypes';", file)).toEqual([]);
    expect(
      await errors("import '../../../../types/card';", 'effectResolver/logic/sub/example.ts'),
    ).toEqual(['no-restricted-imports']);
  });

  it.each([
    'const cards = ok ? field.hand : []; cards.pop();',
    'const cards = ok ? [] : field.hand; cards.reverse();',
    'const hand = field.hand; const cards = ok ? hand : []; cards.pop();',
    'host.cardsUnder!.push(card);',
    'G.playerField.hand.push(card);',
    'context.triggeringCardPreviousState.cardsUnder = [];',
    'const cards = field.hand ?? []; cards.pop();',
    '(host.cardsUnder as CardInstance[]).push(card);',
    'const { hand = [] } = field; hand.push(card);',
    'const { log, hand } = field; const cards = ok ? log : hand; cards.pop();',
    'const { hand: cards = [] } = field; cards.push(card);',
    'Object.assign(G.playerField, { hand: [] });',
    'const patch = { hand: [] }; Object.assign(G.playerTwoField, patch);',
    'Object.assign(G, { resolution: [] });',
    'Object.assign(field, {}, { ["hand"]: [] });',
    'const cards = field.deck; Object.assign(cards, { length: 0 });',
    'const preview = { hand: field.hand }; preview.hand.reverse();',
    'const preview = { hand: [], ...field }; preview.hand.reverse();',
  ])('rejects a possible live write through %s', async (source) => {
    expect(await errors(source)).toEqual(['movement/no-direct-zone-writes']);
  });

  it.each([
    'const preview = { hand: [...field.hand] }; preview.hand.reverse();',
    'const preview = { hand: [] }; preview.hand.push(card);',
    'Object.assign(preview, { hand: [] });',
    'Object.assign(G.playerField, { energy: 3 });',
    'const cards = ok ? [...field.hand] : []; cards.pop();',
  ])('permits detached or unrelated writes through %s', async (source) => {
    expect(await errors(source)).toEqual([]);
  });

  it('stops exempting a preview once its copy is replaced with a live zone', async () => {
    const source = [
      'const preview = { hand: [...field.hand] };',
      'preview.hand.reverse();',
      'preview.hand = field.hand;',
      'preview.hand.pop();',
    ].join('\n');
    expect(await errors(source)).toEqual([
      'movement/no-direct-zone-writes',
      'movement/no-direct-zone-writes',
    ]);
  });

  it.each([
    'const preview = { hand: field.hand }; const { hand } = preview; hand.pop();',
    'const f = G.playerField; const { hand } = f; hand.pop();',
    'const f = field; const alias = f; const { hand: cards } = alias; cards.pop();',
    'const { hand } = { hand: field.hand }; hand.reverse();',
    'const preview = { hand: [] }; Object.assign(preview, { hand: field.hand }); preview.hand.pop();',
  ])('traces the live zone through %s', async (source) => {
    expect(await errors(source)).toEqual(['movement/no-direct-zone-writes']);
  });

  it.each([
    'const [card] = ok ? field.hand : []; if (card) card.gameCardId = "replacement";',
    'const [card] = field.hand!; card.power = 0;',
    'const preview = { hand: [...field.hand] }; const { hand } = preview; hand.reverse();',
    'const preview = { hand: [] }; const alias = preview; alias.hand.pop();',
  ])('allows an element or detached array through %s', async (source) => {
    expect(await errors(source)).toEqual([]);
  });

  it.each([
    'const field = getPlayerField(G, playerId); const { hand } = field; hand.pop();',
    'const field = getPlayerField(G, id); const alias = field; const { hand } = alias; hand.pop();',
    'const cards = field.hand; const { hand } = { hand: cards }; hand.pop();',
    'const preview = { hand: [], deck: [] }; Object.assign(preview, patch, { hand: [] }); preview.deck.pop();',
    'const preview = { hand: [] }; Object.assign(preview, { hand: [] }, patch); preview.hand.pop();',
  ])('retains live or unknown writes through %s', async (source) => {
    expect(await errors(source)).toEqual(['movement/no-direct-zone-writes']);
  });

  it.each([
    'const preview = { hand: [] }; Object.assign(preview, patch, { hand: [] }); preview.hand.pop();',
    'const preview = { hand: field.hand }; preview.hand = []; preview.hand.pop();',
    'const preview = { hand: field.hand }; Object.assign(preview, { hand: [] }); preview.hand.pop();',
    'const cards = []; const { hand } = { hand: cards }; hand.reverse();',
    'const cards = []; const preview = { hand: cards }; preview.hand.pop();',
    'const cards = []; const preview = { hand: [] }; preview.hand = cards; preview.hand.pop();',
    'const cards = []; const preview = { hand: [] }; Object.assign(preview, { hand: cards }); preview.hand.pop();',
    'const preview = { hand: [] }; Object.assign(preview, { hand: field.hand }); preview.hand = []; preview.hand.pop();',
    'const preview = { hand: [] }; Object.assign(preview, { hand: field.hand }, { hand: [] }); preview.hand.pop();',
  ])('recognizes a detached replacement through %s', async (source) => {
    expect(await errors(source)).toEqual([]);
  });

  it.each([
    ['const cards = preview.hand; preview.hand = field.hand;', 0],
    ['const { hand: cards } = preview; preview.hand = field.hand;', 0],
    ['preview.hand = field.hand; const cards = preview.hand;', 1],
    ['preview.hand = field.hand; const cards = preview.hand; preview.hand = [];', 1],
  ])('preserves the array captured by %s', async (capture, count) => {
    const source = `export function submitDeck(field) {
      const preview = { hand: [...field.hand] };
      ${capture}
      function reorder() { cards.reverse(); }
      reorder();
    }`;
    expect(await errors(source, 'moves/setup.ts')).toEqual(
      Array(count).fill('movement/no-direct-zone-writes'),
    );
  });

  it.each([
    ['if (reset) preview.hand = [];', 1],
    ['void (reset && Object.assign(preview, { hand: [] }));', 1],
    ['if (reset) preview.hand = field.hand; else preview.hand = [];', 1],
    ['preview.hand = [];', 0],
  ])('checks whether a reset can be skipped in %s', async (reset, count) => {
    const source = `export function submitDeck(field) {
      const preview = { hand: [] };
      preview.hand = field.hand;
      ${reset}
      function reorder() { preview.hand.pop(); }
      reorder();
    }`;
    expect(await errors(source, 'moves/setup.ts')).toEqual(
      Array(count).fill('movement/no-direct-zone-writes'),
    );
  });

  it.each([
    ['const cards = preview.hand;', 'preview.hand = field.hand; reorder();', 1],
    ['const { hand: cards } = preview;', 'preview.hand = field.hand; reorder();', 1],
    ['const cards = preview.hand;', 'reorder(); preview.hand = field.hand;', 0],
    ['const cards = preview.hand;', 'preview.hand = field.hand; preview.hand = []; reorder();', 0],
    ['const cards = preview.hand;', 'reorder(); preview.hand = field.hand; reorder();', 1],
  ])('checks nested captures at invocation for %s %s', async (capture, calls, count) => {
    const source = `export function submitDeck(field) {
      const preview = { hand: [...field.hand] };
      function reorder() { ${capture} cards.reverse(); }
      ${calls}
    }`;
    expect(await errors(source, 'moves/setup.ts')).toEqual(
      Array(count).fill('movement/no-direct-zone-writes'),
    );
  });

  it.each([
    'preview.hand = (preview.hand = field.hand, []);',
    'preview.hand = [(preview.hand = field.hand)];',
    'Object.assign(preview, { hand: [(preview.hand = field.hand)] });',
  ])('reports only the inner live assignment in %s', async (write) => {
    const source = `const preview = { hand: [] }; ${write} preview.hand.pop();`;
    expect(await errors(source)).toEqual(['movement/no-direct-zone-writes']);
  });

  it.each([
    ['reorder(preview.hand = field.hand);', 1],
    ['reorder(Object.assign(preview, { hand: field.hand }));', 1],
    ['preview.hand = field.hand; reorder(preview.hand = []);', 0],
    ['reorder(); preview.hand = field.hand;', 0],
  ])('evaluates arguments before entering the function in %s', async (calls, count) => {
    const source = `export function submitDeck(field) {
      const preview = { hand: [] };
      ${calls}
      function reorder() { preview.hand.reverse(); }
    }`;
    expect(await errors(source, 'moves/setup.ts')).toEqual(
      Array(count).fill('movement/no-direct-zone-writes'),
    );
  });

  it.each([
    ['await Promise.resolve(); preview.hand.reverse();', 1],
    ['for await (const card of field.deck) { preview.hand.push(card); }', 1],
    ['preview.hand.reverse(); await Promise.resolve();', 0],
    ['const cards = preview.hand; await Promise.resolve(); cards.reverse();', 0],
    ['await Promise.resolve(); const cards = preview.hand; cards.reverse();', 1],
  ])('distinguishes reads before and after suspension in %s', async (body, count) => {
    const source = `export function submitDeck(field) {
      const preview = { hand: [] };
      reorder();
      preview.hand = field.hand;
      async function reorder() { ${body} }
    }`;
    expect(await errors(source, 'moves/setup.ts')).toEqual(
      Array(count).fill('movement/no-direct-zone-writes'),
    );
  });

  it('checks a generator when iteration can start after a live replacement', async () => {
    const source = `export function submitDeck(field) {
      const preview = { hand: [] };
      const iterator = reorder();
      preview.hand = field.hand;
      iterator.next();
      function* reorder() { yield preview.hand.pop(); }
    }`;
    expect(await errors(source, 'moves/setup.ts')).toEqual(['movement/no-direct-zone-writes']);
  });

  it('applies the same writer exemptions to Object.assign', async () => {
    const src = 'export function submitDeck(field) { Object.assign(field, { deck: [] }); }';
    expect(await errors(src, 'moves/setup.ts')).toEqual([]);
    expect(await errors(src, 'moves/other.ts')).toEqual(['movement/no-direct-zone-writes']);
  });

  it.each([
    "export { drawCard as draw } from '../atoms';",
    "export * from '../atoms';",
    "export * from '../atoms/moveCard';",
  ])('rejects retired atom re-exports through %s', async (source) => {
    expect(await errors(source)).toEqual(['movement/no-legacy-atom-imports']);
  });

  it('allows local exports and unrelated barrel exports', async () => {
    expect(await errors("export { payAp } from '../atoms'; const x = 1; export { x };")).toEqual(
      [],
    );
  });
});
