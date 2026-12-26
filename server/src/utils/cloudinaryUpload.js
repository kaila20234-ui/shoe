import { randomUUID } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import ApiError from './ApiError.js';

const imageFormats = new Set(['jpg', 'png', 'webp']);
const maxImageBytes = 5 * 1024 * 1024;
const maxModelBytes = 20 * 1024 * 1024;

function cloudinaryCredentials() {
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary upload credentials are not configured');
  }
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
  return { cloudName, apiKey, apiSecret };
}

export function createCloudinaryUploadSignature(kind) {
  const settings = {
    image: { folder: 'products', resourceType: 'image', extension: '' },
    avatar: { folder: 'avatars', resourceType: 'image', extension: '' },
    model: { folder: 'models', resourceType: 'raw', extension: '.glb' },
  }[kind];
  if (!settings) throw new Error(`Unsupported Cloudinary upload type: ${kind}`);

  const { cloudName, apiKey, apiSecret } = cloudinaryCredentials();
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `shoe-store/${settings.folder}/${randomUUID()}${settings.extension}`;
  const parameters = { public_id: publicId, timestamp };
  return {
    cloudName,
    apiKey,
    timestamp,
    signature: cloudinary.utils.api_sign_request(parameters, apiSecret),
    publicId,
    resourceType: settings.resourceType,
  };
}

function isCloudinaryUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'res.cloudinary.com' && !url.port;
  } catch {
    return false;
  }
}

async function getResource(publicId, resourceType, expectedFolder) {
  if (typeof publicId !== 'string' || !publicId.startsWith(`shoe-store/${expectedFolder}/`)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Uploaded asset identifier is invalid');
  }
  const { cloudName } = cloudinaryCredentials();
  const resource = await cloudinary.api.resource(publicId, { resource_type: resourceType, type: 'upload' });
  if (resource.public_id !== publicId
    || resource.resource_type !== resourceType
    || !isCloudinaryUrl(resource.secure_url)
    || !resource.secure_url.includes(`/res.cloudinary.com/${cloudName}/`)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Uploaded asset could not be verified');
  }
  return resource;
}

export async function verifyCloudinaryImage(publicId, folder = 'products') {
  if (!['products', 'avatars'].includes(folder)) {
    throw new Error(`Unsupported Cloudinary image folder: ${folder}`);
  }
  const resource = await getResource(publicId, 'image', folder);
  if (!imageFormats.has(resource.format) || resource.bytes > maxImageBytes) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Image must be a valid JPG, PNG, or WebP no larger than 5 MB');
  }
  return resource.secure_url;
}

export async function verifyCloudinaryModel(publicId) {
  const resource = await getResource(publicId, 'raw', 'models');
  if (!/\.glb$/i.test(resource.public_id) || resource.bytes < 12 || resource.bytes > maxModelBytes) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'GLB model must be valid and no larger than 20 MB');
  }

  const response = await fetch(resource.secure_url, { headers: { Range: 'bytes=0-11' } });
  if (!response.ok || !response.body) {
    throw new ApiError(502, 'STORAGE_ERROR', 'Unable to verify the uploaded GLB model');
  }
  const reader = response.body.getReader();
  let header = Buffer.alloc(0);
  try {
    while (header.length < 12) {
      const { done, value } = await reader.read();
      if (done) break;
      header = Buffer.concat([header, Buffer.from(value)]);
    }
  } finally {
    await reader.cancel();
  }

  const valid = header.length >= 12
    && header.toString('ascii', 0, 4) === 'glTF'
    && header.readUInt32LE(4) === 2
    && header.readUInt32LE(8) === resource.bytes;
  if (!valid) throw new ApiError(400, 'VALIDATION_ERROR', 'Uploaded file is not a valid GLB model');
  return resource.secure_url;
}
