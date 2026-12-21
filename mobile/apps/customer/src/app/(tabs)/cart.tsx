import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { B, Button, C, Card, Empty, H1, IconButton, Line, Muted, Photo, Row, Screen, money } from '@kosonsoy/shared';
import { Mini } from '../../cards';
import { useStore } from '../../store';
export default function Cart() {
  const { lines, total, setQty, catalog } = useStore(), bad = lines.some(l => !l.isAvailable);
  if (!lines.length) return <Screen tab title="Savat"><Empty icon="cart-outline" title="Savatingiz bo‘sh" text="Mahsulot tanlab, buyurtma bering." action="Xaridni boshlash" onAction={() => router.navigate('/')} /></Screen>;
  return <Screen tab title="Savat" sub={`${lines.length} xil mahsulot`} footer={<><Row style={{ justifyContent: 'space-between' }}><Muted>Jami</Muted><H1 style={{ color: C.green }}>{money(total)}</H1></Row>
    <Button title={bad ? 'Mavjud bo‘lmagan mahsulotni olib tashlang' : 'Buyurtmani rasmiylashtirish'} kind="yellow" disabled={bad} onPress={() => router.push('/checkout')} /></>}>
    {lines.map(l => <Card key={l.id} style={{ padding: 10 }}><Row style={{ alignItems: 'flex-start' }}><Photo uri={l.imageUrl} style={{ width: 84, height: 84, borderRadius: 14 }} />
      <View style={{ flex: 1, gap: 4 }}><B lines={2}>{l.name}</B><Muted style={l.isAvailable ? null : { color: C.red }}>{l.isAvailable ? catalog?.restaurants.find(r => r.id === l.restaurantId)?.name : 'Hozircha mavjud emas'}</Muted>
        <Row style={{ justifyContent: 'space-between' }}><B style={{ color: C.green }}>{money(l.price * l.qty)}</B><Row><Mini name="remove" label={`${l.name}: kamaytirish`} onPress={() => setQty(l.id, l.qty - 1)} /><B>{l.qty}</B><Mini name="add" label={`${l.name}: ko‘paytirish`} onPress={() => setQty(l.id, l.qty + 1)} /></Row></Row></View>
      <IconButton name="trash-outline" color={C.faint} label={`${l.name}: o‘chirish`} onPress={() => setQty(l.id, 0)} /></Row></Card>)}
    <Card><Line label="Mahsulotlar" value={money(total)} /><Line label="Yetkazib berish" value="Bepul" /></Card></Screen>;
}
