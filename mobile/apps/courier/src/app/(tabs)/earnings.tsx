import React from 'react';
import { Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { B, Button, C, Card, H1, H2, Loading, Muted, Notice, Row, Screen, fmtDate, money, request, useLoad } from '@kosonsoy/shared';
import { useStore } from '../../store';
type P = { count: number; earning: number };
type S = { today: P; week: P; month: P; total: P; rejected: number; currentFee: number; payoutsEnabled: boolean; paid: number; pending: number; payouts: { id: number; amount: number; note: string | null; paidAt: string }[] };
export default function Earnings() {
  const { auth, job } = useStore(), q = useLoad(async () => request<S>('/api/courier/stats', { token: await auth.token() }), [job?.assignment?.id]), s = q.data;
  return <Screen tab title="Daromad" onRefresh={q.reload}>{q.error ? <Notice tone="bad" text={q.error}><Button small title="Qayta urinish" onPress={q.reload} /></Notice> : !s ? <Loading /> : <>
    <LinearGradient colors={[C.deep, C.green]} style={{ borderRadius: 24, padding: 20, gap: 6 }}><Text style={{ color: '#d5e8dd' }}>Kutilayotgan to‘lov</Text><H1 style={{ color: C.yellow, fontSize: 32 }}>{money(s.pending)}</H1><Text style={{ color: '#d5e8dd' }}>To‘langan: {money(s.paid)}</Text></LinearGradient>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -5 }}>{([['Bugun', s.today], ['7 kun', s.week], ['30 kun', s.month], ['Jami', s.total]] as [string, P][]).map(([l, v]) => <View key={l} style={{ width: '50%', padding: 5 }}><Card><Muted>{l}</Muted><H2 style={{ color: C.green }}>{money(v.earning)}</H2><Muted>{v.count} ta yetkazish</Muted></Card></View>)}</View>
    <Card><Muted>Har bir yetkazish uchun hozirgi to‘lov</Muted><B>{money(s.currentFee)}</B><Muted>Daromad faqat PIN bilan tasdiqlangan buyurtmalar uchun yoziladi. Rad etilganlar: {s.rejected}</Muted></Card>
    <Card><H2>To‘lovlar tarixi</H2>{!s.payouts.length ? <Muted>Hali to‘lov qayd etilmagan.</Muted> : s.payouts.map(p => <Row key={p.id} style={{ justifyContent: 'space-between', paddingVertical: 5 }}><View style={{ flex: 1 }}><B>{money(p.amount)}</B>{p.note ? <Muted>{p.note}</Muted> : null}</View><Muted>{fmtDate(p.paidAt)}</Muted></Row>)}</Card></>}</Screen>;
}
