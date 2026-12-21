import React from 'react';
import { Tabs } from 'expo-router/js-tabs';
import { C, Icon, useTabBarOptions, type IconName } from '@kosonsoy/shared';
import { useStore } from '../../store';
const icon = (n: string) => ({ focused }: { focused: boolean }) => <Icon name={(focused ? n : n + '-outline') as IconName} size={23} color={focused ? C.green : C.faint} />;
export default function TabsLayout() {
  const opts = useTabBarOptions();
  const { job } = useStore();
  return <Tabs screenOptions={opts}>
    <Tabs.Screen name="index" options={{ title: 'Buyurtma', tabBarIcon: icon('bicycle'), tabBarBadge: job?.assignment?.status === 'offered' ? '!' : undefined }} /><Tabs.Screen name="history" options={{ title: 'Tarix', tabBarIcon: icon('receipt') }} />
    <Tabs.Screen name="earnings" options={{ title: 'Daromad', tabBarIcon: icon('wallet') }} /><Tabs.Screen name="inbox" options={{ title: 'Xabarlar', tabBarIcon: icon('notifications') }} /><Tabs.Screen name="profile" options={{ title: 'Profil', tabBarIcon: icon('person') }} /></Tabs>;
}
