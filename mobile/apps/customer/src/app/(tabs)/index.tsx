import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { B, C, Icon, IconButton, Loading, Muted, Notice, R, Row, Screen, Tap, Button } from '@kosonsoy/shared';
import { Grid, ProductCard, RestaurantCard, SectionHead } from '../../cards';
import { useStore } from '../../store';

export default function Home() {
  const { catalog, catalogError, reloadCatalog, profile, unread } = useStore();
  const rest = (catalog?.restaurants ?? []).filter(r => r.isFeatured), name = (id: number) => catalog?.restaurants.find(r => r.id === id)?.name;
  const deals = (catalog?.products ?? []).filter(p => p.oldPrice && p.oldPrice > p.price && p.isAvailable);
  const maxOff = Math.max(0, ...deals.map(p => Math.round((1 - p.price / p.oldPrice!) * 100)));
  return <Screen tab onRefresh={reloadCatalog}>
    <LinearGradient colors={[C.deep, C.green, '#0a7a58']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
      <Row style={{ justifyContent: 'space-between' }}><Image source={require('../../../assets/logo.png')} style={{ width: 142, height: 48 }} contentFit="contain" accessibilityLabel="Kosonsoy Express" />
        <IconButton name="notifications-outline" label="Bildirishnomalar" color="#fff" bg="#ffffff22" badge={unread} onPress={() => router.push('/notifications')} /></Row>
      <View><Text style={s.hi}>{profile?.firstName ? `Salom, ${profile.firstName}!` : 'Xush kelibsiz!'}</Text><Text style={s.sub}>Kosonsoyda tez, ishonchli va qulay yetkazib berish</Text></View>
      <Tap label="Qidiruv" onPress={() => router.push('/search')} style={s.search}><Icon name="search" size={20} color={C.sub} /><Muted>Taom, mahsulot yoki restoran…</Muted></Tap>
    </LinearGradient>
    {!catalog ? catalogError ? <Notice tone="bad" text={catalogError}><Button small title="Qayta urinish" onPress={reloadCatalog} /></Notice> : <Loading text="Yuklanmoqda… Birinchi ochilish biroz cho‘zilishi mumkin." /> : <>
      {catalogError ? <Notice text="Internet yo‘q — oxirgi saqlangan katalog ko‘rsatilmoqda." /> : null}
      <SectionHead title="Kategoriyalar" action="Barchasi" onPress={() => router.navigate('/catalog')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }} style={s.bleed}>{catalog.categories.map(c =>
        <Tap key={c.id} label={c.name} onPress={() => router.push(`/category/${c.id}`)} style={s.cat}><Text style={{ fontSize: 30 }}>{c.icon || '🛍️'}</Text><B style={{ fontSize: 12, textAlign: 'center' }} lines={1}>{c.name}</B></Tap>)}</ScrollView>
      {deals.length > 0 && <><SectionHead title={`Chegirmalar · ${maxOff}% gacha`} /><Grid>{deals.slice(0, 4).map(p => <ProductCard key={p.id} p={p} sub={name(p.restaurantId)} />)}</Grid></>}
      {rest.length > 0 && <><SectionHead title="Mashhur restoranlar" action="Barchasi" onPress={() => router.push('/category/food')} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 8 }} style={s.bleed}>{rest.map(r => <RestaurantCard key={r.id} r={r} width={240} />)}</ScrollView></>}
      <SectionHead title="Ommabop mahsulotlar" /><Grid>{catalog.products.filter(p => p.isAvailable && p.categoryId === 'food').slice(0, 6).map(p => <ProductCard key={p.id} p={p} sub={name(p.restaurantId)} />)}</Grid></>}
  </Screen>;
}
const s = StyleSheet.create({
  hero: { borderRadius: 26, padding: 18, gap: 16, marginTop: 4 }, hi: { color: '#fff', fontSize: 27, fontWeight: '800', letterSpacing: -0.6 }, sub: { color: '#d5e8dd', fontSize: 14, marginTop: 4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: R.md, paddingHorizontal: 14, height: 48 }, bleed: { overflow: 'visible' },
  cat: { width: 92, height: 92, borderRadius: R.lg, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 4 },
});
