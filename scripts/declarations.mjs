import ts from 'typescript';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const src = resolve(root, 'src');
const dest = resolve(root, 'dist/declarations');
const config = ts.getParsedCommandLineOfConfigFile(
  resolve(root, 'tsconfig.production.json'),
  {
    rootDir: src,
    outDir: dest,
    noEmit: false,
    declaration: true,
    emitDeclarationOnly: true,
    incremental: false,
    tsBuildInfoFile: undefined,
  },
  { ...ts.sys, onUnRecoverableConfigFileDiagnostic: fail },
);
function fail(diagnostic) {
  throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
}
if (config.errors.length) fail(config.errors[0]);
config.fileNames.push(resolve(src, 'game/test/testing.ts'));
const program = ts.createProgram(config.fileNames, config.options);
const slash = (path) => path.split(sep).join('/');
const pending = new Set(config.fileNames.map((path) => slash(relative(src, path))));
const cache = ts.createModuleResolutionCache(src, (name) => name, config.options);

// Preserve inference for recursive Zod definitions which exceed TypeScript's
// declaration serializer limit (TS7056). These are private type dependencies.
const inferred = new Set([
  'types/card/schema.ts',
  'types/actions/abilitySchema.ts',
  'types/actions/schemas.ts',
  'types/card/schemas.ts',
  'types/gameState/field.ts',
  'types/gameState/fieldEffects/delayedAbility.ts',
  'types/gameState/fieldEffects/delayedTrigger.ts',
  'types/gameState/fieldEffects/resolvedAbilityGrant.ts',
  'types/gameState/fieldEffects/index.ts',
]);

function declaration(file) {
  let text;
  const result = program.emit(
    file,
    (_, output) => {
      text = output;
    },
    undefined,
    true,
  );
  if (result.diagnostics.length) fail(result.diagnostics[0]);
  if (!text) throw new Error('No declaration emitted for ' + file.fileName);
  return text;
}

for (const name of pending) {
  const path = resolve(src, name);
  const file = program.getSourceFile(path);
  if (!file || name.includes('.test.')) throw new Error('Unexpected declaration input: ' + name);
  let text = inferred.has(name) ? file.text : declaration(file);
  if (
    name === 'types/index.ts' ||
    name === 'game/effectResolver/types.ts' ||
    name === 'game/setupGame.ts'
  ) {
    // Only the trigger payload is part of the serialized state. Avoid pulling
    // every internal query and combat implementation into the contract.
    const ast = ts.createSourceFile(name, text, ts.ScriptTarget.Latest);
    text = ast.statements
      .filter((node) => {
        if (name === 'types/index.ts') return node.moduleSpecifier?.text !== './integrations';
        if (name === 'game/setupGame.ts')
          return ts.isImportDeclaration(node) || ts.isInterfaceDeclaration(node);
        return ts.isImportDeclaration(node)
          ? node.importClause?.isTypeOnly
          : ts.isInterfaceDeclaration(node) && node.name.text === 'TriggerContext';
      })
      .map((node) => node.getText(ast))
      .join('\n');
  }
  const output = resolve(dest, inferred.has(name) ? name : name.replace(/\.ts$/, '.d.ts'));
  const imports = [];
  const ast = ts.createSourceFile(name, text, ts.ScriptTarget.Latest);
  function visit(node) {
    const spec = ts.isImportTypeNode(node) ? node.argument.literal : node.moduleSpecifier;
    if (spec && ts.isStringLiteral(spec))
      imports.push({ fileName: spec.text, pos: spec.getStart(ast) });
    ts.forEachChild(node, visit);
  }
  visit(ast);
  for (const { fileName, pos } of imports.reverse()) {
    if (!fileName.startsWith('.') && !fileName.startsWith('@')) continue;
    const target = ts.resolveModuleName(
      fileName,
      path,
      config.options,
      ts.sys,
      cache,
    ).resolvedModule;
    if (!target || target.isExternalLibraryImport)
      throw new Error('Unresolved declaration: ' + fileName);
    const local = slash(relative(src, target.resolvedFileName));
    if (local.startsWith('../')) throw new Error('Declaration escapes engine: ' + local);
    pending.add(local);
    const spec = slash(relative(dirname(path), target.resolvedFileName)).replace(/\.ts$/, '.js');
    text =
      text.slice(0, pos + 1) +
      (spec.startsWith('.') ? spec : './' + spec) +
      text.slice(pos + 1 + fileName.length);
  }
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, text);
}
console.log('Engine declaration graph:', pending.size, 'modules');
