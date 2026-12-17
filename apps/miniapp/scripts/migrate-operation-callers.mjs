import ts from 'typescript';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { miniappOperations } from '../../../packages/contracts/src/operations.ts';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apply = process.argv.includes('--apply');
const inventory = [];
function files(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]); }
const methods = { get: 'GET', post: 'POST', put: 'PUT', patch: 'PATCH', remove: 'DELETE' };
for (const path of files(join(root, 'src')).filter(p => /\.(ts|vue)$/.test(p) && !p.endsWith('/services/api.ts'))) {
  let whole = readFileSync(path, 'utf8');
  const start = path.endsWith('.vue') ? whole.indexOf('>', whole.indexOf('<script')) + 1 : 0;
  const end = path.endsWith('.vue') ? whole.indexOf('</script>', start) : whole.length;
  if (start < 0 || end < 0) continue;
  const source = whole.slice(start, end);
  const ast = ts.createSourceFile(path + '.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits = [];
  const text = node => node.getText(ast);
  const unwrapQuery = value => ts.isCallExpression(value) && text(value.expression) === 'encodeURIComponent' ? text(value.arguments[0]) : text(value);
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && methods[node.expression.text]) {
      const method = methods[node.expression.text];
      const address = node.arguments[0];
      if (!address) return;
      if (ts.isConditionalExpression(address)) {
        if (text(address) === "route.value==='follow'?'/follows':'/history'") {
          const value = "client.call(route.value==='follow'?'follows':'history')";
          edits.push({ start: node.getStart(ast), end: node.end, value }); inventory.push({ path, operation: 'follows|history' }); return;
        }
      }
      let route; const expressions = [];
      if (ts.isStringLiteral(address)) route = address.text;
      else if (ts.isTemplateExpression(address)) {
        route = address.head.text;
        for (const span of address.templateSpans) { route += `{value${expressions.length}}${span.literal.text}`; expressions.push(span.expression); }
      } else { inventory.push({ path, unresolved: text(node) }); return; }
      const [pathname, query = ''] = route.split('?');
      const match = Object.entries(miniappOperations).find(([, op]) => op.method === method && op.path.slice(7).replace(/\{\w+\}/g, '{}') === pathname.replace(/\{\w+\}/g, '{}'));
      if (!match) { inventory.push({ path, unresolved: text(node) }); return; }
      const [name, operation] = match;
      const params = [...operation.path.matchAll(/\{(\w+)\}/g)].map((m, index) => `${m[1]}:${text(expressions[index])}`);
      const queryProps = query ? query.split('&').map(pair => {
        const [key, value] = pair.split('=');
        const variable = /^\{value(\d+)\}$/.exec(value);
        if (!variable) throw new Error('Non-expression query: ' + route);
        return `${key}:${unwrapQuery(expressions[Number(variable[1])])}`;
      }) : [];
      const props = [...(params.length ? [`params:{${params.join(',')}}`] : []), ...(queryProps.length ? [`query:{${queryProps.join(',')}}`] : []), ...(node.arguments[2] ? [`body:${text(node.arguments[2])}`] : [])];
      const value = `client.call('${name}'${props.length ? `,{${props.join(',')}}` : ''})`;
      edits.push({ start: node.getStart(ast), end: node.end, value }); inventory.push({ path, operation: name }); return;
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  if (!edits.length || !apply) continue;
  let updated = source;
  for (const edit of edits.sort((a, b) => b.start - a.start)) updated = updated.slice(0, edit.start) + edit.value + updated.slice(edit.end);
  updated = updated.replace(/import\s*\{([^}]+)\}\s*from\s*(['"])([^'"]*\/api|\.\/api)\2;?/g, (_, names, quote, module) => {
    const retained = names.split(',').map(n => n.trim()).filter(n => !Object.keys(methods).includes(n));
    return `import {client${retained.length ? ',' + retained.join(',') : ''}} from ${quote}${module}${quote};`;
  });
  whole = whole.slice(0, start) + updated + whole.slice(end); writeFileSync(path, whole);
}
console.log(JSON.stringify({ count: inventory.length, unresolved: inventory.filter(i => i.unresolved), operations: [...new Set(inventory.map(i => i.operation))].filter(Boolean) }, null, 2));
