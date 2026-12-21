import React from 'react';
import { B, Badge, Button, Card, Empty, Loading, Muted, Notice, Row, Screen, fmtDate, money, request, useLoad } from '@kosonsoy/shared';
import { useStore } from '../../store';
type H = { id: number; orderId: string; status: string; offeredAt: string; finishedAt: string | null; earning: number; rejectReason: string | null; address: string; total: number };
const ST: Record<string, ['ok' | 'bad' | 'mute', string]> = { delivered: ['ok', 'Yetkazildi'], rejected: ['bad', 'Rad etildi'], cancelled: ['mute', 'Bekor qilindi'] };
export default function History() {
  const { auth, job } = useStore(), q = useLoad(async () => request<H[]>('/api/courier/history', { token: await auth.token() }), [job?.assignment?.id]);
  return <Screen tab title="Tarix" onRefresh={q.reload}>{q.error ? <Notice tone="bad" text={q.error}><Button small title="Qayta urinish" onPress={q.reload} /></Notice> : !q.data ? <Loading /> : !q.data.length ? <Empty icon="receipt-outline" title="Tarix bo‘sh" /> :
    q.data.map(h => <Card key={h.id}><Row style={{ justifyContent: 'space-between' }}><B>{h.orderId}</B><Badge text={ST[h.status]?.[1] ?? h.status} tone={ST[h.status]?.[0] ?? 'info'} /></Row><Muted>{h.address}</Muted>{h.rejectReason ? <Muted>Sabab: {h.rejectReason}</Muted> : null}<Row style={{ justifyContent: 'space-between' }}><Muted>{fmtDate(h.finishedAt || h.offeredAt)}</Muted>{h.status === 'delivered' ? <B style={{ color: '#087443' }}>+{money(h.earning)}</B> : null}</Row></Card>)}</Screen>;
}
