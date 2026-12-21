import React from 'react';
import { Tabs } from 'expo-router/js-tabs';
import { C, Icon, useTabBarOptions, type IconName } from '@kosonsoy/shared';
import { useStore } from '../../store';

const icon = (n: string) => ({ focused }: { focused: boolean }) => <Icon name={(focused ? n : n + '-outline') as IconName} size={23} color={focused ? C.green : C.faint} />;
export default function TabsLayout() {
  const opts = useTabBarOptions();
  const { newCount } = useStore();
  return <Tabs screenOptions={opts}>
    <Tabs.Screen name="index" options={{ title: 'Buyurtmalar', tabBarIcon: icon('receipt'), tabBarBadge: newCount || undefined }} />
    <Tabs.Screen name="map" options={{ title: 'Xarita', tabBarIcon: icon('map') }} />
    <Tabs.Screen name="couriers" options={{ title: 'Kuryerlar', tabBarIcon: icon('bicycle') }} />
    <Tabs.Screen name="catalog" options={{ title: 'Katalog', tabBarIcon: icon('fast-food') }} />
    <Tabs.Screen name="more" options={{ title: 'Yana', tabBarIcon: icon('grid') }} /></Tabs>;
}
