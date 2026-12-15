import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { buildApp } from '../../src/app.js';

test('GET /api-docs returns the OpenAPI document as JSON', async () => {
  const res = await buildApp().inject('/api-docs');
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().openapi, '3.1.0');
});

test('GET /api-docs returns YAML when asked', async () => {
  const res = await buildApp().inject({ url: '/api-docs', headers: { accept: 'application/yaml' } });
  assert.match(res.headers['content-type'], /application\/yaml/);
  assert.match(res.body, /^openapi: 3\.1\.0/);
});

test('operations not implemented yet are marked planned, and implemented ones are not', async () => {
  const app = buildApp({ db: {}, verifyToken: async () => ({}) });
  await app.ready();
  for (const [path, item] of Object.entries(app.swagger().paths)) {
    for (const [method, op] of Object.entries(item)) {
      if (method === 'parameters') continue;
      const planned = op['x-status'] === 'planned';
      const served = app.hasRoute({ method: method.toUpperCase(), url: path.replace(/\{(\w+)\}/g, ':$1') });
      assert.equal(served, !planned, `${method.toUpperCase()} ${path} is ${planned ? 'planned but served' : 'documented but not served'}`);
    }
  }
});

// An unquoted comma in YAML flow style silently splits a string into a null key
test('the OpenAPI document has no accidental null keys', () => {
  const found = [];
  const walk = (value, path, inExample) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      const example = inExample || ['example', 'examples', 'default'].includes(key);
      if (child === null && !example) found.push(`${path}.${key}`);
      walk(child, `${path}.${key}`, example);
    }
  };
  walk(parse(readFileSync(new URL('../../src/api/openapi.yaml', import.meta.url), 'utf8')), '', false);
  assert.deepEqual(found, []);
});
