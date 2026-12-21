import React, { useState } from 'react';
import * as Location from 'expo-location';
import { Linking } from 'react-native';
import { router } from 'expo-router';
import { Button, C, Card, Chips, Empty, ErrorText, H2, Input, Line, MapView, Muted, Row, Screen, errorText, money, request, useLoad, type Address, type LatLng, type Order } from '@kosonsoy/shared';
import { useStore } from '../store';
export const LABELS: Record<string, string> = { home: 'Uy', work: 'Ish', other: 'Boshqa' };

/** Xaritadan nuqta tanlash + "Joylashuvim" (GPS ruxsati faqat tugma bosilganda so'raladi). */
export function PointPicker({ value, onChange, height = 240 }: { value: LatLng | null; onChange: (p: LatLng) => void; height?: number }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [fit, setFit] = useState(0);
  const locate = async () => {
    setBusy(true); setErr('');
    try {
      if (!(await Location.requestForegroundPermissionsAsync()).granted) { setErr('Joylashuvga ruxsat berilmadi. Nuqtani xaritadan qo‘lda belgilang.'); return; }
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      onChange({ lat: p.coords.latitude, lng: p.coords.longitude }); setFit(n => n + 1);
    } catch { setErr('Joylashuv aniqlanmadi. Telefonda GPS yoniqligini tekshiring yoki xaritadan belgilang.'); } finally { setBusy(false); }
  };
  return <><MapView style={{ height, borderRadius: 18 }} markers={value ? [{ id: 'p', kind: 'home', ...value }] : []} fitKey={`${fit}-${value ? 1 : 0}`} onPick={onChange} />
    <Row style={{ justifyContent: 'space-between' }}><Muted style={{ flex: 1 }}>{value ? '✓ Nuqta belgilandi. O‘zgartirish uchun xaritani bosing.' : 'Xaritani bosib, uyingizni belgilang.'}</Muted><Button small kind="ghost" icon="locate" title="Joylashuvim" busy={busy} onPress={locate} /></Row><ErrorText text={err} /></>;
}

export default function Checkout() {
  const { auth, lines, total, draft, setDraft, clearCart, rememberOrder } = useStore();
  const [pay, setPay] = useState<'cash' | 'payme'>('cash'), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const set = (k: 'name' | 'phone' | 'address' | 'note') => (v: string) => setDraft(d => ({ ...d, [k]: v }));
  const saved = useLoad(async () => { const t = auth.userId ? await auth.token() : null; return t ? request<Address[]>('/api/me/addresses', { token: t }) : []; }, [auth.userId]);
  const pick = async (point: LatLng) => {
    setErr('');
    setDraft(d => ({ ...d, point }));
    try { const r = await request<{ address: string | null }>(`/api/geo/reverse?lat=${point.lat}&lng=${point.lng}`); if (r.address) setDraft(d => d.address.trim().length < 6 ? { ...d, address: r.address! } : d); } catch { /* manzil qo'lda yoziladi */ }
  };
  const submit = async () => {
    setErr('');
    if (!draft.point) { setErr('Xaritada yetkazib berish nuqtasini belgilang.'); return; }
    if (draft.address.trim().length < 6) { setErr('Manzilni to‘liq kiriting (ko‘cha, uy raqami).'); return; }
    if (draft.phone.replace(/\D/g, '').length < 9) { setErr('Telefon raqamingizni to‘g‘ri kiriting.'); return; }
    setBusy(true);
    try {
      const r = await request<{ order: Order; payment?: { url: string } }>('/api/orders', { method: 'POST', token: await auth.token().catch(() => null), body: {
        address: draft.address, note: draft.note, phone: draft.phone, customerName: draft.name.trim() || 'Mehmon', paymentMethod: pay, location: draft.point, items: lines.map(l => ({ id: l.id, qty: l.qty })) } });
      rememberOrder(r.order.publicId); clearCart(); setDraft(d => ({ ...d, note: '' }));
      router.dismissTo('/'); router.push(`/order/${r.order.publicId}?new=1`);
      if (r.payment?.url) void Linking.openURL(r.payment.url);
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  if (!lines.length && !busy) return <Screen back title="Buyurtma"><Empty icon="cart-outline" title="Savat bo‘sh" /></Screen>;
  return <Screen back title="Buyurtma berish" footer={<><ErrorText text={err} /><Button title={`Tasdiqlash · ${money(total)}`} kind="yellow" busy={busy} onPress={submit} /></>}>
    <H2>Qayerga yetkazamiz?</H2>
    {saved.data && saved.data.length > 0 && <Chips items={saved.data.map(a => [String(a.id), a.title || LABELS[a.label]] as [string, string])} value={String(saved.data.find(a => a.lat === draft.point?.lat && a.lng === draft.point?.lng)?.id ?? '')}
      onChange={id => { const a = saved.data!.find(x => String(x.id) === id)!; setDraft(d => ({ ...d, address: a.address, note: a.note, point: { lat: a.lat, lng: a.lng } })); }} />}
    <PointPicker value={draft.point} onChange={pick} />
    <Input label="Manzil" value={draft.address} onChangeText={set('address')} placeholder="Ko‘cha, uy raqami" maxLength={500} />
    <Input label="Kuryer uchun izoh (ixtiyoriy)" value={draft.note} onChangeText={set('note')} placeholder="Mo‘ljal, qavat, eshik…" multiline maxLength={400} />
    <H2>Aloqa</H2><Input label="Ism" value={draft.name} onChangeText={set('name')} maxLength={100} autoComplete="name" /><Input label="Telefon" value={draft.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="+998 90 123 45 67" autoComplete="tel" />
    <H2>To‘lov</H2>{auth.config?.features.payme ? <Chips items={[['cash', 'Naqd (kuryerga)'], ['payme', 'Karta (Payme)']]} value={pay} onChange={setPay} /> : <Muted>Naqd pul — buyurtma yetkazilganda kuryerga.</Muted>}
    <Card>{lines.map(l => <Line key={l.id} label={`${l.name} × ${l.qty}`} value={money(l.price * l.qty)} />)}<Line label="Yetkazib berish" value="Bepul" /><Line strong label="Jami" value={money(total)} /></Card>
    <Muted style={{ color: C.faint }}>Yakuniy narx serverdagi joriy katalog bo‘yicha hisoblanadi.</Muted>
  </Screen>;
}
