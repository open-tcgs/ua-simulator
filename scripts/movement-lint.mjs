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

function isFieldReference(node) {
  return fieldNames.has(node?.name) || fieldProperties.has(propertyName(node));
}

function isZoneReference(node) {
  if (cardZones.has(propertyName(node))) return true;
  if (propertyName(node) === 'resolution' && node.object.name === 'G') return true;
  if (node?.type === 'ConditionalExpression') {
    return isZoneReference(node.consequent) && isZoneReference(node.alternate);
  }
  return (
    node?.type === 'MemberExpression' &&
    node.computed &&
    isFieldReference(node.object) &&
    zoneNames.has(node.property.name)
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

function isZoneAlias(sourceCode, node, seen = new Set()) {
  if (node?.type !== 'Identifier') return false;
  const declaration = getConstDeclaration(sourceCode, node);
  if (!declaration || seen.has(declaration)) return false;
  seen.add(declaration);
  if (declaration.id.type === 'ObjectPattern') {
    return isDestructuredZone(declaration, node.name);
  }
  return isZoneReference(declaration.init) || isZoneAlias(sourceCode, declaration.init, seen);
}

function isDestructuredZone({ id, init }, binding) {
  const property = id.properties.find(
    (entry) => entry.type === 'Property' && entry.value.name === binding,
  );
  if (!property) return false;
  const name = property.computed ? property.key.value : (property.key.name ?? property.key.value);
  if (name === 'resolution') return init?.name === 'G';
  return isFieldReference(init) && cardZones.has(name);
}

function isLegacyAtomImport(node) {
  const path = node.source.value;
  if (/(?:^|\/)atoms\/(?:drawCard|moveCard)(?:\.(?:js|ts))?$/.test(path)) return true;
  if (!/(?:^|\/)atoms(?:\/index)?(?:\.(?:js|ts))?$/.test(path)) return false;
  return node.specifiers.some(
    (specifier) =>
      specifier.type === 'ImportNamespaceSpecifier' ||
      legacyAtomNames.has(specifier.imported?.name ?? specifier.imported?.value),
  );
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
    return {
      ImportDeclaration(node) {
        if (isLegacyAtomImport(node)) context.report({ node, messageId: 'legacyAtom' });
      },
    };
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

    function check(node, target, throughAlias = false) {
      if (
        !isZoneReference(target) &&
        !isZoneReference(target?.object) &&
        !isZoneAlias(context.sourceCode, target?.object) &&
        !(throughAlias && isZoneAlias(context.sourceCode, target))
      ) {
        return;
      }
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

    return {
      AssignmentExpression(node) {
        check(node, node.left);
      },
      UpdateExpression(node) {
        check(node, node.argument);
      },
      UnaryExpression(node) {
        if (node.operator === 'delete') check(node, node.argument);
      },
      CallExpression(node) {
        if (arrayMutations.has(propertyName(node.callee))) check(node, node.callee.object, true);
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
