// Ichki navigatsiya: serverdagi yo'l xizmati (OSRM), jonli joylashuv, keyingi burilish, masofa va taxminiy vaqt.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, C, H1, IconButton, MapView, Muted, Row, distanceM, errorText, fmtDist, fmtTime, progress, request, type MapMarker, type NavRoute } from '@kosonsoy/shared';
import { useStore } from '../store';
const ARROWS: Record<string, string> = { left: '⬅', right: '➡', 'slight left': '↖', 'slight right': '↗', 'sharp left': '↙', 'sharp right': '↘', uturn: '⤵' };
export default function Navigation() {
  useKeepAwake();
  const i = useSafeAreaInsets(), { auth, job, gps, enableGps } = useStore(), id = job?.assignment?.id, o = job?.order, dest = o?.location ?? null, me = gps.active ? gps.lastFix : null, { token } = auth;
  const [route, setRoute] = useState<NavRoute | null>(null), [err, setErr] = useState(''), [follow, setFollow] = useState(false), [fit, setFit] = useState(0), last = useRef({ at: 0, busy: false });
  const close = () => { if (router.canGoBack()) router.back(); else router.replace('/'); };
  useEffect(() => { if (job && !id) close(); }, [job, id]); // buyurtma tugadi yoki olib qo'yildi
  const load = useCallback(async (p: { lat: number; lng: number }) => {
    if (last.current.busy || !id) return; last.current = { at: Date.now(), busy: true };
    try { setRoute(await request<NavRoute>(`/api/courier/assignments/${id}/route?lat=${p.lat}&lng=${p.lng}`, { token: await token() })); setErr(''); setFit(n => n || 1); } catch (e) { setErr(errorText(e)); } finally { last.current.busy = false; }
  }, [id, token]);
  const pos = useMemo(() => me && route ? progress(route.geometry, me) : null, [me, route]);
  useEffect(() => { // yo'ldan chiqib ketsa — qayta hisoblanadi
    if (!me) return; const since = Date.now() - last.current.at;
    if (!route) { if (since > 5000) void load(me); return; }
    if ((route.source === 'osrm' && pos!.off > Math.max(70, me.accuracy ?? 0) && since > 12_000) || (route.source !== 'osrm' && since > 45_000)) void load(me);
  }, [me, route, pos, load]);
  const steps = useMemo(() => !route ? [] : route.steps.map(s => { const x = progress(route.geometry, s); return { ...s, along: x.total - x.remaining }; }), [route]);
  if (!o || !dest) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  const along = pos ? pos.total - pos.remaining : 0, next = steps.find(s => s.type !== 'depart' && s.along > along + 8), k = pos?.total ? pos.remaining / pos.total : 1;
  const left = route ? route.distanceM * k : null, mins = route ? Math.max(1, Math.round(route.durationS * k / 60)) : null;
  const [t1, t2] = !me ? ['Joylashuvingiz kerak', gps.error || (gps.active ? 'GPS signali kutilmoqda…' : 'Yo‘nalish uchun GPS’ni yoqing')] : distanceM(me, dest) <= 40 ? ['🏁 Manzilga yetib keldingiz', o.address]
    : next ? [`${next.type === 'arrive' ? '🏁' : ARROWS[next.modifier ?? ''] || '⬆'} ${fmtDist(next.along - along)}dan so‘ng`, next.text + (next.street ? ` · ${next.street}` : '')] : [route ? 'Manzil tomon yuring' : 'Yo‘l hisoblanmoqda…', err || o.address];
  const heading = me?.heading != null && (me.speed ?? 0) > 1 ? Math.round(me.heading / 10) * 10 : null, marks: MapMarker[] = [{ id: 'home', kind: 'home', ...dest }];
  if (me) marks.push({ id: 'me', kind: 'me', lat: me.lat, lng: me.lng, heading });
  return <View style={{ flex: 1, backgroundColor: '#fff' }}>
    <Row style={[s.top, { paddingTop: i.top + 10 }]}><View style={{ flex: 1 }}><Text style={s.t1}>{t1}</Text><Text style={s.t2}>{t2}</Text></View><IconButton name="close" label="Navigatsiyani yopish" color="#fff" bg="#ffffff26" onPress={close} /></Row>
    <View style={{ flex: 1 }}><MapView style={{ flex: 1 }} markers={marks} route={route?.geometry} dashed={route?.source === 'straight'} fitKey={`${fit}-${me ? 1 : 0}`} fit={route ? [...route.geometry.map(([lat, lng]) => ({ lat, lng })), dest] : undefined} follow={follow ? me : null} onDrag={() => setFollow(false)} />
      <View style={s.btns}><Button small title="Meni kuzat" icon="locate" kind={follow ? 'primary' : 'ghost'} disabled={!me} onPress={() => setFollow(f => !f)} /><Button small title="Butun yo‘l" icon="map-outline" kind="ghost" onPress={() => { setFollow(false); setFit(n => n + 1); }} /></View></View>
    <View style={[s.foot, { paddingBottom: i.bottom + 12 }]}>{!gps.active ? <Button title="GPS’ni yoqish" icon="locate" kind="yellow" onPress={() => void enableGps()} /> : <Row style={{ gap: 26 }}><View><H1 style={{ color: C.green }}>{left != null ? fmtDist(left) : '—'}</H1><Muted>masofa</Muted></View><View style={{ flex: 1 }}><H1 style={{ color: C.green }}>{mins ? `${mins} daq` : '—'}</H1><Muted>{mins ? `yetib borish ≈ ${fmtTime(Date.now() + mins * 60_000)}` : 'taxminiy vaqt'}</Muted></View>
      {o.customerPhone ? <IconButton name="call" label="Mijozga qo‘ng‘iroq" bg={C.soft} onPress={() => void Linking.openURL(`tel:${o.customerPhone}`)} /> : null}</Row>}
      {route?.source === 'straight' ? <Muted style={{ color: C.warn }}>Yo‘l xizmati javob bermadi: to‘g‘ri yo‘nalish va taxminiy masofa.</Muted> : null}</View></View>;
}
const s = StyleSheet.create({ top: { backgroundColor: C.green, paddingHorizontal: 16, paddingBottom: 14 }, t1: { color: '#fff', fontSize: 20, fontWeight: '800' }, t2: { color: '#dcece3', fontSize: 14, marginTop: 2 }, btns: { position: 'absolute', right: 10, bottom: 26, gap: 8 }, foot: { padding: 16, gap: 8, borderTopWidth: 1, borderColor: C.line } });
