import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { B, Badge, Button, C, Card, Chips, Empty, ErrorText, IconButton, Input, Loading, Muted, Notice, Row, Screen, Sheet, Toggle, errorText, request, toast, useLoad, type Address } from '@kosonsoy/shared';
import { LABELS, PointPicker } from './checkout';
import { useStore } from '../store';
type Form = Omit<Address, 'id' | 'lat' | 'lng'> & { id?: number; lat?: number; lng?: number };
export default function Addresses() {
  const { auth } = useStore(), [f, setF] = useState<Form | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const q = useLoad(async () => auth.userId ? request<Address[]>('/api/me/addresses', { token: await auth.token() }) : [], [auth.userId]);
  if (!auth.userId) return <Screen back title="Manzillarim"><Empty icon="location-outline" title="Manzillarni saqlash uchun kiring" action="Kirish" onAction={() => router.push('/login')} /></Screen>;
  const save = async () => {
    if (!f) return; if (f.lat == null) { setErr('Xaritadan nuqtani belgilang.'); return; } setErr(''); setBusy(true);
    const { id, ...b } = f;
    try { await request('/api/me/addresses' + (id ? `/${id}` : ''), { method: id ? 'PATCH' : 'POST', token: await auth.token(), body: { label: b.label, title: b.title || '', address: b.address, note: b.note, lat: b.lat, lng: b.lng, isDefault: b.isDefault } }); setF(null); toast('Manzil saqlandi'); await q.reload(); }
    catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  const del = async (id: number) => { try { await request(`/api/me/addresses/${id}`, { method: 'DELETE', token: await auth.token() }); toast('Manzil o‘chirildi'); await q.reload(); } catch (e) { toast(errorText(e)); } };
  return <Screen back title="Manzillarim" onRefresh={q.reload} footer={<Button title="Yangi manzil" icon="add" disabled={(q.data?.length ?? 0) >= 10} onPress={() => { setErr(''); setF({ label: 'home', title: '', address: '', note: '', isDefault: !q.data?.length }); }} />}>
    {q.error ? <Notice tone="bad" text={q.error} /> : !q.data ? <Loading /> : !q.data.length ? <Empty icon="location-outline" title="Saqlangan manzil yo‘q" text="Uy yoki ish manzilini saqlasangiz, buyurtma berish tezlashadi." /> :
      q.data.map(a => <Card key={a.id}><Row><View style={{ flex: 1, gap: 3 }}><Row><B>{a.title || LABELS[a.label]}</B>{a.isDefault && <Badge text="Asosiy" tone="ok" />}</Row><Muted>{a.address}</Muted></View><IconButton name="create-outline" label="Tahrirlash" onPress={() => { setErr(''); setF(a); }} /><IconButton name="trash-outline" color={C.red} label="O‘chirish" onPress={() => void del(a.id)} /></Row></Card>)}
    <Sheet open={Boolean(f)} onClose={() => setF(null)} title={f?.id ? 'Manzilni tahrirlash' : 'Yangi manzil'}>{f && <><Chips items={Object.entries(LABELS) as [Address['label'], string][]} value={f.label} onChange={label => setF({ ...f, label })} />
      <PointPicker height={200} value={f.lat != null ? { lat: f.lat, lng: f.lng! } : null} onChange={p => setF(x => x && { ...x, ...p })} /><Input label="Manzil" value={f.address} onChangeText={v => setF({ ...f, address: v })} maxLength={500} /><Input label="Nomi (ixtiyoriy)" value={f.title || ''} onChangeText={v => setF({ ...f, title: v })} maxLength={60} />
      <Input label="Mo‘ljal" value={f.note} onChangeText={v => setF({ ...f, note: v })} maxLength={500} /><Toggle title="Asosiy manzil" value={f.isDefault} onChange={v => setF({ ...f, isDefault: v })} /><ErrorText text={err} /><Button title="Saqlash" kind="yellow" busy={busy} onPress={save} /></>}</Sheet></Screen>;
}
