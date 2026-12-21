import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Xavfsizlik: frontendga (VITE_*) faqat publishable/anon kalit berilishi mumkin.
// Secret yoki service_role kaliti aniqlansa, build to'xtatiladi — kalit brauzerga chiqib ketmasligi uchun.
function assertPublicSupabaseKey(mode) {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  for (const [name, value] of Object.entries(env)) {
    const v = String(value || '').trim();
    let jwtRole = null;
    try { jwtRole = JSON.parse(Buffer.from(v.split('.')[1] || '', 'base64url').toString()).role ?? null; } catch { /* JWT emas */ }
    if (v.startsWith('sb_secret_') || jwtRole === 'service_role') {
      throw new Error(`[xavfsizlik] ${name} da maxfiy (secret/service_role) kalit bor. Frontendga faqat publishable kalit qo'ying.`);
    }
  }
}

// Eski Android telefonlar (Chrome/WebView 80+, Telegram ichki brauzeri). Buni olib tashlamang: standart nishonda Vite
// "@media (max-width: …)" ni "@media (width <= …)" ga aylantiradi, Chrome 104 dan eski brauzerlar esa uni tushunmaydi
// va BARCHA mobil qoidalarni tashlab yuboradi (telefonda desktop sidebar ochilib qolishining sababi shu edi).
export const BROWSERS = ['chrome80', 'edge88', 'firefox78', 'safari14'];

export default defineConfig(({ mode }) => (assertPublicSupabaseKey(mode), {
  plugins: [react()],
  server: { host: '0.0.0.0', proxy: { '/api': 'http://localhost:4000' } },
  build: {
    target: BROWSERS,
    cssTarget: BROWSERS,
    rollupOptions: {
      input: { main: resolve(import.meta.dirname, 'index.html'), admin: resolve(import.meta.dirname, 'admin.html'), courier: resolve(import.meta.dirname, 'courier/index.html') },
    },
  },
}));
