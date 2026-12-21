import React, { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  B, Badge, Button, Card, Confirm, FINAL, H2, Line, Loading, MapView, Muted, Notice, P, Row, Screen, Sheet, VEHICLES, errorText, fmtDate, money, statusTone, toast, usePoll,
  type AdminOrderDetail, type Courier, type MapMarker,
} from '@kosonsoy/shared';
import { useStore } from '../../store';

const EV: Record<string, string> = {
  courier_assigned: 'Kuryerga biriktirildi', courier_accepted: 'Kuryer qabul qildi', courier_rejected: 'Kuryer rad etdi', assignment_cancelled: 'Biriktirish bekor qilindi', pin_failed: 'Noto‘g‘ri PIN',
  pin_reset: 'PIN urinishlari tiklandi', delivered: 'Yetkazildi (PIN tasdiqlandi)', payment_paid: 'To‘lov qabul qilindi', payment_cancelled: 'To‘lov bekor qilindi',
};
const WHO: Record<string, string> = { admin: 'admin', admin_key: 'admin (kalit)', courier: 'kuryer', system: 'tizim', customer: 'mijoz' };

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>(), { call, version, markSeen, setPick } = useStore();
  const [o, setO] = useState<AdminOrderDetail | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ text: string; run: () => void; danger?: boolean } | null>(null), [choose, setChoose] = useState<Courier[] | null>(null);
  const load = useCallback(async () => { try { setO(await call<AdminOrderDetail>(`/api/admin/orders/${id}`)); setErr(''); } catch (e) { setErr(errorText(e)); } }, [call, id]);
  usePoll(load, 10_000);
  useEffect(() => { if (version) void load(); }, [version, load]);
  useEffect(() => { if (id) markSeen(id); }, [id, markSeen]);
  if (!o) return <Screen back title={id || 'Buyurtma'}>{err ? <Notice tone="bad" text={err}><Button small title="Qayta urinish" onPress={load} /></Notice> : <Loading />}</Screen>;

  const act = async (path: string, body: object, ok: string, method = 'POST') => {
    setBusy(true);
    try { await call(`/api/admin/orders/${o.id}${path}`, { method, body }); toast(ok); setChoose(null); } catch (e) { toast(errorText(e)); } finally { await load(); setBusy(false); }
  };
  const status = (s: string) => void act('', { status: s }, s, 'PATCH');
  const active = o.assignments.find(a => a.status === 'offered' || a.status === 'accepted'), early = o.status === 'Qabul qilindi' || o.status === 'Tayyorlanmoqda';
  const canAssign = early && !active && !['pending', 'failed'].includes(o.paymentStatus);
  const marks: MapMarker[] = [];
  if (o.location) marks.push({ id: 'h', kind: 'home', ...o.location });
  if (o.courierLocation) marks.push({ id: 'c', kind: 'courier', lat: o.courierLocation.lat, lng: o.courierLocation.lng });
  const openList = async () => {
    try { setChoose((await call<Courier[]>('/api/admin/couriers?status=approved')).sort((a, b) => Number(Boolean(a.activeOrderId)) - Number(Boolean(b.activeOrderId)) || Number(b.isOnline) - Number(a.isOnline))); }
    catch (e) { toast(errorText(e)); }
  };
  return <Screen back title={o.id} sub={fmtDate(o.createdAt)} right={<Badge text={o.status} tone={statusTone(o.status)} />} onRefresh={load}>
    {marks.length ? <MapView style={{ height: 220, borderRadius: 20 }} markers={marks} fitKey={String(marks.length)} /> : <Muted>Bu buyurtmada xarita nuqtasi yo‘q.</Muted>}
    {!FINAL.has(o.status) && <Card><H2>Amallar</H2>
      {o.status === 'Qabul qilindi' && <Button title="Tayyorlashni boshlash" icon="restaurant" busy={busy} onPress={() => status('Tayyorlanmoqda')} />}
      {canAssign && <Row><Button grow title="Xaritadan" icon="map" kind="yellow" disabled={busy || !o.location} onPress={() => { setPick(o.id); router.navigate('/map'); }} /><Button grow title="Ro‘yxatdan" icon="list" kind="ghost" disabled={busy} onPress={() => void openList()} /></Row>}
      {o.paymentStatus === 'pending' && <Muted>To‘lov kutilmoqda — biriktirish to‘lovdan keyin.</Muted>}
      {active && <><P>Kuryer: <B>{active.courierName}</B> ({active.status === 'offered' ? 'javob kutilmoqda' : 'qabul qilgan'})</P>
        <Button title="Kuryerdan olish" kind="ghost" disabled={busy} onPress={() => setAsk({ text: 'Buyurtma kuryerdan olib qo‘yilsinmi?', run: () => void act('/unassign', {}, 'Kuryerdan olindi') })} /></>}
      {o.pinAttempts > 0 && active && <Button title={`PIN urinishlarini tiklash (${o.pinAttempts})`} kind="ghost" onPress={() => void act('/reset-pin', {}, 'Tiklandi')} />}
      {o.status === 'Tayyorlanmoqda' && !active && <Button title="“Qabul qilindi”ga qaytarish" kind="ghost" disabled={busy} onPress={() => status('Qabul qilindi')} />}
      {!active && (early || o.status === 'Kuryerga topshirildi') && <Button title="Qo‘lda yetkazildi" kind="ghost" disabled={busy} onPress={() => setAsk({ text: 'Kuryersiz yetkazilgan deb belgilansinmi?', run: () => status('Yetkazildi') })} />}
      <Button title="Buyurtmani bekor qilish" kind="danger" disabled={busy} onPress={() => setAsk({ danger: true, text: `${o.id} bekor qilinsinmi? Buni ortga qaytarib bo‘lmaydi.`, run: () => status('Bekor qilindi') })} /></Card>}
    <Card><Row><H2 style={{ flex: 1 }}>{o.customerName}</H2><Button small icon="call" title="Qo‘ng‘iroq" onPress={() => void Linking.openURL(`tel:${o.phone}`)} /></Row>
      <Muted>{o.phone}</Muted><P>📍 {o.address}</P>{o.note ? <Muted>📝 {o.note}</Muted> : null}</Card>
    <Card><H2>Tarkibi</H2>{o.items.map(i => <Line key={i.id} label={`${i.name} × ${i.qty}`} value={money(i.price * i.qty)} />)}<Line strong label={o.paymentMethod === 'payme' ? `Payme · ${o.paymentStatus}` : 'Naqd pul'} value={money(o.total)} /></Card>
    <Card><H2>Tarix</H2>{o.events.length ? o.events.map(e => <Muted key={e.id}>{fmtDate(e.createdAt)} · {e.event === 'status_changed' ? `${e.fromStatus || ''} → ${e.toStatus}` : EV[e.event] || e.event}{e.event === 'courier_rejected' && e.meta?.reason ? `: ${e.meta.reason}` : ''} ({WHO[e.actorType] ?? e.actorType})</Muted>) : <Muted>Yozuvlar yo‘q</Muted>}</Card>
    <Confirm open={Boolean(ask)} text={ask?.text ?? ''} danger={ask?.danger} onClose={() => setAsk(null)} onYes={() => ask?.run()} />
    <Sheet open={Boolean(choose)} onClose={() => setChoose(null)} title="Kuryerni tanlang">{choose?.length === 0 && <Muted>Tasdiqlangan kuryer yo‘q.</Muted>}
      {choose?.map(c => <Card key={c.id} label={`${c.firstName} ${c.lastName}`} onPress={c.activeOrderId || busy ? undefined : () => void act('/assign', { courierId: c.id }, `${c.firstName}ga biriktirildi`)}>
        <Row><B style={{ flex: 1 }}>{c.firstName} {c.lastName}</B><Badge text={c.activeOrderId ? `Band · ${c.activeOrderId}` : c.isOnline ? 'Bo‘sh, online' : 'Offline'} tone={c.activeOrderId ? 'warn' : c.isOnline ? 'ok' : 'mute'} /></Row><Muted>{VEHICLES[c.vehicleType]} · {c.phone}</Muted></Card>)}</Sheet></Screen>;
}
