import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createCloudinaryUploadSignature } from './cloudinaryUpload.js';

const savedEnvironment = {
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
};

process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
process.env.CLOUDINARY_API_KEY = 'test-key';
process.env.CLOUDINARY_API_SECRET = 'test-secret';

after(() => {
  for (const [key, value] of Object.entries(savedEnvironment)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test('Cloudinary signatures scope uploads to UUID-based app folders and resource types', () => {
  const image = createCloudinaryUploadSignature('image');
  const avatar = createCloudinaryUploadSignature('avatar');
  const model = createCloudinaryUploadSignature('model');

  assert.equal(image.cloudName, 'test-cloud');
  assert.equal(image.apiKey, 'test-key');
  assert.match(image.publicId, /^shoe-store\/products\/[0-9a-f-]{36}$/i);
  assert.equal(image.resourceType, 'image');
  assert.match(avatar.publicId, /^shoe-store\/avatars\/[0-9a-f-]{36}$/i);
  assert.equal(avatar.resourceType, 'image');
  assert.match(model.publicId, /^shoe-store\/models\/[0-9a-f-]{36}\.glb$/i);
  assert.equal(model.resourceType, 'raw');
  for (const upload of [image, avatar, model]) {
    assert.ok(Number.isInteger(upload.timestamp));
    assert.match(upload.signature, /^[0-9a-f]{40}$/i);
  }
});

test('Cloudinary signing rejects unsupported upload types', () => {
  assert.throws(() => createCloudinaryUploadSignature('video'), /Unsupported Cloudinary upload type/);
});
