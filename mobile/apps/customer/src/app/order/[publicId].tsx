import React, { useCallback, useRef, useState } from 'react';
import { Linking, StyleSheet, Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Badge, Button, C, Card, EN_ROUTE, ErrorText, FINAL, H1, H2, Line, Loading, MapView, Muted, Notice, Row, Screen, Timeline, VEHICLES, distanceM, errorText, fmtDist, fmtTime, money, playAlert, request, statusTone, toast, usePoll, type MapMarker, type Order } from '@kosonsoy/shared';
import { useStore } from '../../store';

export default function OrderScreen() {
  const { publicId, new: isNew } = useLocalSearchParams<{ publicId: string; new?: string }>(), { auth } = useStore();
  const [o, setO] = useState<Order | null>(null), [err, setErr] = useState(''), prev = useRef<string | null>(null);
  const load = useCallback(async () => {
    try {
      const d = await request<Order>(`/api/orders/${publicId}`);
      // Mehmonga xabar serverdan kelmaydi — holat o'zgarsa shu yerda signal beriladi
      if (prev.current && prev.current !== d.status && !auth.userId) { playAlert(); toast(`${d.id}: ${d.status}`); }
      prev.current = d.status; setO(d); setErr('');
    } catch (e) { setErr(errorText(e)); }
  }, [publicId, auth.userId]);
  const enRoute = Boolean(o && EN_ROUTE.has(o.status));
  usePoll(load, enRoute ? 5000 : 12_000, !o || !FINAL.has(o.status));
  if (!o) return <Screen back title="Buyurtma" onRefresh={load}>{err ? <Notice tone="bad" text={err}><Button small title="Qayta urinish" onPress={load} /></Notice> : <Loading />}</Screen>;
  const pos = enRoute ? o.courierLocation : null, stale = pos ? Date.now() - new Date(pos.at).getTime() > 120_000 : false;
  const d = pos && o.location ? distanceM(pos, o.location) : null, marks: MapMarker[] = [];
  if (o.location) marks.push({ id: 'home', kind: 'home', ...o.location });
  if (pos) marks.push({ id: 'courier', kind: 'courier', lat: pos.lat, lng: pos.lng, dim: stale, label: o.courier?.firstName });
  return <Screen back title={o.id} right={<Badge text={o.status} tone={statusTone(o.status)} />} onRefresh={load}>
    {isNew ? <Notice tone="ok" text="🎉 Buyurtmangiz qabul qilindi! Holatini shu yerda kuzatib boring." /> : null}<ErrorText text={err} />
    {o.location && !FINAL.has(o.status) && <><MapView style={{ height: 270, borderRadius: 20 }} markers={marks} fitKey={pos ? 'both' : 'home'} />
      {enRoute && <Card><Row><Row style={{ flex: 1 }}><Text style={{ fontSize: 28 }}>🛵</Text><H2 style={{ flex: 1 }}>{o.courier ? `${o.courier.firstName} · ${VEHICLES[o.courier.vehicleType] ?? ''}` : 'Kuryer yo‘lda'}</H2></Row>
        {d != null && !stale && <H1 style={{ color: C.green }}>≈ {Math.max(1, Math.round(d / 1000 / 25 * 60))} daq</H1>}</Row>
        <Muted>{!pos ? 'Kuryer joylashuvi kutilmoqda…' : stale ? `Signal yo‘q — oxirgi joylashuv ${fmtTime(pos.at)} da` : `${fmtDist(d ?? 0)} qoldi · ${fmtTime(pos.at)} da yangilandi`}</Muted></Card>}</>}
    {o.deliveryPin && <Card style={s.pin}><Muted style={{ textAlign: 'center' }}>Yetkazish PIN kodi — faqat buyurtma qo‘lingizga tekkanda kuryerga ayting</Muted><Text selectable accessibilityLabel={`PIN ${o.deliveryPin}`} style={s.code}>{o.deliveryPin}</Text></Card>}
    {o.paymentStatus === 'pending' && o.payment?.url ? <Button title="Karta orqali to‘lash (Payme)" kind="yellow" onPress={() => void Linking.openURL(o.payment!.url)} /> : null}
    <Card><Timeline status={o.status} timeline={o.timeline} /></Card>
    <Card><H2>Tarkibi</H2>{o.items.map(i => <Line key={i.id} label={`${i.name} × ${i.qty}`} value={money(i.price * i.qty)} />)}<Line strong label="Jami" value={money(o.total)} /><Muted>📍 {o.address}</Muted><Muted>💳 {o.paymentMethod === 'payme' ? 'Karta (Payme)' : 'Naqd pul (kuryerga)'}</Muted></Card>
  </Screen>;
}
const s = StyleSheet.create({ pin: { borderStyle: 'dashed', borderWidth: 2, borderColor: C.yellow, backgroundColor: '#fffdf3', alignItems: 'center' }, code: { fontSize: 36, letterSpacing: 10, fontWeight: '900', color: C.green, marginLeft: 10 } });
