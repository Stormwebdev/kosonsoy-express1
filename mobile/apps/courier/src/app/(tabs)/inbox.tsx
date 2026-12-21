import React from 'react';
import { B, Button, C, Card, Empty, Loading, Muted, Notice, P, Screen, fmtDate, request, useLoad, type NoticeItem } from '@kosonsoy/shared';
import { useIsFocused } from 'expo-router';
import { useStore } from '../../store';
export default function Inbox() {
  const { auth } = useStore(), focused = useIsFocused();
  const q = useLoad(async () => { if (!focused) return null; const token = await auth.token(), d = await request<{ items: NoticeItem[] }>('/api/courier/notifications', { token }); void request('/api/courier/notifications/read', { method: 'POST', token }).catch(() => {}); return d.items; }, [focused]);
  return <Screen tab title="Xabarlar" onRefresh={q.reload}>{q.error ? <Notice tone="bad" text={q.error}><Button small title="Qayta urinish" onPress={q.reload} /></Notice> : !q.data ? <Loading /> : !q.data.length ? <Empty icon="notifications-outline" title="Xabarlar yo‘q" /> :
    q.data.map(n => <Card key={n.id} style={n.read ? undefined : { backgroundColor: '#fffbea', borderColor: '#f3dc92' }}><B>{n.title}</B><P>{n.body}</P><Muted style={{ color: C.faint }}>{fmtDate(n.createdAt)}</Muted></Card>)}</Screen>;
}
