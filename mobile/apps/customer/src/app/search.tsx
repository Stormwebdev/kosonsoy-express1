import React, { useState } from 'react';
import { Empty, H2, Input, Loading, Screen } from '@kosonsoy/shared';
import { Grid, ProductCard, RestaurantCard } from '../cards';
import { useStore } from '../store';
const norm = (s: string) => s.toLowerCase().replace(/[‘’'`ʻʼ]/g, '');
export default function Search() {
  const { catalog } = useStore(), [q, setQ] = useState(''), n = norm(q.trim());
  const name = (id: number) => catalog?.restaurants.find(r => r.id === id)?.name ?? '';
  const ps = !n ? [] : (catalog?.products ?? []).filter(p => norm(p.name).includes(n) || norm(name(p.restaurantId)).includes(n)), rs = !n ? [] : (catalog?.restaurants ?? []).filter(r => r.isFeatured && norm(r.name).includes(n));
  return <Screen back title="Qidiruv"><Input value={q} onChangeText={setQ} autoFocus placeholder="Nima izlayapsiz?" returnKeyType="search" />
    {!catalog ? <Loading /> : !n ? <Empty icon="search" title="Nima izlaymiz?" text="Taom, mahsulot yoki restoran nomini yozing." /> : !ps.length && !rs.length ? <Empty icon="sad-outline" title="Hech narsa topilmadi" /> : <>
      {rs.map(r => <RestaurantCard key={r.id} r={r} />)}{ps.length > 0 && <><H2>Mahsulotlar</H2><Grid>{ps.map(p => <ProductCard key={p.id} p={p} sub={name(p.restaurantId)} />)}</Grid></>}</>}</Screen>;
}
