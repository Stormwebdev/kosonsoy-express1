// Leaflet'ni bitta HTML satriga yig'adi (ilova CDN'ga bog'liq bo'lmasligi uchun). Ishga tushirish: node packages/shared/scripts/build-map-html.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const dir = path.dirname(createRequire(import.meta.url).resolve('leaflet/package.json'));
const js = readFileSync(path.join(dir, 'dist/leaflet.js'), 'utf8').replace(/\/\/# sourceMappingURL.*/, '').replaceAll('</script', '<\\/script');
const css = readFileSync(path.join(dir, 'dist/leaflet.css'), 'utf8');
const app = readFileSync(new URL('./map-page.js', import.meta.url), 'utf8');
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>${css}
html,body,#m{height:100%;margin:0;background:#e7eadf;font-family:system-ui,Roboto,Arial}.pin{display:grid;place-items:center;box-sizing:border-box;border-radius:50%;border:3px solid #07543f;background:#fff;box-shadow:0 3px 10px #0005}
.drop{border-radius:50% 50% 50% 0;transform:rotate(-45deg);border-color:#fff}.drop>span{transform:rotate(45deg)}.lab{position:absolute;top:100%;left:50%;transform:translate(-50%,3px);white-space:nowrap;background:#fff;color:#16281f;font:700 11px system-ui;padding:2px 7px;border-radius:7px;box-shadow:0 1px 5px #0004}
.sel{outline:4px solid #ffc92899}.leaflet-control-attribution{font-size:9px}</style></head><body><div id="m"></div><script>${js}</script><script>${app}</script></body></html>`;
writeFileSync(new URL('../src/map-html.ts', import.meta.url), `// AVTOMATIK YARATILGAN (scripts/build-map-html.mjs) — qo'lda o'zgartirmang. Leaflet 1.9.4 (BSD-2-Clause).\n/* eslint-disable */\nexport const MAP_HTML: string = ${JSON.stringify(html)};\n`);
console.log('ok', html.length);
