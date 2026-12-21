// Hisobotlar, xabarlar jurnali va sozlamalar.
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { B, Badge, Button, C, Card, Chips, Confirm, ErrorText, H1, H2, Input, Line, Loading, Muted, Notice, Row, Screen, Toggle, errorText, fmtDate, isSoundOn, money, playAlert, setSoundOn, toast, useLoad } from '@kosonsoy/shared';
import { useStore } from '../../store';

type Stats = {
  totals: { orders: number; delivered: number; cancelled: number; revenue: number; avgCheck: number }; byDay: { day: string; orders: number; revenue: number }[];
  topProducts: { id: number; name: string; qty: number; revenue: number }[]; couriers: { id: string; name: string; delivered: number; rejected: number; earning: number }[];
  live: { active_orders: number; online_couriers: number; pending_couriers: number };
};
type Log = { id: number; recipientType: string; orderId: string | null; channel: string; title: string; body: string; status: string; lastError: string | null; createdAt: string };

function Reports() {
  const { call } = useStore(), [days, setDays] = useState('30'), q = useLoad(() => call<Stats>(`/api/admin/stats?days=${days}`), [days]), s = q.data;
  const max = Math.max(1, ...(s?.byDay.map(d => d.orders) ?? []));
  return <><Chips items={[['7', '7 kun'], ['30', '30 kun'], ['90', '90 kun'], ['365', '1 yil']]} value={days} onChange={setDays} />
    {q.error ? <Notice tone="bad" text={q.error}><Button small title="Qayta urinish" onPress={q.reload} /></Notice> : !s ? <Loading /> : <>
      <LinearGradient colors={[C.deep, C.green]} style={{ borderRadius: 24, padding: 20, gap: 5 }}><Text style={{ color: '#d5e8dd' }}>Tushum (yetkazilgan)</Text><H1 style={{ color: C.yellow, fontSize: 30 }}>{money(s.totals.revenue)}</H1><Text style={{ color: '#d5e8dd' }}>O‘rtacha chek: {money(s.totals.avgCheck)}</Text></LinearGradient>
      <Card><Line label="Buyurtmalar" value={String(s.totals.orders)} /><Line label="Yetkazildi" value={String(s.totals.delivered)} /><Line label="Bekor qilindi" value={String(s.totals.cancelled)} /><Line label="Hozir faol buyurtmalar" value={String(s.live.active_orders)} /><Line label="Online kuryerlar" value={String(s.live.online_couriers)} /><Line label="Tasdiq kutayotgan kuryerlar" value={String(s.live.pending_couriers)} /></Card>
      <Card><H2>Kunlar bo‘yicha buyurtmalar</H2>{s.byDay.length === 0 ? <Muted>Ma’lumot yo‘q</Muted> : <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 130, gap: 4 }}>{s.byDay.slice(-14).map(d => <View key={d.day} accessibilityLabel={`${d.day}: ${d.orders} ta buyurtma`} style={{ flex: 1, alignItems: 'center', gap: 3 }}><Muted style={{ fontSize: 10 }}>{d.orders}</Muted><View style={{ width: '100%', maxWidth: 30, height: Math.max(3, (d.orders / max) * 85), backgroundColor: C.bright, borderRadius: 5 }} /><Muted style={{ fontSize: 9 }}>{d.day.slice(8)}</Muted></View>)}</View>}</Card>
      <Card><H2>Eng ko‘p sotilgan</H2>{s.topProducts.length ? s.topProducts.map(p => <Line key={p.id} label={`${p.name} · ${p.qty} ta`} value={money(p.revenue)} />) : <Muted>Ma’lumot yo‘q</Muted>}</Card>
      <Card><H2>Kuryerlar</H2>{s.couriers.map(c => <Line key={c.id} label={`${c.name} · ${c.delivered} ta${c.rejected ? ` (rad ${c.rejected})` : ''}`} value={money(c.earning)} />)}</Card></>}</>;
}
const LOG: Record<string, ['ok' | 'bad' | 'warn' | 'mute', string]> = { sent: ['ok', 'Yuborildi'], pending: ['warn', 'Navbatda'], failed: ['bad', 'Xato'], skipped: ['mute', 'Yuborilmadi'] };
function Logs() {
  const { call } = useStore(), q = useLoad(() => call<Log[]>('/api/admin/notifications'), []);
  return q.error ? <Notice tone="bad" text={q.error} /> : !q.data ? <Loading /> : <>{q.data.slice(0, 80).map(n => <Card key={n.id} style={{ gap: 4 }}><Row><B style={{ flex: 1 }}>{n.title}</B><Badge text={LOG[n.status]?.[1] ?? n.status} tone={LOG[n.status]?.[0] ?? 'info'} /></Row><Muted>{n.body}</Muted><Muted style={{ color: C.faint }}>{fmtDate(n.createdAt)} · {({ customer: 'Mijoz', courier: 'Kuryer', admin: 'Admin' } as Record<string, string>)[n.recipientType]} · {n.channel.toUpperCase()}{n.lastError ? ` · ${n.lastError}` : ''}</Muted></Card>)}</>;
}
function Settings() {
  const { call, me, logout, push } = useStore(), q = useLoad(() => call<{ courierFee: number }>('/api/admin/settings'), []), [fee, setFee] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [out, setOut] = useState(false), [sound, setSound] = useState(isSoundOn());
  useEffect(() => { if (q.data) setFee(String(q.data.courierFee)); }, [q.data]);
  const save = async () => { setErr(''); setBusy(true); try { await call('/api/admin/settings', { method: 'PATCH', body: { courierFee: Number(fee) } }); toast('Saqlandi'); await q.reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } };
  return <><Card><Input label="Kuryerga har bir yetkazish uchun (so‘m)" value={fee} onChangeText={v => setFee(v.replace(/\D/g, ''))} keyboardType="number-pad" /><Muted>Yangi summa shundan keyin yetkaziladigan buyurtmalarga qo‘llanadi.</Muted><ErrorText text={err || q.error} /><Button title="Saqlash" busy={busy} disabled={!q.data || fee === '' || Number(fee) === q.data.courierFee} onPress={() => void save()} /></Card>
    <Card><Toggle title="Yangi buyurtma ovozi" value={sound} onChange={v => { setSound(v); void setSoundOn(v).then(() => { if (v) playAlert(); }); }} />{push === 'not_configured' && <Muted>Hozircha signal ilova ochiq turganda ishlaydi. Fon rejimi uchun push sozlanishi kerak.</Muted>}{push === 'denied' && <Muted>Bildirishnomalarga ruxsat berilmagan — telefon sozlamalarida yoqing.</Muted>}</Card>
    <Card><Muted>Kirgan hisob</Muted><B>{me?.email}</B><Button title="Chiqish" kind="ghost" icon="log-out-outline" onPress={() => setOut(true)} /></Card><Confirm open={out} onClose={() => setOut(false)} text="Admin hisobidan chiqasizmi?" yes="Chiqish" onYes={() => void logout()} /></>;
}
export default function More() {
  const [tab, setTab] = useState<'stats' | 'logs' | 'settings'>('stats');
  return <Screen tab title="Boshqaruv"><Chips items={[['stats', 'Hisobotlar'], ['logs', 'Xabarlar jurnali'], ['settings', 'Sozlamalar']]} value={tab} onChange={setTab} />{tab === 'stats' ? <Reports /> : tab === 'logs' ? <Logs /> : <Settings />}</Screen>;
}
