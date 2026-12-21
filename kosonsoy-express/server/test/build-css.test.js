// Regressiya: yig'ilgan CSS eski Android brauzerlari (Chrome/WebView < 104) tushunadigan media query ishlatishi shart.
// "@media (width <= 1023px)" sintaksisini ular tashlab yuboradi va telefonda desktop ko'rinishi chiqadi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'vite';

test('build: mobil media query‘lar eski brauzerlarga mos (max-width), hech biri yo‘qolmagan', async () => {
  const root = path.resolve(import.meta.dirname, '..', '..');
  const res = await build({ root, logLevel: 'silent', build: { write: false } });
  const css = [res].flat().flatMap(r => r.output).filter(f => f.fileName.endsWith('.css')).map(f => String(f.source)).join('\n');
  const media = css.match(/@media[^{]*/g) || [];
  assert.ok(media.some(m => /max-width:\s*1023px/.test(m)), 'mobil layout qoidasi bor');
  assert.deepEqual(media.filter(m => /[<>]/.test(m)), []);
});
