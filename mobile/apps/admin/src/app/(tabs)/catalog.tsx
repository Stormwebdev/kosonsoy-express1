// Mahsulotlar, restoranlar va kategoriyalarni boshqarish.
import React, { useState } from 'react';
import { View } from 'react-native';
import { B, Badge, Button, C, Card, Chips, Empty, ErrorText, IconButton, Input, Loading, Muted, Notice, Photo, Row, Screen, Sheet, Toggle, errorText, money, pickPhoto, toast, useLoad, type Catalog, type Product, type Restaurant, type Category } from '@kosonsoy/shared';
import { useStore } from '../../store';

type Kind = 'products' | 'restaurants' | 'categories';
type Form = { kind: Kind; id?: number | string } & Record<string, any>;
const NAMES: Record<Kind, string> = { products: 'mahsulot', restaurants: 'restoran / do‘kon', categories: 'kategoriya' };

export default function CatalogAdmin() {
  const { call } = useStore(), [tab, setTab] = useState<Kind>('products'), [q, setQ] = useState(''), [f, setF] = useState<Form | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const l = useLoad(() => call<Catalog>('/api/admin/catalog'), []), c = l.data, up = (p: object) => setF(x => x && { ...x, ...p } as Form);
  const rest = (id: number) => c?.restaurants.find(r => r.id === id)?.name ?? '', cat = (id: string) => c?.categories.find(x => x.id === id)?.name ?? '', has = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const patch = async (kind: Kind, id: number | string, body: object) => { try { await call(`/api/admin/${kind}/${id}`, { method: 'PATCH', body }); await l.reload(); } catch (e) { toast(errorText(e)); } };
  const edit = (kind: Kind, x?: Product | Restaurant | Category) => { setErr(''); setF(x ? { kind, ...x, price: String((x as Product).price ?? ''), oldPrice: String((x as Product).oldPrice ?? '') } : { kind, name: '', price: '', oldPrice: '', isAvailable: true, isActive: true, isFeatured: false }); };
  const save = async () => {
    if (!f) return; setErr('');
    if (!f.name?.trim()) { setErr('Nomini kiriting.'); return; }
    let body: Record<string, any> = { name: f.name, isActive: f.isActive };
    if (f.kind === 'products') {
      if (!Number(f.price)) { setErr('Narxni kiriting.'); return; } if (!f.restaurantId || !f.categoryId) { setErr('Restoran va kategoriyani tanlang.'); return; }
      body = { ...body, price: Number(f.price), oldPrice: f.oldPrice ? Number(f.oldPrice) : null, restaurantId: f.restaurantId, categoryId: f.categoryId, description: f.description || '', imageUrl: f.imageUrl || null, isAvailable: f.isAvailable };
    } else if (f.kind === 'restaurants') {
      if (!f.categoryId) { setErr('Kategoriyani tanlang.'); return; }
      body = { ...body, categoryId: f.categoryId, typeLabel: f.typeLabel || '', deliveryTime: f.deliveryTime || '', discountLabel: f.discountLabel || '', imageUrl: f.imageUrl || null, isFeatured: f.isFeatured };
    } else body = { ...body, icon: f.icon || '', description: f.description || '', ...(f.id == null ? { id: f.newId } : {}) };
    setBusy(true);
    try { await call(`/api/admin/${f.kind}${f.id != null ? `/${f.id}` : ''}`, { method: f.id != null ? 'PATCH' : 'POST', body }); toast('Saqlandi'); setF(null); await l.reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  const photo = async () => { try { const x = await pickPhoto(); if (!x) return; setBusy(true); const r = await call<{ url: string }>('/api/admin/uploads', { method: 'PUT', raw: x.blob, contentType: 'image/jpeg' }); up({ imageUrl: r.url }); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } };
  return <Screen tab title="Katalog" onRefresh={l.reload} right={<IconButton name="add" label={`Yangi ${NAMES[tab]}`} color="#fff" bg={C.green} onPress={() => edit(tab)} />}>
    <Chips items={[['products', `Mahsulotlar${c ? ` (${c.products.length})` : ''}`], ['restaurants', `Restoranlar${c ? ` (${c.restaurants.length})` : ''}`], ['categories', 'Kategoriyalar']]} value={tab} onChange={setTab} />
    <Input placeholder="Qidiruv" value={q} onChangeText={setQ} />
    {l.error ? <Notice tone="bad" text={l.error}><Button small title="Qayta urinish" onPress={l.reload} /></Notice> : !c ? <Loading /> : <>
      {tab === 'products' && c.products.filter(p => has(p.name) || has(rest(p.restaurantId))).map(p => <Card key={p.id} label={p.name} style={{ padding: 11, opacity: p.isActive ? 1 : 0.6 }} onPress={() => edit('products', p)}><Row><Photo uri={p.imageUrl} style={{ width: 62, height: 62, borderRadius: 13 }} />
        <View style={{ flex: 1, gap: 2 }}><B lines={1}>{p.name}</B><Muted lines={1}>{rest(p.restaurantId)} · {cat(p.categoryId)}</Muted><B style={{ color: C.green }}>{money(p.price)}</B></View><Button small kind={p.isAvailable ? 'ghost' : 'danger'} title={p.isAvailable ? 'Mavjud' : 'Tugagan'} onPress={() => void patch('products', p.id, { isAvailable: !p.isAvailable })} /></Row></Card>)}
      {tab === 'restaurants' && c.restaurants.filter(r => has(r.name)).map(r => <Card key={r.id} label={r.name} style={{ padding: 11, opacity: r.isActive ? 1 : 0.6 }} onPress={() => edit('restaurants', r)}><Row><Photo uri={r.imageUrl} style={{ width: 62, height: 62, borderRadius: 13 }} /><View style={{ flex: 1, gap: 2 }}><B lines={1}>{r.name}</B><Muted>{cat(r.categoryId)} · {c.products.filter(p => p.restaurantId === r.id).length} mahsulot</Muted></View><Badge text={r.isActive ? 'Faol' : 'O‘chiq'} tone={r.isActive ? 'ok' : 'mute'} /></Row></Card>)}
      {tab === 'categories' && c.categories.filter(x => has(x.name)).map(x => <Card key={x.id} label={x.name} onPress={() => edit('categories', x)}><Row><B style={{ flex: 1 }}>{x.icon} {x.name}</B><Badge text={x.isActive ? 'Faol' : 'O‘chiq'} tone={x.isActive ? 'ok' : 'mute'} /></Row>{x.description ? <Muted>{x.description}</Muted> : null}</Card>)}
      {c[tab].length === 0 && <Empty icon="cube-outline" title="Hali bo‘sh" />}</>}
    <Sheet open={Boolean(f)} onClose={() => setF(null)} title={f ? `${f.id != null ? 'Tahrirlash' : 'Yangi'}: ${NAMES[f.kind]}` : ''}>{f && c && <>
      {f.kind !== 'categories' && <><Photo uri={f.imageUrl} style={{ width: '100%', height: 150, borderRadius: 16 }} /><Button small title="Rasm tanlash" icon="image" kind="ghost" busy={busy} onPress={() => void photo()} /></>}
      {f.kind === 'categories' && f.id == null && <Input label="ID (lotincha, masalan: bakery)" value={f.newId ?? ''} onChangeText={v => up({ newId: v.toLowerCase() })} autoCapitalize="none" />}
      <Input label="Nomi" value={f.name} onChangeText={v => up({ name: v })} maxLength={120} />
      {f.kind === 'products' && <><Input label="Narx (so‘m)" value={f.price} onChangeText={v => up({ price: v.replace(/\D/g, '') })} keyboardType="number-pad" /><Input label="Eski narx (ixtiyoriy)" value={f.oldPrice} onChangeText={v => up({ oldPrice: v.replace(/\D/g, '') })} keyboardType="number-pad" />
        <Muted>Restoran / do‘kon</Muted><Chips items={c.restaurants.map(r => [String(r.id), r.name] as [string, string])} value={String(f.restaurantId ?? '')} onChange={v => up({ restaurantId: Number(v) })} /></>}
      {f.kind !== 'categories' && <><Muted>Kategoriya</Muted><Chips items={c.categories.map(x => [x.id, x.name] as [string, string])} value={f.categoryId ?? ''} onChange={v => up({ categoryId: v })} /></>}
      {f.kind === 'restaurants' && <><Input label="Turi" value={f.typeLabel ?? ''} onChangeText={v => up({ typeLabel: v })} placeholder="Pizza · Fast Food" /><Input label="Yetkazish vaqti" value={f.deliveryTime ?? ''} onChangeText={v => up({ deliveryTime: v })} placeholder="25–40 daq" /><Input label="Chegirma belgisi" value={f.discountLabel ?? ''} onChangeText={v => up({ discountLabel: v })} placeholder="-20%" /><Toggle title="Restoranlar ro‘yxatida ko‘rsatish" value={Boolean(f.isFeatured)} onChange={v => up({ isFeatured: v })} /></>}
      {f.kind === 'categories' && <Input label="Belgi (emoji)" value={f.icon ?? ''} onChangeText={v => up({ icon: v })} />}{f.kind !== 'restaurants' && <Input label="Tavsif" value={f.description ?? ''} onChangeText={v => up({ description: v })} multiline maxLength={f.kind === 'products' ? 1000 : 200} />}
      {f.kind === 'products' && <Toggle title="Mavjud" value={Boolean(f.isAvailable)} onChange={v => up({ isAvailable: v })} />}<Toggle title="Faol" hint="O‘chirilsa mijozlarga ko‘rinmaydi" value={f.isActive !== false} onChange={v => up({ isActive: v })} />
      <ErrorText text={err} /><Button title="Saqlash" kind="yellow" busy={busy} onPress={() => void save()} /></>}</Sheet></Screen>;
}
