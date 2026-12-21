import React, { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { router } from 'expo-router';
import { B, Badge, Button, C, Card, Confirm, Empty, ErrorText, H1, H2, Input, Line, Loading, MapView, Muted, Notice, P, Row, Screen, Sheet, Toggle, errorText, fmtTime, money, request, toast, type MapMarker } from '@kosonsoy/shared';
import { useStore } from '../../store';

function GpsCard() {
  const { gps, accepted, allowed, enableGps, disableGps } = useStore(), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false);
  const on = async () => { if (gps.denied === 'blocked') { void Linking.openSettings(); return; } setBusy(true); try { await enableGps(); } finally { setBusy(false); } };
  if (gps.active) { const ok = gps.lastFix && !gps.error; return <Card style={{ backgroundColor: ok ? '#e9f7ee' : C.warnSoft }}>
    <Row><Text style={{ fontSize: 22 }}>📡</Text><View style={{ flex: 1 }}><B>{ok ? 'Joylashuv faol' : gps.lastFix ? 'Joylashuv yuborilmayapti' : 'Joylashuv aniqlanmoqda…'}{gps.lastFix?.accuracy ? ` (±${gps.lastFix.accuracy} m)` : ''}</B>
      <Muted>{gps.error || (gps.lastSentAt ? `Oxirgi yuborish: ${fmtTime(gps.lastSentAt)}` : 'Birinchi nuqta kutilmoqda')}{gps.queued ? ` · navbatda ${gps.queued}` : ''}</Muted></View><Button small kind="ghost" title="O‘chirish" onPress={() => accepted ? setAsk(true) : disableGps()} /></Row>
    <Muted>{accepted ? 'Joylashuvingizni admin, yo‘lda bo‘lganingizda esa mijoz ham ko‘radi.' : 'Oxirgi joylashuvingizni faqat admin ko‘radi. Offline bo‘lsangiz to‘xtaydi.'}</Muted>
    <Confirm open={ask} onClose={() => setAsk(false)} danger yes="O‘chirish" text="Faol buyurtma bor. GPS o‘chirilsa, admin va mijoz sizni xaritada ko‘rmaydi." onYes={disableGps} /></Card>; }
  return <Card style={{ backgroundColor: accepted || gps.denied ? C.redSoft : C.warnSoft }}><B>{gps.denied ? '⛔ Joylashuvga ruxsat berilmagan' : '⚪ GPS o‘chiq'}</B>
    <Muted>{gps.error || (allowed ? 'Admin sizga yaqin buyurtmani berishi uchun GPS’ni yoqing.' : 'GPS faqat ish paytida ishlaydi — avval online bo‘ling.')}</Muted>
    <Button title={gps.denied === 'blocked' ? 'Telefon sozlamalarini ochish' : 'GPS’ni yoqish'} icon="locate" kind="yellow" busy={busy} disabled={!allowed} onPress={on} /></Card>;
}
export default function Work() {
  const { auth, online, setOnline, job, jobError, loadJob, enableGps, gps } = useStore();
  const [busy, setBusy] = useState(''), [pinOpen, setPinOpen] = useState(false), [pin, setPin] = useState(''), [pinErr, setPinErr] = useState(''), [rej, setRej] = useState(false), [reason, setReason] = useState('');
  const a = job?.assignment, o = job?.order;
  const act = async (action: string, body?: object) => {
    setBusy(action); setPinErr('');
    try {
      const r = await request<{ status: string; earning?: number }>(`/api/courier/assignments/${a!.id}/${action}`, { method: 'POST', token: await auth.token(), body: body ?? {} });
      if (action === 'accept') void enableGps(true); // ish boshlandi — kuzatuv yoqiladi
      toast(action === 'deliver' ? `Yetkazildi! Daromad: ${money(r.earning)}` : action === 'reject' ? 'Buyurtma rad etildi' : r.status); setPinOpen(false); setRej(false); setPin(''); setReason('');
    } catch (e) { if (action === 'deliver') setPinErr(errorText(e)); else toast(errorText(e)); } finally { await loadJob(); setBusy(''); }
  };
  const me = gps.active ? gps.lastFix : null, marks: MapMarker[] = [];
  if (o?.location) marks.push({ id: 'home', kind: 'home', ...o.location }); if (me) marks.push({ id: 'me', kind: 'courier', lat: me.lat, lng: me.lng });
  const enRoute = o?.status === 'Kuryer yo‘lga chiqdi' || o?.status === 'Yetkazilmoqda';
  return <Screen tab title="Buyurtma" onRefresh={loadJob}>
    <Card><Toggle title={online ? '🟢 Ishdaman (online)' : '⚪ Dam olyapman (offline)'} hint={online ? 'Admin sizga buyurtma biriktirishi mumkin' : 'Buyurtma olish uchun yoqing'} value={online} onChange={v => void setOnline(v)} /></Card>
    <GpsCard />
    {jobError ? <Notice tone="bad" text={jobError} /> : null}
    {!job ? jobError ? null : <Loading /> : !a || !o ? <Card><Empty icon="bicycle-outline" title="Faol buyurtma yo‘q" text="Yangi buyurtma kelganda ovozli signal eshitiladi." /></Card> : <>
      <Card style={a.status === 'offered' ? { borderColor: C.yellow, borderWidth: 2 } : undefined}><Row style={{ justifyContent: 'space-between' }}><H1>{o.id}</H1><Badge text={a.status === 'offered' ? 'Yangi taklif' : o.status} tone={a.status === 'offered' ? 'warn' : 'info'} /></Row>
        <P>📍 {o.address}</P>{o.note ? <Muted>📝 {o.note}</Muted> : null}{o.items.map(i => <Line key={i.id} label={`${i.name} × ${i.qty}`} value={money(i.price * i.qty)} />)}<Line strong label={o.paymentMethod === 'payme' && o.paymentStatus === 'paid' ? 'Karta orqali to‘langan' : 'Mijozdan naqd oling'} value={money(o.total)} />
        {o.customerPhone ? <Row style={{ justifyContent: 'space-between' }}><B>👤 {o.customerName}</B><Button small icon="call" title="Qo‘ng‘iroq" onPress={() => void Linking.openURL(`tel:${o.customerPhone}`)} /></Row> : <Muted>Mijoz telefoni buyurtma qabul qilingach ko‘rinadi.</Muted>}</Card>
      {o.location && <><MapView style={{ height: 210, borderRadius: 20 }} markers={marks} fitKey={me ? 'both' : 'home'} /><Button title="Navigatsiya" icon="navigate" onPress={() => router.push('/navigation')} /></>}
      {a.status === 'offered' && <Row><Button grow title="Rad etish" kind="danger" disabled={Boolean(busy)} onPress={() => setRej(true)} /><Button grow title="Qabul qilish" kind="yellow" busy={busy === 'accept'} disabled={Boolean(busy)} onPress={() => void act('accept')} /></Row>}
      {a.status === 'accepted' && o.status === 'Kuryer qabul qildi' && <Button title="Oldim — yo‘lga chiqdim" icon="bicycle" kind="yellow" busy={busy === 'depart'} onPress={() => void act('depart')} />}
      {enRoute && <>{o.status !== 'Yetkazilmoqda' && <Button title="Manzilga yetib keldim" kind="ghost" busy={busy === 'arriving'} onPress={() => void act('arriving')} />}<Button title="PIN bilan yakunlash" icon="keypad" kind="yellow" onPress={() => { setPinErr(''); setPinOpen(true); }} /></>}</>}
    <Sheet open={pinOpen} onClose={() => setPinOpen(false)} title="Mijozdan PIN kodni so‘rang"><Input label="PIN kod" value={pin} onChangeText={v => setPin(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" autoFocus maxLength={4} style={{ fontSize: 34, letterSpacing: 16, textAlign: 'center', fontWeight: '900' }} />
      <ErrorText text={pinErr} /><Muted>Qolgan urinishlar: {o?.pinAttemptsLeft ?? 0}</Muted><Button title="Yetkazdim" kind="yellow" busy={busy === 'deliver'} disabled={pin.length !== 4} onPress={() => void act('deliver', { pin })} /></Sheet>
    <Sheet open={rej} onClose={() => setRej(false)} title="Buyurtmani rad etish"><H2>{o?.id}</H2><Input label="Sabab (ixtiyoriy)" value={reason} onChangeText={setReason} maxLength={300} /><Button title="Rad etishni tasdiqlash" kind="danger" busy={busy === 'reject'} onPress={() => void act('reject', { reason })} /></Sheet>
  </Screen>;
}
