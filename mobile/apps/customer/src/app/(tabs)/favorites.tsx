import React from 'react';
import { router } from 'expo-router';
import { Empty, H2, Screen } from '@kosonsoy/shared';
import { Grid, ProductCard, RestaurantCard } from '../../cards';
import { useStore } from '../../store';
export default function Favorites() {
  const { catalog, favs } = useStore(), rs = (catalog?.restaurants ?? []).filter(r => favs.includes('r' + r.id)), ps = (catalog?.products ?? []).filter(p => favs.includes('p' + p.id));
  return <Screen tab title="Sevimlilar" sub="Saqlab qo‘ygan restoran va mahsulotlaringiz">{!rs.length && !ps.length ? <Empty icon="heart-outline" title="Hozircha bo‘sh" text="Yoqtirganlaringizni yurakcha orqali saqlang." action="Katalogni ochish" onAction={() => router.navigate('/catalog')} /> : <>
    {rs.map(r => <RestaurantCard key={r.id} r={r} />)}{ps.length > 0 && <><H2>Mahsulotlar</H2><Grid>{ps.map(p => <ProductCard key={p.id} p={p} />)}</Grid></>}</>}</Screen>;
}
