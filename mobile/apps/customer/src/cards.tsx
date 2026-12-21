import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { B, C, Card, H2, Icon, IconButton, Muted, Photo, R, Row, Tap, money, type Product, type Restaurant } from '@kosonsoy/shared';
import { useStore } from './store';

export function SectionHead({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  return <Row style={{ justifyContent: 'space-between', marginTop: 6 }}><H2>{title}</H2>{action && onPress ? <Tap onPress={onPress} label={`${title}: ${action}`}><Row style={{ gap: 2 }}><B style={{ color: C.green, fontSize: 13 }}>{action}</B><Icon name="chevron-forward" size={16} /></Row></Tap> : null}</Row>;
}
export function Rating({ r, n }: { r: number | null; n?: number }) {
  return r == null ? null : <Row style={{ gap: 4 }}><Icon name="star" size={13} color="#f5b400" /><Muted>{r.toFixed(1)}{n ? ` (${n})` : ''}</Muted></Row>;
}
export function RestaurantCard({ r, width }: { r: Restaurant; width?: number }) {
  const { favs, toggleFav } = useStore(), k = 'r' + r.id, on = favs.includes(k);
  return <View style={width ? { width } : undefined}>
    <Card label={r.name} style={{ padding: 0, overflow: 'hidden', gap: 0 }} onPress={() => router.push(`/restaurant/${r.id}`)}>
      <Photo uri={r.imageUrl} style={{ width: '100%', height: width ? 120 : 150 }} />
      {r.discountLabel ? <View style={s.disc}><B style={{ color: '#fff', fontSize: 12 }}>{r.discountLabel}</B></View> : null}
      <View style={{ padding: 13, gap: 4 }}><B lines={1}>{r.name}</B>{r.typeLabel ? <Muted lines={1}>{r.typeLabel}</Muted> : null}
        <Row style={{ gap: 14 }}><Rating r={r.rating} n={r.reviewsCount} />{r.deliveryTime ? <Row style={{ gap: 4 }}><Icon name="time-outline" size={14} color={C.sub} /><Muted>{r.deliveryTime}</Muted></Row> : null}</Row></View></Card>
    <View style={s.heart}><IconButton label={on ? 'Sevimlilardan olish' : 'Sevimlilarga qo‘shish'} name={on ? 'heart' : 'heart-outline'} color={on ? '#e5484d' : C.sub} bg="#ffffffe6" onPress={() => toggleFav(k)} /></View></View>;
}
export function ProductCard({ p, sub }: { p: Product; sub?: string }) {
  const { add, lines, setQty } = useStore(), q = lines.find(l => l.id === p.id)?.qty ?? 0;
  return <View style={s.cell}><Card label={p.name} style={{ padding: 0, overflow: 'hidden', gap: 0, flex: 1 }} onPress={() => router.push(`/product/${p.id}`)}>
    <Photo uri={p.imageUrl} style={{ width: '100%', height: 116, opacity: p.isAvailable ? 1 : 0.5 }} />
    <View style={{ padding: 11, gap: 3, paddingBottom: 54 }}><B lines={2} style={{ fontSize: 14, minHeight: 36 }}>{p.name}</B><Muted lines={1}>{p.isAvailable ? sub || ' ' : 'Hozircha mavjud emas'}</Muted><B style={{ color: C.green }}>{money(p.price)}</B></View></Card>
    <View style={s.qty}>{q > 0 ? <><Mini name="remove" label={`${p.name}: kamaytirish`} onPress={() => setQty(p.id, q - 1)} /><B>{q}</B><Mini name="add" label={`${p.name}: ko‘paytirish`} onPress={() => setQty(p.id, q + 1)} /></>
      : <Mini name="add" label={`${p.name}: savatga`} disabled={!p.isAvailable} onPress={() => add(p)} />}</View></View>;
}
export const Mini = ({ name, onPress, label, disabled }: { name: 'add' | 'remove'; onPress: () => void; label: string; disabled?: boolean }) =>
  <Tap onPress={onPress} label={label} disabled={disabled} style={s.mini}><Icon name={name} size={20} color="#fff" /></Tap>;
export const Grid = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, rowGap: 10 }}>{children}</View>;
const s = StyleSheet.create({
  cell: { width: '50%', paddingHorizontal: 5 }, disc: { position: 'absolute', left: 10, top: 10, backgroundColor: '#e5484d', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }, heart: { position: 'absolute', right: 8, top: 8 },
  qty: { position: 'absolute', right: 15, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }, mini: { width: 36, height: 36, borderRadius: R.sm, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' },
});
