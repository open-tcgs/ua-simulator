import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build } from 'vite';
import { createGame, decodeCardRegistrySnapshot, encodeCardRegistrySnapshot, utils } from '@ua/engine';
import {
  CardSchema,
  CardDefinitionSchema,
  CardInstanceSchema,
  getAbilityInstanceId,
} from '@ua/engine/types';
import { matchesName } from '@ua/engine/utils/cards';
import { cardAccess, setEngineLogger } from '@ua/engine/utils';
import { STANDARD_AP_LINE_SIZE } from '@ua/engine/utils/decks';
import { findCardAbilityById, findCardContainer, resolveCardDefinition } from '@ua/engine/queries';
import { GameTestDriver, disposeActiveIntegrationMatches, getActiveIntegrationMatchCount } from '@ua/engine/testing';

try {
  const driver = new GameTestDriver();
  const id = driver.addCard('SYNTHETIC', { zone: 'hand' });
  await driver.apply();
  assert.equal(driver.findCard(id)?.cardNumber, 'SYNTHETIC');
  assert.equal(getActiveIntegrationMatchCount(), 1);
} finally {
  disposeActiveIntegrationMatches();
}
assert.equal(getActiveIntegrationMatchCount(), 0);

const require = createRequire(import.meta.url);
assert.equal(require('@ua/engine').createGame, createGame);
assert.equal(require('@ua/engine').decodeCardRegistrySnapshot, decodeCardRegistrySnapshot);
assert.equal(require('@ua/engine').encodeCardRegistrySnapshot, encodeCardRegistrySnapshot);
assert.equal(require('@ua/engine/types').CardSchema, CardSchema);
assert.equal(require('@ua/engine/types').CardInstanceSchema, CardInstanceSchema);
assert.equal(CardDefinitionSchema, CardSchema);
assert.equal(require('@ua/engine/types').getAbilityInstanceId, getAbilityInstanceId);
assert.equal(require('@ua/engine/queries').findCardContainer, findCardContainer);
assert.equal(require('@ua/engine/queries').findCardAbilityById, findCardAbilityById);
assert.equal(require('@ua/engine/queries').resolveCardDefinition, resolveCardDefinition);
assert.equal(utils.matchesName, matchesName);
assert.equal(utils.cardAccess, cardAccess);
assert.equal(require('@ua/engine/utils').cardAccess, cardAccess);
assert.ok(Object.isFrozen(cardAccess));
assert.equal(
  Reflect.set(cardAccess, 'getContainer', () => null),
  false,
);
assert.equal(
  Reflect.set(cardAccess, 'getFieldCards', () => []),
  false,
);
assert.equal(utils.STANDARD_AP_LINE_SIZE, STANDARD_AP_LINE_SIZE);
const previous = utils.logger;
try {
  setEngineLogger(console);
  assert.equal(utils.logger, console);
} finally {
  setEngineLogger(previous);
}
assert.throws(() => require('@ua/engine/src/game/createGame'), {
  code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
});

// No application aliases. Bundle the browser condition and execute the result.
const result = await build({
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false,
    lib: { entry: resolve(import.meta.dirname, 'contract.mts'), formats: ['es'] },
  },
});
const output = result[0].output.find((chunk) => chunk.type === 'chunk' && chunk.isEntry);
assert.ok(Object.keys(output.modules).some((id) => id.endsWith('/dist/index.js')));
const { checkContract } = await import(
  'data:text/javascript;base64,' + Buffer.from(output.code).toString('base64')
);
checkContract();
console.log('Node and Vite engine exports verified.');
