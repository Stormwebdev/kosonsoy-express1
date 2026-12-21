import { test } from 'node:test';
import assert from 'node:assert/strict';
import { money, ago } from '../src/format.ts';
import { distanceM, progress } from '../src/geo.ts';

test('summa va vaqt matni', () => { assert.equal(money(1234567), '1 234 567 so‘m'); assert.equal(money(0), '0 so‘m'); assert.equal(ago(90), '2 daqiqa oldin'); });
test('masofa va yo‘l bo‘ylab siljish', () => {
  assert.ok(Math.abs(distanceM({ lat: 41.25, lng: 71.54 }, { lat: 41.26, lng: 71.54 }) - 1112) < 5);
  const g: [number, number][] = [[41.25, 71.54], [41.26, 71.54], [41.26, 71.56]];
  const a = progress(g, { lat: 41.25, lng: 71.54 }), b = progress(g, { lat: 41.26, lng: 71.55 });
  assert.ok(a.off < 1 && b.remaining < a.remaining / 2 && progress(g, { lat: 41.25, lng: 71.56 }).off > 1000);
});
