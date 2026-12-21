import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { B, Button, C, Card, IconButton, Loading, Muted, Notice, Screen } from '@kosonsoy/shared';
import { useStore } from '../../store';
export default function CatalogTab() {
  const { catalog, catalogError, reloadCatalog } = useStore();
  return <Screen tab title="Katalog" sub="Kerakli bo‘limni tanlang" onRefresh={reloadCatalog} right={<IconButton name="search" label="Qidiruv" onPress={() => router.push('/search')} />}>
    {!catalog ? catalogError ? <Notice tone="bad" text={catalogError}><Button small title="Qayta urinish" onPress={reloadCatalog} /></Notice> : <Loading /> :
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, rowGap: 12 }}>{catalog.categories.map(c => { const n = catalog.products.filter(p => p.categoryId === c.id).length;
        return <View key={c.id} style={{ width: '50%', paddingHorizontal: 6 }}><Card label={c.name} onPress={() => router.push(`/category/${c.id}`)} style={{ minHeight: 138 }}>
          <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 27 }}>{c.icon || '🛍️'}</Text></View><B>{c.name}</B><Muted lines={2}>{n ? `${n} ta mahsulot` : 'Tez orada'}</Muted></Card></View>; })}</View>}
  </Screen>;
}
