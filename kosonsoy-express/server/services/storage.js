// Rasm yuklash: tur (magic bytes) va hajm serverda tekshiriladi, so'ng Supabase Storage'ga yoziladi.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { bad } from '../errors.js';

const TYPES = {
  'image/jpeg': { ext: 'jpg', test: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', test: b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/webp': { ext: 'webp', test: b => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
};
export const IMAGE_MIME = Object.keys(TYPES);
export const LIMITS = { avatars: 2 * 1024 * 1024, catalog: 3 * 1024 * 1024 };

/** Yuklangan faylni tekshiradi: e'lon qilingan tur = haqiqiy tur (magic bytes), hajm chegarada. */
export function validateImage(buf, contentType, bucket) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) throw bad('Rasm fayli yuborilmadi.');
  if (buf.length > LIMITS[bucket]) throw bad(`Rasm hajmi ${Math.round(LIMITS[bucket] / 1024 / 1024)} MB dan oshmasligi kerak.`);
  const t = TYPES[String(contentType || '').split(';')[0].trim()];
  if (!t || !t.test(buf)) throw bad('Faqat JPG, PNG yoki WEBP rasm yuklash mumkin.');
  return t.ext;
}

export function createStorage({ url, key }) {
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const publicUrl = (bucket, path) => `${url.replace(/\/+$/, '')}/storage/v1/object/public/${bucket}/${path}`;
  return {
    publicUrl,
    async upload(bucket, folder, buf, contentType) {
      const ext = validateImage(buf, contentType, bucket);
      const path = `${folder}/${randomUUID()}.${ext}`;
      const { error } = await client.storage.from(bucket).upload(path, buf, { contentType, upsert: false, cacheControl: '31536000' });
      if (error) throw new Error(`Storage yuklash xatosi: ${error.message}`);
      return { path, url: publicUrl(bucket, path) };
    },
    async remove(bucket, path) {
      if (!path) return;
      await client.storage.from(bucket).remove([path]).catch(() => {});
    },
  };
}
