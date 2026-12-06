import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import ApiError from './ApiError.js';
import { uploadsDirectory } from '../config/uploads.js';

const formatsByMimeType = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const extensionsByFormat = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
};

const uploadDirectories = {
  products: resolve(uploadsDirectory, 'products'),
  avatars: resolve(uploadsDirectory, 'avatars'),
};

function hasExpectedSignature(buffer, format) {
  if (format === 'jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (format === 'png') {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  return format === 'webp'
    && buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP';
}

async function storeValidatedImage(file, destination) {
  const format = formatsByMimeType[file.mimetype];
  if (!format || !hasExpectedSignature(file.buffer, format)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Image must be a valid JPG, PNG, or WebP');
  }

  let data;
  try {
    const image = sharp(file.buffer, { failOn: 'error', limitInputPixels: 40_000_000 });
    const metadata = await image.metadata();
    if (metadata.format !== format) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Image must be a valid JPG, PNG, or WebP');
    }
    data = await image.rotate().toFormat(format).toBuffer();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, 'VALIDATION_ERROR', 'Image must be a valid JPG, PNG, or WebP');
  }

  await mkdir(destination, { recursive: true });
  const filename = `${randomUUID()}.${extensionsByFormat[format]}`;
  const path = join(destination, filename);
  await writeFile(path, data, { flag: 'wx' });
  const fileInfo = { ...file };
  delete fileInfo.buffer;
  return { ...fileInfo, destination, filename, path, size: data.length };
}

export function createImageUpload(folder) {
  const destination = uploadDirectories[folder];
  if (!destination) throw new Error(`Unsupported image upload folder: ${folder}`);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter(_req, file, callback) {
      if (!formatsByMimeType[file.mimetype]) {
        callback(new ApiError(400, 'VALIDATION_ERROR', 'Image must be JPG, PNG, or WebP'));
        return;
      }
      callback(null, true);
    },
  });

  return {
    single(fieldName) {
      const receive = upload.single(fieldName);
      return (req, res, next) => {
        receive(req, res, (error) => {
          if (error) return next(error);
          if (!req.file) return next();
          storeValidatedImage(req.file, destination)
            .then((file) => {
              req.file = file;
              next();
            })
            .catch(next);
        });
      };
    },
  };
}
