import { api } from '../api/client';

interface CloudinaryUploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  publicId: string;
  resourceType: 'image' | 'raw';
}

export function uploadCloudinaryAsset(
  file: File,
  signPath: string,
  completePath: string,
  onProgress?: (percentage: number) => void,
): Promise<string> {
  return api.post<CloudinaryUploadSignature>(signPath).then(({ data: signature }) => (
    new Promise<string>((resolve, reject) => {
      const body = new FormData();
      body.append('file', file);
      body.append('api_key', signature.apiKey);
      body.append('timestamp', String(signature.timestamp));
      body.append('public_id', signature.publicId);
      body.append('signature', signature.signature);

      const request = new XMLHttpRequest();
      request.open(
        'POST',
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/${signature.resourceType}/upload`,
      );
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      };
      request.onerror = () => reject(new Error('Unable to reach Cloudinary.'));
      request.onabort = () => reject(new Error('Cloudinary upload was cancelled.'));
      request.onload = () => {
        if (request.status >= 200 && request.status < 300) {
          resolve(signature.publicId);
          return;
        }
        reject(new Error(`Cloudinary upload failed (HTTP ${request.status}).`));
      };
      request.send(body);
    })
  )).then(async (publicId) => {
    const { data } = await api.post<{ url: string }>(completePath, { publicId });
    return data.url;
  });
}
