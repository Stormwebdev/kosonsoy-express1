import React, { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Chips, Empty, H2, Loading, Screen } from '@kosonsoy/shared';
import { Grid, ProductCard, RestaurantCard } from '../../cards';
import { useStore } from '../../store';
export default function CategoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { catalog, reloadCatalog } = useStore(), [chip, setChip] = useState('all');
  const c = catalog?.categories.find(x => x.id === id);
  if (!catalog) return <Screen back title="Katalog"><Loading /></Screen>;
  const all = catalog.products.filter(p => p.categoryId === id), vendors = catalog.restaurants.filter(r => all.some(p => p.restaurantId === r.id));
  const featured = catalog.restaurants.filter(r => r.categoryId === id && r.isFeatured), list = chip === 'all' ? all : all.filter(p => String(p.restaurantId) === chip);
  return <Screen back title={c?.name || 'Katalog'} sub={c?.description || undefined} onRefresh={reloadCatalog}>
    {featured.map(r => <RestaurantCard key={r.id} r={r} />)}
    {all.length === 0 && featured.length === 0 && <Empty icon="time-outline" title="Tez orada" text="Bu bo‘limda hozircha mahsulot yo‘q." />}
    {all.length > 0 && <><H2>Mahsulotlar</H2>{vendors.length > 1 && <Chips items={[['all', 'Barchasi'], ...vendors.map(v => [String(v.id), v.name] as [string, string])]} value={chip} onChange={setChip} />}
      <Grid>{list.map(p => <ProductCard key={p.id} p={p} sub={catalog.restaurants.find(r => r.id === p.restaurantId)?.name} />)}</Grid></>}
  </Screen>;
}
