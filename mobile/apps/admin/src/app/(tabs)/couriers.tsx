// Kuryerlar: tasdiqlash/bloklash, yangi kuryer, daromad va to'lovlar.
import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { Avatar, B, Badge, Button, C, Card, Chips, Confirm, Empty, ErrorText, H2, IconButton, Input, Line, Loading, Muted, Notice, Row, Screen, Sheet, VEHICLES, errorText, fmtDate, money, toast, useLoad, type Courier } from '@kosonsoy/shared';
import { useStore } from '../../store';

type Bal = { courierId: string; name: string; delivered: number; earned: number; paid: number; balance: number; lastPaidAt: string | null };
type Hist = { id: number; amount: number; note: string | null; paidAt: string };
const ST = { pending: ['Kutilmoqda', 'warn'], approved: ['Tasdiqlangan', 'ok'], blocked: ['Bloklangan', 'bad'] } as const;
const EMPTY = { firstName: '', lastName: '', phone: '', email: '', password: '', vehicleType: 'motorcycle' };

export default function Couriers() {
  const { call, version } = useStore(), [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'blocked'>('all');
  const q = useLoad(async () => { const [list, p] = await Promise.all([call<Courier[]>('/api/admin/couriers'), call<{ enabled: boolean; couriers: Bal[] }>('/api/admin/payouts')]); return { list, enabled: p.enabled, bal: new Map(p.couriers.map(b => [b.courierId, b])) }; }, [version]);
  const [open, setOpen] = useState<string | null>(null), [hist, setHist] = useState<Hist[] | null>(null), [form, setForm] = useState<typeof EMPTY | null>(null);
  const [amount, setAmount] = useState(''), [note, setNote] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [block, setBlock] = useState(false), [pay, setPay] = useState(false);
  const c = q.data?.list.find(x => x.id === open) ?? null, b = c ? q.data!.bal.get(c.id) : undefined;
  const show = async (x: Courier) => {
    setOpen(x.id); setHist(null); setErr(''); setNote(''); setAmount(String(q.data?.bal.get(x.id)?.balance || ''));
    try { setHist((await call<{ history: Hist[] }>(`/api/admin/couriers/${x.id}/payouts`)).history); } catch { setHist([]); }
  };
  const run = async (fn: () => Promise<unknown>, ok: string, close?: () => void) => { setBusy(true); setErr(''); try { await fn(); toast(ok); close?.(); await q.reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } };
  const setStatus = (status: string) => run(() => call(`/api/admin/couriers/${c!.id}`, { method: 'PATCH', body: { status } }), status === 'approved' ? 'Tasdiqlandi' : 'Bloklandi');
  const list = (q.data?.list ?? []).filter(x => filter === 'all' || x.status === filter), pending = (q.data?.list ?? []).filter(x => x.status === 'pending').length;
  const due = [...(q.data?.bal.values() ?? [])].reduce((a, x) => a + x.balance, 0);
  return <Screen tab title="Kuryerlar" sub={`Kutilayotgan to‘lovlar: ${money(due)}`} onRefresh={q.reload} right={<IconButton name="person-add" label="Yangi kuryer" color="#fff" bg={C.green} onPress={() => { setErr(''); setForm({ ...EMPTY }); }} />}>
    <Chips items={[['all', 'Barchasi'], ['pending', `Kutilmoqda${pending ? ` (${pending})` : ''}`], ['approved', 'Tasdiqlangan'], ['blocked', 'Bloklangan']]} value={filter} onChange={setFilter} />
    {q.error ? <Notice tone="bad" text={q.error}><Button small title="Qayta urinish" onPress={q.reload} /></Notice> : !q.data ? <Loading /> : !list.length ? <Empty icon="bicycle-outline" title="Kuryer yo‘q" /> : list.map(x => { const m = q.data!.bal.get(x.id);
      return <Card key={x.id} label={`${x.firstName} ${x.lastName}`} onPress={() => void show(x)}><Row style={{ gap: 12 }}><Avatar uri={x.avatarUrl} size={48} /><View style={{ flex: 1 }}><B>{x.firstName} {x.lastName}</B><Muted>{VEHICLES[x.vehicleType]} · {x.activeOrderId ? `🛵 ${x.activeOrderId}` : x.isOnline ? '🟢 online' : '⚪ offline'}</Muted></View><Badge text={ST[x.status][0]} tone={ST[x.status][1]} /></Row>
        {m && m.delivered > 0 ? <Row style={{ justifyContent: 'space-between' }}><Muted>{m.delivered} ta yetkazdi · {money(m.earned)}</Muted>{m.balance > 0 ? <B style={{ color: '#b45309' }}>Qarz: {money(m.balance)}</B> : <Muted>✓ To‘langan</Muted>}</Row> : null}</Card>; })}
    <Sheet open={Boolean(c)} onClose={() => setOpen(null)} title={c ? `${c.firstName} ${c.lastName}` : ''}>{c && <>
      <Muted>{c.phone} · {c.email}</Muted><Muted>{VEHICLES[c.vehicleType]} · {c.kind === 'internal' ? 'O‘zimizniki' : 'Tashqi'} · {fmtDate(c.createdAt)}</Muted>
      <Row><Button grow title="Qo‘ng‘iroq" icon="call" kind="ghost" onPress={() => void Linking.openURL(`tel:${c.phone}`)} />{c.status !== 'approved' ? <Button grow title="Tasdiqlash" busy={busy} onPress={() => void setStatus('approved')} /> : <Button grow title="Bloklash" kind="danger" disabled={busy} onPress={() => setBlock(true)} />}</Row>
      {b && <Card><Line label="Yetkazdi" value={`${b.delivered} ta`} /><Line label="Ishlab topdi" value={money(b.earned)} /><Line label="To‘landi" value={money(b.paid)} /><Line strong label="Kutilayotgan to‘lov" value={money(b.balance)} /></Card>}
      {b && b.balance > 0 && q.data!.enabled && <><H2>To‘lovni qayd etish</H2><Input label="Summa (so‘m)" value={amount} onChangeText={v => setAmount(v.replace(/\D/g, ''))} keyboardType="number-pad" /><Input label="Izoh" value={note} onChangeText={setNote} placeholder="Masalan: naqd" maxLength={300} /><Button title="To‘landi deb yozish" kind="yellow" disabled={!Number(amount)} busy={busy} onPress={() => setPay(true)} /></>}
      <ErrorText text={err} /><H2>To‘lovlar tarixi</H2>{!hist ? <Loading /> : !hist.length ? <Muted>To‘lovlar yo‘q.</Muted> : hist.map(h => <Row key={h.id} style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><B>{money(h.amount)}</B>{h.note ? <Muted>{h.note}</Muted> : null}</View><Muted>{fmtDate(h.paidAt)}</Muted></Row>)}
      <Confirm open={block} onClose={() => setBlock(false)} danger yes="Bloklash" text={`${c.firstName} ${c.lastName} bloklansinmi? U ilovadan foydalana olmaydi.`} onYes={() => void setStatus('blocked')} />
      <Confirm open={pay} onClose={() => setPay(false)} yes="Yozish" text={`${c.firstName}ga ${money(Number(amount))} to‘langani yozilsinmi? Bu yozuvni keyin o‘zgartirib bo‘lmaydi.`} onYes={() => void run(() => call(`/api/admin/couriers/${c.id}/payouts`, { method: 'POST', body: { amount: Number(amount), note } }), 'To‘lov qayd etildi', () => setOpen(null))} /></>}</Sheet>
    <Sheet open={Boolean(form)} onClose={() => setForm(null)} title="O‘zimizning yangi kuryer">{form && <>
      {([['firstName', 'Ism'], ['lastName', 'Familiya'], ['phone', 'Telefon'], ['email', 'Email'], ['password', 'Vaqtinchalik parol (8+, harf va raqam)']] as const).map(([k, l]) => <Input key={k} label={l} value={form[k]} onChangeText={v => setForm({ ...form, [k]: v })} secureTextEntry={k === 'password'} autoCapitalize={k === 'email' || k === 'password' ? 'none' : 'words'} keyboardType={k === 'phone' ? 'phone-pad' : k === 'email' ? 'email-address' : 'default'} />)}
      <Chips items={Object.entries(VEHICLES)} value={form.vehicleType} onChange={v => setForm({ ...form, vehicleType: v })} /><ErrorText text={err} /><Button title="Yaratish" kind="yellow" busy={busy} onPress={() => void run(() => call('/api/admin/couriers', { method: 'POST', body: form }), 'Kuryer yaratildi', () => setForm(null))} /><Muted>Parolni kuryerga shaxsan ayting.</Muted></>}</Sheet>
  </Screen>;
}
