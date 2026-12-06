import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import express from 'express';
import sharp from 'sharp';
import { uploadsDirectory } from '../config/uploads.js';
import { createImageUpload } from './imageUpload.js';
import { unlink } from 'node:fs/promises';

let server;
let origin;
const uploadedFiles = [];

before(async () => {
  const app = express();
  app.post('/upload', createImageUpload('avatars').single('image'), (req, res) => {
    res.json({ filename: req.file.filename });
  });
  app.use((error, _req, res, _next) => {
    res.status(error.status || 500).json({ message: error.message });
  });

  server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
  for (const file of uploadedFiles) {
    try {
      await unlink(file);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
});

async function uploadImage(buffer, mimeType = 'image/png') {
  const form = new FormData();
  form.append('image', new Blob([buffer], { type: mimeType }), 'upload.png');
  return fetch(`${origin}/upload`, { method: 'POST', body: form });
}

test('accepts and re-encodes a valid PNG image', async () => {
  const image = await sharp({
    create: { width: 2, height: 2, channels: 3, background: '#123456' },
  }).png().toBuffer();

  const response = await uploadImage(image);
  const { filename } = await response.json();
  const path = join(uploadsDirectory, 'avatars', filename);
  uploadedFiles.push(path);

  assert.equal(response.status, 200);
  assert.match(filename, /\.png$/);
  assert.equal((await sharp(path).metadata()).format, 'png');
});

test('rejects non-image and SVG content even when declared as PNG', async () => {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const nonImage = await uploadImage(Buffer.from('not an image'));
  const svg = await uploadImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'));
  const malformedPng = await uploadImage(pngSignature);
  const mismatchedMimeType = await uploadImage(
    await sharp({
      create: { width: 2, height: 2, channels: 3, background: '#123456' },
    }).png().toBuffer(),
    'image/jpeg',
  );

  assert.equal(nonImage.status, 400);
  assert.equal(svg.status, 400);
  assert.equal(malformedPng.status, 400);
  assert.equal(mismatchedMimeType.status, 400);
});
