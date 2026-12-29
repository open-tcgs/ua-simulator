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
    expect(await errors(source, 'moves/example.test.ts')).toEqual(['@typescript-eslint/no-explicit-any']);
  });
});
