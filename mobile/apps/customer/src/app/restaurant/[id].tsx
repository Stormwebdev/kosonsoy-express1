import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Badge, Empty, H2, Loading, Muted, Photo, Row, Screen } from '@kosonsoy/shared';
import { Grid, ProductCard, Rating } from '../../cards';
import { useStore } from '../../store';
export default function RestaurantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { catalog, reloadCatalog } = useStore();
  if (!catalog) return <Screen back title="Restoran"><Loading /></Screen>;
  const r = catalog.restaurants.find(x => String(x.id) === id), menu = catalog.products.filter(p => String(p.restaurantId) === id);
  if (!r) return <Screen back title="Restoran"><Empty icon="restaurant-outline" title="Restoran topilmadi" /></Screen>;
  return <Screen back title={r.name} sub={r.typeLabel || undefined} onRefresh={reloadCatalog}>
    <Photo uri={r.imageUrl} style={{ width: '100%', height: 190, borderRadius: 22 }} />
    <Row style={{ flexWrap: 'wrap', gap: 12 }}><Rating r={r.rating} n={r.reviewsCount} />{r.deliveryTime ? <Muted>🕒 {r.deliveryTime}</Muted> : null}<Badge tone="ok" text="Bepul yetkazish" />{r.discountLabel ? <Badge tone="bad" text={r.discountLabel} /> : null}</Row>
    <H2>Menyu</H2>{menu.length ? <Grid>{menu.map(p => <ProductCard key={p.id} p={p} />)}</Grid> : <Empty icon="restaurant-outline" title="Menyu tez orada qo‘shiladi" />}
  </Screen>;
}
