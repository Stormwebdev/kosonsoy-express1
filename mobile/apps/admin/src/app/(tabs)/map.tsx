// Jonli xarita: kuryerlar va faol buyurtmalar; kuryerni bosib, buyurtmaga biriktirish.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import {
  Avatar, B, Badge, Button, C, Card, Chips, H2, MapView, Muted, Notice, Row, Screen, Sheet, VEHICLES, ago, distanceM, errorText, fmtDist, money, statusTone, toast, usePoll,
  type LiveCourier, type LiveOrder, type MapMarker,
} from '@kosonsoy/shared';
import { useStore } from '../../store';

const GPS: Record<LiveCourier['gpsState'], string> = { active: '🟢 Joylashuv faol', no_signal: '🟡 GPS signali yo‘q', off: '⚪ GPS o‘chirilgan', denied: '⛔ GPS’ga ruxsat berilmagan', unavailable: '⛔ Qurilma GPS’ni qo‘llamaydi' };
type Row0 = LiveCourier & { at: number };
type Data = { orders: LiveOrder[]; couriers: Row0[] };

export default function LiveMap() {
  const { call, version, connected, onCourier, pick, setPick } = useStore();
  const [raw, setRaw] = useState<Data | null>(null), [now, setNow] = useState(Date.now()), [err, setErr] = useState('');
  const [cid, setCid] = useState<string | null>(null), [oid, setOid] = useState<string | null>(null), [busy, setBusy] = useState(false), [show, setShow] = useState<'all' | 'free' | 'busy'>('all');
  const load = useCallback(async () => {
    try { const d = await call<{ orders: LiveOrder[]; couriers: LiveCourier[] }>('/api/admin/live'), at = Date.now(); setNow(at); setRaw({ orders: d.orders, couriers: d.couriers.map(c => ({ ...c, at })) }); setErr(''); }
    catch (e) { setErr(errorText(e)); }
  }, [call]);
  usePoll(load, 10_000);
  useEffect(() => { if (version) void load(); }, [version, load]);
  // Kuryer nuqtasi oqim orqali darhol siljiydi
  useEffect(() => onCourier(ev => { const at = Date.now(); setNow(at); setRaw(r => r && { ...r, couriers: r.couriers.map(c => c.id !== ev.id ? c : { ...c, isOnline: ev.isOnline ?? c.isOnline, gpsState: ev.gpsState ?? c.gpsState, ...(ev.location ? { location: ev.location, gpsAgeSec: 0, at } : {}) }) }); }), [onCourier]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);
  const couriers = useMemo(() => (raw?.couriers ?? []).map(c => {
    const age = c.gpsAgeSec == null ? null : c.gpsAgeSec + Math.max(0, Math.round((now - c.at) / 1000)), old = age == null || age > 120;
    const gpsState = c.gpsState === 'active' && old ? 'no_signal' as const : c.gpsState;
    return { ...c, gpsAgeSec: age, gpsState, gpsStale: gpsState !== 'active' };
  }), [raw, now]);

  const orders = raw?.orders ?? [], order = orders.find(o => o.id === pick) ?? null, waiting = orders.filter(o => !o.courierId && ['Qabul qilindi', 'Tayyorlanmoqda'].includes(o.status));
  useEffect(() => { if (pick && raw && !order) { toast(`${pick} xaritada yo‘q (3 kundan eski yoki yakunlangan)`); setPick(null); } }, [pick, raw, order, setPick]);
  const dist = (c: LiveCourier) => order?.location && c.location ? distanceM(order.location, c.location) : null;
  // Eng yaqin: bo'sh + online + GPS yangi bo'lganlar masofa bo'yicha; qolganlari pastda
  const free = couriers.filter(c => !c.busy).sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || Number(a.gpsStale) - Number(b.gpsStale) || (dist(a) ?? 1e9) - (dist(b) ?? 1e9));
  const nearest = free[0]?.isOnline && !free[0].gpsStale && dist(free[0]) != null ? free[0].id : null;
  const assign = async (c: LiveCourier, orderId: string) => {
    setBusy(true);
    try { await call(`/api/admin/orders/${orderId}/assign`, { method: 'POST', body: { courierId: c.id } }); toast(`${orderId} → ${c.name}`); setPick(null); setCid(null); }
    catch (e) { toast(errorText(e)); } finally { await load(); setBusy(false); }
  };
  const visible = couriers.filter(c => show === 'all' || (show === 'busy' ? c.busy : !c.busy && c.isOnline));
  const markers: MapMarker[] = [
    ...orders.filter(o => o.location).map(o => ({ id: 'o' + o.id, kind: (!o.courierId && o.status === 'Qabul qilindi' ? 'orderNew' : 'order') as 'order', selected: o.id === pick, ...o.location! })),
    ...visible.filter(c => c.location).map(c => ({ id: 'c' + c.id, kind: (c.busy ? 'busy' : c.isOnline ? 'free' : 'offline') as 'free', dim: c.gpsStale, label: c.name.split(' ')[0], lat: c.location!.lat, lng: c.location!.lng })),
  ];
  const fit = order?.location ? [order.location, ...free.filter(c => c.isOnline && c.location && !c.gpsStale).slice(0, 5).map(c => c.location!)] : undefined;
  const c = couriers.find(x => x.id === cid) ?? null, o = orders.find(x => x.id === oid) ?? null;
  return <Screen tab scroll={false} title="Jonli xarita" sub={`${connected ? '🟢 real vaqt' : '🟡 har 10 s'} · GPS faol ${couriers.filter(x => x.gpsState === 'active').length} / online ${couriers.filter(x => x.isOnline).length}`}>
    <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 8 }}><Chips items={[['all', 'Barcha kuryerlar'], ['free', '🟢 Bo‘sh'], ['busy', '🟡 Band']]} value={show} onChange={setShow} />{err ? <Notice tone="bad" text={err} /> : null}</View>
    <MapView style={{ flex: 1.25 }} markers={markers} fitKey={order ? order.id : raw ? 'all' : 'none'} fit={fit} onMarker={id => { if (id[0] === 'c') setCid(id.slice(1)); else setOid(id.slice(1)); }} />
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 10 }}>
      {order ? <><Card style={{ backgroundColor: C.warnSoft }}><Row><View style={{ flex: 1 }}><B>{order.id} uchun kuryer tanlang</B><Muted lines={1}>{order.address}</Muted></View><Button small title="Bekor" kind="ghost" onPress={() => setPick(null)} /></Row></Card>
        {free.length === 0 && <Muted>Bo‘sh kuryer yo‘q.</Muted>}
        {free.map(x => <Card key={x.id}><Row><View style={{ flex: 1, gap: 3 }}><Row><B>{x.name}</B>{x.id === nearest && <Badge text="Eng yaqin" tone="ok" />}</Row><Muted>{x.isOnline ? 'online' : 'offline'} · {dist(x) != null ? fmtDist(dist(x)!) : 'masofa noma’lum'}{x.gpsStale ? ` · ${GPS[x.gpsState]}` : ''}</Muted></View><Button small title="Biriktirish" disabled={busy} onPress={() => void assign(x, order.id)} /></Row></Card>)}</>
        : <><H2>Kuryer kutmoqda ({waiting.length})</H2>{waiting.length === 0 && <Muted>Hammasi biriktirilgan.</Muted>}
          {waiting.map(x => <Card key={x.id}><Row><View style={{ flex: 1 }}><B>{x.id}</B><Muted lines={1}>{x.address}</Muted></View><Button small title="Kuryer tanlash" kind="yellow" onPress={() => setPick(x.id)} /></Row></Card>)}
          <H2>Kuryerlar ({couriers.length})</H2>{couriers.map(x => <Card key={x.id} label={x.name} onPress={() => setCid(x.id)}><Row><B style={{ flex: 1 }}>{x.name}</B><Badge text={x.busy ? 'Band' : x.isOnline ? 'Bo‘sh' : 'Offline'} tone={x.busy ? 'warn' : x.isOnline ? 'ok' : 'mute'} /></Row>
            <Muted style={x.isOnline && x.gpsStale ? { color: C.red } : null}>{GPS[x.gpsState]}{x.location ? ` · ${ago(x.gpsAgeSec)}` : ''}</Muted></Card>)}</>}
    </ScrollView>
    <Sheet open={Boolean(c)} onClose={() => setCid(null)} title={c?.name ?? ''}>{c && <>
      <Row style={{ gap: 14 }}><Avatar uri={c.avatarUrl} size={60} /><View style={{ flex: 1, gap: 4 }}><Badge start text={c.busy ? `Band · ${c.activeOrderId}` : c.isOnline ? 'Bo‘sh, online' : 'Offline'} tone={c.busy ? 'warn' : c.isOnline ? 'ok' : 'mute'} /><Muted>{VEHICLES[c.vehicleType]} · {c.phone}</Muted><Muted>{GPS[c.gpsState]}{c.location ? ` · ${ago(c.gpsAgeSec)}` : ''}</Muted></View></Row>
      <Button title="Qo‘ng‘iroq qilish" icon="call" kind="ghost" onPress={() => void Linking.openURL(`tel:${c.phone}`)} />
      {c.busy ? <Muted>Kuryer band: yangi buyurtma joriysi tugagach beriladi.</Muted> : order ? <Button title={`${order.id} ni biriktirish${dist(c) != null ? ` · ${fmtDist(dist(c)!)}` : ''}`} kind="yellow" busy={busy} onPress={() => void assign(c, order.id)} />
        : waiting.length ? <><B>Qaysi buyurtmani beramiz?</B>{waiting.map(x => <Card key={x.id}><Row><View style={{ flex: 1 }}><B>{x.id}</B><Muted lines={1}>{x.address}</Muted></View><Button small title="Biriktirish" disabled={busy} onPress={() => void assign(c, x.id)} /></Row></Card>)}</> : <Muted>Kuryer kutayotgan buyurtma yo‘q.</Muted>}</>}</Sheet>
    <Sheet open={Boolean(o)} onClose={() => setOid(null)} title={o?.id ?? ''}>{o && <><Badge start text={o.status} tone={statusTone(o.status)} /><Muted>📍 {o.address}</Muted><H2>{money(o.total)}</H2>
      <Row>{!o.courierId && waiting.some(w => w.id === o.id) && <Button grow title="Kuryer tanlash" kind="yellow" onPress={() => { setPick(o.id); setOid(null); }} />}<Button grow title="Batafsil" onPress={() => { setOid(null); router.push(`/order/${o.id}`); }} /></Row></>}</Sheet>
  </Screen>;
}
