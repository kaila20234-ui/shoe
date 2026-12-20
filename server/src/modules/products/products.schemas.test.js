import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../../config/env.js';
import { productIdSchema, productInputSchema, productPatchSchema, productQuerySchema } from './products.schemas.js';

const product = {
  name: 'Test shoe',
  description: 'A sample shoe',
  brand: 'Test',
  audience: 'men',
  type: 'sneakers',
  price: 12500,
  images: ['https://example.com/shoe.png'],
  variants: [{ sku: 'TEST-42', size: 42, color: 'Black', stock: 2 }],
};

test('product schemas permit only explicitly configured external model asset hosts', () => {
  const configuredHosts = [...config.modelUrlAllowedHosts];
  config.modelUrlAllowedHosts.splice(0, config.modelUrlAllowedHosts.length, 'cdn.example');
  try {
    for (const modelUrl of [
      'https://cdn.example/shoe.glb?signature=abc',
      'https://cdn.example/shoe.GLTF?download=1',
    ]) {
      assert.equal(productInputSchema.parse({ ...product, modelUrl }).modelUrl, modelUrl);
    }
    for (const modelUrl of [
      'https://other.example/shoe.glb',
      'http://cdn.example/shoe.glb',
      'https://user:pass@cdn.example/shoe.glb',
      'https://cdn.example:8443/shoe.glb',
      'https://cdn.example/shoe.obj',
      'https://cdn.example/shoe?file=shoe.glb',
      'not-a-url',
    ]) {
      assert.equal(productInputSchema.safeParse({ ...product, modelUrl }).success, false, modelUrl);
    }
  } finally {
    config.modelUrlAllowedHosts.splice(0, config.modelUrlAllowedHosts.length, ...configuredHosts);
  }
});

test('product schemas reject all external model hosts when the allowlist is empty', () => {
  const configuredHosts = [...config.modelUrlAllowedHosts];
  config.modelUrlAllowedHosts.splice(0, config.modelUrlAllowedHosts.length);
  try {
    assert.equal(
      productInputSchema.safeParse({ ...product, modelUrl: 'https://store.example/shoe.glb' }).success,
      false,
    );
  } finally {
    config.modelUrlAllowedHosts.splice(0, config.modelUrlAllowedHosts.length, ...configuredHosts);
  }
});

test('product schemas allow clearing an optional model URL', () => {
  assert.equal(productPatchSchema.parse({ modelUrl: null }).modelUrl, null);
  assert.equal(productInputSchema.safeParse(product).success, true);
});

test('product schemas accept uploaded GLB model paths', () => {
  const modelUrl = '/uploads/models/123e4567-e89b-12d3-a456-426614174000.glb';
  assert.equal(productInputSchema.parse({ ...product, modelUrl }).modelUrl, modelUrl);
});

test('product routes validate IDs and cap free-text search fields', () => {
  assert.equal(productIdSchema.safeParse({ id: '507f1f77bcf86cd799439011' }).success, true);
  assert.equal(productIdSchema.safeParse({ id: 'mens-running-shoe' }).success, true);
  assert.equal(productIdSchema.safeParse({ id: 'invalid/product' }).success, false);
  assert.equal(productQuerySchema.safeParse({ q: 'x'.repeat(120) }).success, true);
  assert.equal(productQuerySchema.safeParse({ q: 'x'.repeat(121) }).success, false);
  assert.equal(productInputSchema.safeParse({ ...product, description: 'x'.repeat(5001) }).success, false);
});
