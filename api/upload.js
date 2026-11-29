import { randomUUID } from 'node:crypto';
import { route } from './_lib/http.js';
import { HttpError } from './_lib/model.js';

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export default route({
  async POST({ body }) {
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl || ''));
    if (!match) throw new HttpError(400, 'Envie uma imagem JPG, PNG ou WebP.');
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 3_000_000) throw new HttpError(413, 'Imagem acima de 3 MB.');
    if (!process.env.BLOB_READ_WRITE_TOKEN) return { ok: true, url: body.dataUrl, storage: 'inline' };
    const { put } = await import('@vercel/blob');
    const folder = body.kind === 'logo' ? 'logos' : 'fotos';
    const blob = await put(`${folder}/${randomUUID()}.${TYPES[match[1]]}`, buffer, { access: 'public', contentType: match[1], addRandomSuffix: false });
    return { ok: true, url: blob.url, storage: 'blob' };
  },
});
