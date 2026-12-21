import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Badge, Button, C, Empty, H1, IconButton, Loading, Muted, Notice, P, Photo, Row, Screen, money } from '@kosonsoy/shared';
import { Mini, Rating } from '../../cards';
import { useStore } from '../../store';
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(), { catalog, lines, setQty, add, favs, toggleFav } = useStore();
  const p = catalog?.products.find(x => String(x.id) === id);
  if (!catalog) return <Screen back title="Mahsulot"><Loading /></Screen>;
  if (!p) return <Screen back title="Mahsulot"><Empty icon="cube-outline" title="Mahsulot topilmadi" /></Screen>;
  const q = lines.find(l => l.id === p.id)?.qty ?? 0, k = 'p' + p.id, on = favs.includes(k), off = p.oldPrice && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
  return <Screen back title="Mahsulot" right={<IconButton name={on ? 'heart' : 'heart-outline'} color={on ? '#e5484d' : C.sub} label={on ? 'Sevimlilardan olish' : 'Sevimlilarga qo‘shish'} onPress={() => toggleFav(k)} />}
    footer={q > 0 ? <Row style={{ justifyContent: 'space-between' }}><Row style={{ gap: 16 }}><Mini name="remove" label="Kamaytirish" onPress={() => setQty(p.id, q - 1)} /><H1>{q}</H1><Mini name="add" label="Ko‘paytirish" onPress={() => setQty(p.id, q + 1)} /></Row><Button title={`Savat · ${money(q * p.price)}`} kind="yellow" icon="cart" onPress={() => router.navigate('/cart')} /></Row>
      : <Button title={p.isAvailable ? `Savatga qo‘shish · ${money(p.price)}` : 'Hozircha mavjud emas'} kind="yellow" icon="cart" disabled={!p.isAvailable} onPress={() => add(p)} />}>
    <Photo uri={p.imageUrl} style={{ width: '100%', height: 280, borderRadius: 24 }} />
    {off > 0 && <Badge start tone="bad" text={`Chegirma ${off}%`} />}<H1>{p.name}</H1>
    <Row style={{ gap: 14 }}><Rating r={p.rating} /><Muted>{catalog.restaurants.find(r => r.id === p.restaurantId)?.name}</Muted></Row>
    <Row><H1 style={{ color: C.green }}>{money(p.price)}</H1>{off > 0 && <Muted style={{ textDecorationLine: 'line-through' }}>{money(p.oldPrice)}</Muted>}</Row>
    {p.description ? <P>{p.description}</P> : null}{p.categoryId === 'pharmacy' && <Notice text="Dori vositalarini yo‘riqnoma bo‘yicha, shifokor yoki farmatsevt maslahati bilan qo‘llang." />}
  </Screen>;
}
