import ts from 'typescript';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const legacy = new Set(['get', 'post', 'put', 'patch', 'remove', 'api']);
const failures = [], calls = [];
function files(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]); }
for (const path of files(join(app, 'src')).filter(path => /\.(vue|ts)$/.test(path))) {
  const file = relative(app, path), whole = readFileSync(path, 'utf8');
  const start = path.endsWith('.vue') ? whole.indexOf('>', whole.indexOf('<script')) + 1 : 0;
  const end = path.endsWith('.vue') ? whole.indexOf('</script>', start) : whole.length;
  if (start < 0 || end < 0) continue;
  const source = whole.slice(start, end), ast = ts.createSourceFile(path + '.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  function reject(node, reason) { const { line } = ast.getLineAndCharacterOfPosition(node.getStart(ast)); failures.push(`${file}:${line + 1}: ${reason}`); }
  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const module = node.moduleSpecifier.text;
      if (/\/(api)$/.test(module) && node.importClause?.namedBindings) {
        if (ts.isNamespaceImport(node.importClause.namedBindings)) reject(node, 'Use the named generated client import, not a namespace that can hide legacy wrappers');
        else for (const element of node.importClause.namedBindings.elements) if (legacy.has(element.propertyName?.text ?? element.name.text)) reject(element, 'Legacy path/schema API wrapper import');
      }
      if (module === '@drama/contracts' && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) for (const element of node.importClause.namedBindings.elements) if ((element.propertyName?.text ?? element.name.text) === 'createApiClient') reject(element, 'Generic method/path/schema client bypasses generated operations');
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node)) {
      if (node.text.includes('/api/v1') && file !== 'src/services/api.ts') reject(node, 'Business API paths belong to generated contracts');
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'fetch' && !['src/services/video-head.ts', 'src/services/uploads.ts'].includes(file)) reject(node, 'Fetch is restricted to declared binary media/upload adapters');
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const owner = node.expression.expression.getText(ast), method = node.expression.name.text;
      if (owner === 'uni' && ['request', 'uploadFile', 'downloadFile', 'connectSocket'].includes(method) && !['src/services/api.ts', 'src/services/uploads.ts', 'src/services/video-head-mp.ts'].includes(file)) reject(node, 'Network access must use the generated API transport or declared binary media/upload adapter');
      if (owner === 'client' && ['raw', 'request'].includes(method)) reject(node, 'Generated client.call is the only business API entry');
      if (method === 'call' && (owner === 'client' || owner === 'anonymousClient' || owner === 'createMiniappClient(send)')) {
        const operation = node.arguments[0]?.getText(ast) ?? '(missing)';
        calls.push({ file, operation });
        if (node.arguments.length > 2) reject(node, 'Generated operation call takes only name and typed input');
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  if (file === 'src/services/api.ts' && !source.includes('export const client=createMiniappClient(transport)')) failures.push(`${file}: missing generated client transport export`);
}
if (!calls.length) failures.push('No generated API operation calls were found');
const report = { generatedCalls: calls.length, legacyViolations: failures, byFile: Object.fromEntries([...new Set(calls.map(call => call.file))].map(file => [file, calls.filter(call => call.file === file).length])), calls };
writeFileSync(join(app, 'evidence/api-callers.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`Generated API calls: ${calls.length}; legacy violations: ${failures.length}`);
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
