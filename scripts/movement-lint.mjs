const cardZones = new Set([
  'frontLine',
  'energyLine',
  'hand',
  'deck',
  'life',
  'sidelined',
  'removal',
  'cardsUnder',
]);
const arrayMutations = new Set([
  'copyWithin',
  'fill',
  'pop',
  'push',
  'reverse',
  'shift',
  'sort',
  'splice',
  'unshift',
]);
const fieldNames = new Set(['field', 'sourceField', 'targetField']);
const fieldProperties = new Set(['playerField', 'playerTwoField']);
const zoneNames = new Set([
  'zone',
  'sourceZone',
  'destination',
  'destinationZone',
  'targetZone',
  'toZone',
]);
const legacyAtomNames = new Set(['drawCard', 'drawCardToLife', 'moveCard']);

// Remove each live-game exception in the ticket that migrates its writer.
const existingWriters = new Set([
  // Match bootstrap and debug mutation points.
  'createGame.ts:onEnd',
  'moves/setup.ts:mulligan',
  'moves/setup.ts:submitDeck',
  'moves/shared.ts:debugKillPlayer',
  'stages/debugMoves.ts:loadDeck',
  'stages/debugMoves.ts:replaceLifeCardAtIndex',
  'stages/debugMoves.ts:setResourceValue',
  'stages/debugMoves.ts:spawnCardToZone',
  'stages/setup.ts:mulligan',
  'stages/setup.ts:placeDebugUnit',
  // Copies used exclusively to build a player view.
  'privateDepartureView.ts:redactContext',
  'privateDepartureView.ts:redactDepartedAttachments',
]);

function propertyName(node) {
  if (node?.type !== 'MemberExpression') return undefined;
  if (!node.computed && node.property.type === 'Identifier') return node.property.name;
  if (node.computed && node.property.type === 'Literal') return node.property.value;
  return undefined;
}

const transparentExpressions = new Set([
  'TSNonNullExpression',
  'TSAsExpression',
  'TSTypeAssertion',
  'TSSatisfiesExpression',
  'ChainExpression',
]);

function unwrap(node) {
  while (transparentExpressions.has(node?.type) || node?.type === 'SequenceExpression') {
    node = node.type === 'SequenceExpression' ? node.expressions.at(-1) : node.expression;
  }
  return node;
}

function keyName(property) {
  if (property.type !== 'Property') return undefined;
  return property.computed ? property.key.value : (property.key.name ?? property.key.value);
}

function isFieldReference(value) {
  const node = unwrap(value);
  return fieldNames.has(node?.name) || fieldProperties.has(propertyName(node));
}

// Follow only bindings that preserve the entire value. Array destructuring
// binds an element (or a fresh rest array), not the zone itself.
function resolveReceiver(sourceCode, value, stopAtField = false) {
  let node = unwrap(value);
  const seen = new Set();
  while (node?.type === 'Identifier' && !seen.has(node)) {
    if (stopAtField && isFieldReference(node)) break;
    seen.add(node);
    const declaration = getConstDeclaration(sourceCode, node);
    if (declaration?.id.type !== 'Identifier') break;
    node = unwrap(declaration.init);
  }
  return node;
}

function objectLiteral(sourceCode, value) {
  const node = resolveReceiver(sourceCode, value);
  return node?.type === 'ObjectExpression' ? node : undefined;
}

// Keep writes in evaluation order, including the order of Object.assign sources.
// A wildcard affects every key until a later explicit write to that key.
const replacements = new WeakMap();

function recordReplacement(sourceCode, node, receiver, key, value) {
  const init = objectLiteral(sourceCode, receiver);
  if (!init) return;
  const detached = key !== undefined && resolveReceiver(sourceCode, value)?.type === 'ArrayExpression';
  if (!replacements.has(init)) replacements.set(init, []);
  replacements.get(init).push({ node, key, detached });
}

function contains(parent, node) {
  return parent.range[0] <= node.range[0] && parent.range[1] >= node.range[1];
}

// A reset in a branch, loop or short-circuit expression may never run.
// Only trust a standalone reset in a block that also contains the read.
function reachesRead(write, read) {
  if (read.type === 'CallExpression' && read.arguments.includes(write)) return true;
  const statement = write.parent;
  return (
    statement.type === 'ExpressionStatement' &&
    ['BlockStatement', 'Program'].includes(statement.parent.type) &&
    contains(statement.parent, read)
  );
}

function detachedAt(sourceCode, writes, read, initial) {
  const scope = read && sourceCode.getScope(read).variableScope;
  let detached = initial;
  for (const { node, detached: fresh } of writes) {
    if (sourceCode.getScope(node).variableScope !== scope) {
      // A different function may run later than its position suggests.
      if (!fresh) return false;
      continue;
    }
    if (node.type === 'AssignmentExpression' && node.left === read.parent) return fresh;
    // Arguments finish evaluating before a direct call enters its body.
    const cutoff = read.type === 'CallExpression' ? read.range[1] : read.range[0];
    if (node.range[1] > cutoff) continue;
    if (!fresh || reachesRead(node, read)) detached = fresh;
  }
  return detached;
}

// After suspension the caller may have replaced a property before resumption.
const firstSuspension = new WeakMap();

function recordSuspension(sourceCode, node, offset) {
  const fn = sourceCode.getScope(node).variableScope.block;
  firstSuspension.set(fn, Math.min(firstSuspension.get(fn) ?? Infinity, offset));
}

// A nested declaration captures its receiver when invoked. Use direct calls
// when all uses are known, otherwise conservatively allow any live replacement.
function readSites(sourceCode, init, receiver) {
  const owner = sourceCode.getScope(init).variableScope;
  const scope = sourceCode.getScope(receiver).variableScope;
  if (scope === owner) return [receiver];
  if (scope.block.type !== 'FunctionDeclaration' || scope.block.generator) return [undefined];
  if (receiver.range[0] >= (firstSuspension.get(scope.block) ?? Infinity)) return [undefined];
  const [binding] = sourceCode.getDeclaredVariables(scope.block);
  const calls = [];
  for (const { identifier } of binding?.references ?? []) {
    const call = identifier.parent;
    if (
      call.type !== 'CallExpression' ||
      call.callee !== identifier ||
      sourceCode.getScope(call).variableScope !== owner
    ) return [undefined];
    calls.push(call);
  }
  return calls.length ? calls : [undefined];
}

function hasDetachedArray(sourceCode, receiver, name) {
  const init = objectLiteral(sourceCode, receiver);
  if (!init) return false;
  const last = init.properties.findLast((p) => keyName(p) === name || keyName(p) === undefined);
  const initial = last && keyName(last) === name &&
    resolveReceiver(sourceCode, last.value)?.type === 'ArrayExpression';
  const writes = replacements.get(init)?.filter((w) => w.key === name || w.key === undefined);
  if (!writes?.length) return initial;
  return readSites(sourceCode, init, receiver).every((read) =>
    detachedAt(sourceCode, writes, read, initial),
  );
}

function isZoneReference(sourceCode, value, seen = new Set()) {
  const node = unwrap(value);
  if (!node) return false;
  if (node.type === 'Identifier') return isZoneAlias(sourceCode, node, seen);
  if (node.type === 'ConditionalExpression') {
    return (
      isZoneReference(sourceCode, node.consequent, seen) ||
      isZoneReference(sourceCode, node.alternate, seen)
    );
  }
  if (node.type === 'LogicalExpression') {
    return (
      (node.operator !== '&&' && isZoneReference(sourceCode, node.left, seen)) ||
      isZoneReference(sourceCode, node.right, seen)
    );
  }
  const name = propertyName(node);
  if (cardZones.has(name)) return !hasDetachedArray(sourceCode, node.object, name);
  if (name === 'resolution') return unwrap(node.object).name === 'G';
  return (
    node.type === 'MemberExpression' &&
    node.computed &&
    isFieldReference(node.object) &&
    zoneNames.has(unwrap(node.property).name)
  );
}

function getConstDeclaration(sourceCode, node) {
  for (let scope = sourceCode.getScope(node); scope; scope = scope.upper) {
    const variable = scope.set.get(node.name);
    if (!variable) continue;
    const [definition] = variable.defs;
    if (definition?.type === 'Variable' && definition.parent.kind === 'const')
      return definition.node;
    return undefined;
  }
}

function isZoneAlias(sourceCode, node, seen) {
  const declaration = getConstDeclaration(sourceCode, node);
  // One destructuring declaration can introduce several distinct bindings.
  if (!declaration || seen.has(node)) return false;
  seen.add(node);
  if (declaration.id.type === 'Identifier') {
    return isZoneReference(sourceCode, declaration.init, seen);
  }
  if (declaration.id.type !== 'ObjectPattern') return false;
  for (const entry of declaration.id.properties) {
    if (entry.type !== 'Property') continue;
    const binding = entry.value;
    const hasDefault = binding.type === 'AssignmentPattern';
    if ((hasDefault ? binding.left : binding).name !== node.name) continue;
    const name = keyName(entry);
    const init = resolveReceiver(sourceCode, declaration.init);
    if (hasDefault && isZoneReference(sourceCode, binding.right, seen)) return true;
    if (name === 'resolution') return init?.name === 'G';
    if (!cardZones.has(name) || hasDetachedArray(sourceCode, declaration.init, name)) return false;
    return init?.type === 'ObjectExpression' ||
      isFieldReference(resolveReceiver(sourceCode, declaration.init, true));
  }
  return false;
}

function assignsZone(sourceCode, node) {
  const [target, ...sources] = node.arguments;
  if (isZoneReference(sourceCode, target)) return true;
  const isField = isFieldReference(resolveReceiver(sourceCode, target, true));
  const isGame = unwrap(target)?.name === 'G';
  if (!isField && !isGame) return false;
  return sources.some((source) => {
    const object = objectLiteral(sourceCode, source);
    return object?.properties.some((p) =>
      isField ? cardZones.has(keyName(p)) : keyName(p) === 'resolution',
    );
  });
}

function exposesLegacyAtom(node) {
  if (!node.source) return false;
  const path = node.source.value;
  if (/(?:^|\/)atoms\/(?:drawCard|moveCard)(?:\.(?:js|ts))?$/.test(path)) return true;
  if (!/(?:^|\/)atoms(?:\/index)?(?:\.(?:js|ts))?$/.test(path)) return false;
  if (node.type === 'ExportAllDeclaration') return true;
  return node.specifiers.some((specifier) => {
    if (specifier.type === 'ImportNamespaceSpecifier') return true;
    const original = specifier.imported ?? specifier.local;
    return legacyAtomNames.has(original.name ?? original.value);
  });
}

export const noLegacyMovementAtomImports = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      legacyAtom:
        'Use named atom imports for other operations and the movement module for card transfers.',
    },
  },
  create(context) {
    function check(node) {
      if (exposesLegacyAtom(node)) context.report({ node, messageId: 'legacyAtom' });
    }
    return { ImportDeclaration: check, ExportNamedDeclaration: check, ExportAllDeclaration: check };
  },
};

function namedFunction(node) {
  if (
    !['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node.type)
  ) {
    return undefined;
  }
  if (node.id) return node.id.name;
  if (node.parent?.type === 'VariableDeclarator') return node.parent.id.name;
  if (node.parent?.type === 'Property') return node.parent.key.name ?? node.parent.key.value;
  return undefined;
}

export const noDirectZoneWrites = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      directWrite: 'Move card-zone writes into the movement subsystem ({{writer}}).',
    },
  },
  create(context) {
    const file = ('/' + context.filename.replaceAll('\\', '/')).split('/src/game/').at(-1);

    function report(node) {
      const scope = context.sourceCode
        .getAncestors(node)
        .reverse()
        .map(namedFunction)
        .find(Boolean);
      const writer = `${file}:${scope ?? '<module>'}`;
      if (!existingWriters.has(writer)) {
        context.report({ node, messageId: 'directWrite', data: { writer } });
      }
    }

    function check(node, value) {
      const target = unwrap(value);
      if (
        isZoneReference(context.sourceCode, target) ||
        isZoneReference(context.sourceCode, target.object)
      )
        report(node);
    }

    // Resolve reads after collecting writes, including those following a closure.
    const checks = [];
    return {
      'Program:exit'() {
        for (const run of checks) run();
      },
      AwaitExpression(node) {
        recordSuspension(context.sourceCode, node, node.range[1]);
      },
      ForOfStatement(node) {
        if (node.await) recordSuspension(context.sourceCode, node, node.right.range[1]);
      },
      'AssignmentExpression:exit'(node) {
        const left = unwrap(node.left);
        if (left.type === 'MemberExpression') {
          recordReplacement(
            context.sourceCode, node, left.object, propertyName(left),
            node.operator === '=' ? node.right : undefined,
          );
        }
        checks.push(() => check(node, left));
      },
      UpdateExpression(node) {
        checks.push(() => check(node, node.argument));
      },
      UnaryExpression(node) {
        if (node.operator === 'delete') checks.push(() => check(node, node.argument));
      },
      'CallExpression:exit'(node) {
        const callee = unwrap(node.callee);
        const method = propertyName(callee);
        if (arrayMutations.has(method)) checks.push(() => check(node, callee.object));
        if (method !== 'assign' || callee.object.name !== 'Object') return;
        const [target, ...sources] = node.arguments;
        for (const source of sources) {
          const patch = objectLiteral(context.sourceCode, source);
          if (!patch) recordReplacement(context.sourceCode, node, target, undefined);
          for (const property of patch?.properties ?? []) {
            recordReplacement(context.sourceCode, node, target, keyName(property), property.value);
          }
        }
        checks.push(() => {
          if (assignsZone(context.sourceCode, node)) report(node);
        });
      },
    };
  },
};

export default {
  rules: {
    'no-direct-zone-writes': noDirectZoneWrites,
    'no-legacy-atom-imports': noLegacyMovementAtomImports,
  },
};
