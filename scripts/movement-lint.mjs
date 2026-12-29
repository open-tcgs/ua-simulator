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
  while (transparentExpressions.has(node?.type)) node = node.expression;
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

// Key by the initializer node so aliases of the same preview share invalidations.
// An unknown property or spread may replace any of its arrays.
const replacedKeys = new WeakMap();

function recordReplacement(sourceCode, receiver, key, value) {
  const init = objectLiteral(sourceCode, receiver);
  if (!init) return;
  if (key !== undefined && resolveReceiver(sourceCode, value)?.type === 'ArrayExpression') {
    replacedKeys.get(init)?.delete(key);
    return;
  }
  if (!replacedKeys.has(init)) replacedKeys.set(init, new Set());
  replacedKeys.get(init).add(key);
}

function hasDetachedArray(sourceCode, receiver, name) {
  const init = objectLiteral(sourceCode, receiver);
  if (!init) return false;
  const replaced = replacedKeys.get(init);
  if (replaced?.has(name) || replaced?.has(undefined)) return false;
  const last = init.properties.findLast((p) => keyName(p) === name || keyName(p) === undefined);
  return (
    last && keyName(last) === name &&
    resolveReceiver(sourceCode, last.value)?.type === 'ArrayExpression'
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

// A const captures the current array even if the receiver later replaces it.
const capturedZones = new WeakMap();

function isZoneAlias(sourceCode, node, seen) {
  const declaration = getConstDeclaration(sourceCode, node);
  // One destructuring declaration can introduce several distinct bindings.
  if (!declaration || seen.has(node)) return false;
  const captured = capturedZones.get(declaration);
  if (captured) return captured.has(node.name);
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
    if (!cardZones.has(name) || hasDetachedArray(sourceCode, init, name)) return false;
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

    return {
      'VariableDeclarator:exit'(node) {
        if (node.parent.kind !== 'const' || !node.init) return;
        const zones = new Set();
        for (const variable of context.sourceCode.getDeclaredVariables(node)) {
          const [binding] = variable.identifiers;
          if (binding && isZoneAlias(context.sourceCode, binding, new Set())) {
            zones.add(binding.name);
          }
        }
        capturedZones.set(node, zones);
      },
      AssignmentExpression(node) {
        const left = unwrap(node.left);
        if (left.type === 'MemberExpression') {
          recordReplacement(
            context.sourceCode, left.object, propertyName(left),
            node.operator === '=' ? node.right : undefined,
          );
        }
        check(node, left);
      },
      UpdateExpression(node) {
        check(node, node.argument);
      },
      UnaryExpression(node) {
        if (node.operator === 'delete') check(node, node.argument);
      },
      CallExpression(node) {
        const callee = unwrap(node.callee);
        const method = propertyName(callee);
        if (arrayMutations.has(method)) check(node, callee.object);
        if (method !== 'assign' || callee.object.name !== 'Object') return;
        const [target, ...sources] = node.arguments;
        for (const source of sources) {
          const patch = objectLiteral(context.sourceCode, source);
          if (!patch) recordReplacement(context.sourceCode, target, undefined);
          for (const property of patch?.properties ?? []) {
            recordReplacement(context.sourceCode, target, keyName(property), property.value);
          }
        }
        if (assignsZone(context.sourceCode, node)) report(node);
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
