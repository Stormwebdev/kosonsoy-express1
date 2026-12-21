import React from 'react';
import { router } from 'expo-router';
import { Badge, Button, Card, Empty, H2, Loading, Muted, Notice, Row, Screen, fmtDate, money, request, statusTone, useLoad, type Order } from '@kosonsoy/shared';
import { useStore } from '../store';
export default function Orders() {
  const { auth, guest } = useStore();
  const q = useLoad(async () => {
    const t = await auth.token().catch(() => null), mine = t ? await request<Order[]>('/api/me/orders', { token: t }) : [], known = new Set(mine.map(o => o.publicId));
    const mineToo = await Promise.all(guest.filter(id => !known.has(id)).slice(0, 15).map(id => request<Order>(`/api/orders/${id}`).catch(() => null)));
    return [...mine, ...mineToo.filter((x): x is Order => Boolean(x))].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [auth.userId, guest.length]);
  return <Screen back title="Buyurtmalarim" onRefresh={q.reload}>{q.error ? <Notice tone="bad" text={q.error}><Button small title="Qayta urinish" onPress={q.reload} /></Notice> : !q.data ? <Loading /> : !q.data.length ? <Empty icon="receipt-outline" title="Buyurtmalar yo‘q" text="Birinchi buyurtmangizni bering." action="Xaridni boshlash" onAction={() => router.navigate('/')} /> :
    q.data.map(o => <Card key={o.publicId} label={o.id} onPress={() => router.push(`/order/${o.publicId}`)}><Row style={{ justifyContent: 'space-between' }}><H2>{o.id}</H2><Badge text={o.status} tone={statusTone(o.status)} /></Row>
      <Muted lines={2}>{o.items.map(i => `${i.name} × ${i.qty}`).join(', ')}</Muted><Row style={{ justifyContent: 'space-between' }}><Muted>{fmtDate(o.createdAt)}</Muted><H2>{money(o.total)}</H2></Row></Card>)}</Screen>;
}
