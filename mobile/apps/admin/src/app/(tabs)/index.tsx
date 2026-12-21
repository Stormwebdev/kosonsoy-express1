import React, { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { ALL_STATUSES, B, Badge, Button, Card, Chips, Empty, H2, Input, Loading, Muted, Notice, Row, Screen, errorText, fmtDate, money, statusTone, usePoll, type AdminOrder } from '@kosonsoy/shared';
import { useStore } from '../../store';

export default function Orders() {
  const { call, version, connected, isNew } = useStore();
  const [st, setSt] = useState(''), [q, setQ] = useState(''), [list, setList] = useState<AdminOrder[] | null>(null), [err, setErr] = useState('');
  const load = useCallback(async () => {
    const p = [st && 'status=' + encodeURIComponent(st), q.trim() && 'q=' + encodeURIComponent(q.trim())].filter(Boolean).join('&');
    try { setList(await call<AdminOrder[]>('/api/admin/orders?' + p)); setErr(''); } catch (e) { setErr(errorText(e)); }
  }, [call, st, q]);
  usePoll(load, 30_000);
  useEffect(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [version, load]); // eslint-disable-line react-hooks/exhaustive-deps
  const sorted = [...(list ?? [])].sort((a, b) => Number(isNew(b)) - Number(isNew(a)) || +new Date(b.createdAt) - +new Date(a.createdAt));
  return <Screen tab title="Buyurtmalar" sub={connected ? '🟢 Real vaqt ulangan' : '🟡 Qayta ulanmoqda…'} onRefresh={load}>
    <Input placeholder="Raqam, telefon, ism yoki manzil" value={q} onChangeText={setQ} autoCorrect={false} />
    <Chips items={[['', 'Barchasi'], ...ALL_STATUSES.map(s => [s, s] as [string, string])]} value={st} onChange={setSt} />
    {err ? <Notice tone="bad" text={err}><Button small title="Qayta urinish" onPress={load} /></Notice> : null}
    {!list ? err ? null : <Loading /> : !sorted.length ? <Empty icon="receipt-outline" title="Buyurtma topilmadi" /> : sorted.map(o =>
      <Card key={o.id} label={o.id} style={isNew(o) ? { borderColor: '#e5484d', borderWidth: 2, backgroundColor: '#fff8f7' } : undefined} onPress={() => router.push(`/order/${o.id}`)}>
        <Row style={{ justifyContent: 'space-between' }}><Row><H2>{o.id}</H2>{isNew(o) && <Badge text="YANGI" tone="bad" />}</Row><Badge text={o.status} tone={statusTone(o.status)} /></Row>
        <Muted lines={1}>👤 {o.customerName} · {o.phone}</Muted><Muted lines={2}>📍 {o.address}</Muted>{o.courierName ? <Muted>🛵 {o.courierName}</Muted> : null}
        <Row style={{ justifyContent: 'space-between' }}><Muted>{fmtDate(o.createdAt)}</Muted><B>{money(o.total)}</B></Row></Card>)}</Screen>;
}
