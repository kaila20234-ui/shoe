import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValidModelUrl } from './modelUrl.js';

test('model URL validation accepts uploaded models and explicitly allowed HTTPS hosts', () => {
  assert.equal(
    isValidModelUrl('/uploads/models/123e4567-e89b-12d3-a456-426614174000.glb'),
    true,
  );
  assert.equal(isValidModelUrl('https://cdn.example/shoe.glb?signature=abc', ['cdn.example']), true);
  assert.equal(isValidModelUrl('https://cdn.example/shoe.gltf', ['cdn.example']), true);
});

test('model URL validation rejects unknown hosts and malformed or unsafe URLs', () => {
  for (const value of [
    'https://other.example/shoe.glb',
    'http://cdn.example/shoe.glb',
    'https://user:pass@cdn.example/shoe.glb',
    'https://cdn.example:8443/shoe.glb',
    'https://cdn.example/shoe.obj',
    'https://cdn.example/shoe?file=shoe.glb',
    'not-a-url',
  ]) {
    assert.equal(isValidModelUrl(value, ['cdn.example']), false, value);
  }
  assert.equal(isValidModelUrl('https://store.example/shoe.glb'), false);
});
