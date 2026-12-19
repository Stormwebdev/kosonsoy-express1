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

export default defineConfig(({ mode }) => (assertPublicSupabaseKey(mode), {
  plugins: [react()],
  server: { host: '0.0.0.0', proxy: { '/api': 'http://localhost:4000' } },
  build: {
    rollupOptions: {
      input: { main: resolve(import.meta.dirname, 'index.html'), admin: resolve(import.meta.dirname, 'admin.html'), courier: resolve(import.meta.dirname, 'courier/index.html') },
    },
  },
}));
