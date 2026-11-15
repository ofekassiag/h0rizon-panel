// Generates src/lib/api/schema.d.ts from the live Calagopus OpenAPI spec.
// Calagopus 1.2.9 emits a few dangling $refs (e.g. AdminApiServer.status.oneOf[1]);
// we replace unresolvable refs with {} (unknown) and report them, instead of hand-editing types.
import { writeFileSync } from 'node:fs';
import openapiTS, { astToString } from 'openapi-typescript';

const url = process.env.CALAGOPUS_URL ?? 'http://127.0.0.1:8000';
const spec = await (await fetch(`${url}/openapi.json`)).json();

const resolve = (ref) =>
  ref.startsWith('#/')
    ? ref
        .slice(2)
        .split('/')
        .reduce((o, k) => o?.[k.replaceAll('~1', '/').replaceAll('~0', '~')], spec)
    : undefined;

const broken = new Set();
const walk = (node) => {
  if (Array.isArray(node)) return node.forEach(walk);
  if (!node || typeof node !== 'object') return;
  if (typeof node.$ref === 'string' && resolve(node.$ref) === undefined) {
    broken.add(node.$ref);
    delete node.$ref;
  }
  Object.values(node).forEach(walk);
};
walk(spec);

const ast = await openapiTS(spec);
const header = `// AUTO-GENERATED from ${url}/openapi.json (Calagopus ${spec.info?.version ?? '?'}) — do not edit. Run \`npm run gen:api\`.\n`;
writeFileSync(new URL('../src/api/schema.d.ts', import.meta.url), header + astToString(ast));
console.log(
  `schema.d.ts written; ${Object.keys(spec.paths).length} paths; ${broken.size} dangling $ref(s) replaced:`,
  [...broken],
);
