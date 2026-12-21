import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';
import { C, Icon, useTabBarOptions, type IconName } from '@kosonsoy/shared';
import { useStore } from '../../store';

const icon = (on: IconName, off: IconName) => ({ focused }: { focused: boolean }) => <Icon name={focused ? on : off} size={23} color={focused ? C.green : C.faint} />;
function CartIcon() {
  const { count } = useStore();
  return <View style={s.cart}><Icon name="cart" size={26} color={C.yellow} />{count > 0 && <View style={s.badge}><Text style={s.badgeText}>{count}</Text></View>}</View>;
}
export default function TabsLayout() {
  const opts = useTabBarOptions();
  return <Tabs screenOptions={{ ...opts, animation: 'shift' }}>
    <Tabs.Screen name="index" options={{ title: 'Bosh sahifa', tabBarIcon: icon('home', 'home-outline') }} />
    <Tabs.Screen name="catalog" options={{ title: 'Katalog', tabBarIcon: icon('grid', 'grid-outline') }} />
    <Tabs.Screen name="cart" options={{ title: 'Savat', tabBarLabel: () => null, tabBarIcon: () => <CartIcon />, tabBarAccessibilityLabel: 'Savat' }} />
    <Tabs.Screen name="favorites" options={{ title: 'Sevimlilar', tabBarIcon: icon('heart', 'heart-outline') }} />
    <Tabs.Screen name="profile" options={{ title: 'Profil', tabBarIcon: icon('person', 'person-outline') }} />
  </Tabs>;
}
const s = StyleSheet.create({
  cart: { width: 60, height: 60, borderRadius: 30, backgroundColor: C.green, borderWidth: 4, borderColor: C.yellow, alignItems: 'center', justifyContent: 'center', marginTop: -14 },
  badge: { position: 'absolute', top: -7, right: -7, minWidth: 21, height: 21, borderRadius: 11, backgroundColor: '#e5484d', borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }, badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
