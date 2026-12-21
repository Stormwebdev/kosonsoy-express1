import React, { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, Button, C, Card, Empty, Loading, LoginForm, Notice, Screen, ToastHost, initSound, onNotificationTap } from '@kosonsoy/shared';
import { StoreProvider, useStore } from '../store';

function Gate() {
  const { auth, me, error, forbidden, loadMe, logout } = useStore(), entered = me !== null;
  useEffect(() => entered ? onNotificationTap(d => { if (typeof d.orderId === 'string') router.push(`/order/${d.orderId}`); }) : undefined, [entered]);
  if (!auth.ready) return <Screen>{auth.error ? <Notice tone="bad" text={auth.error}><Button title="Qayta urinish" onPress={auth.retry} /></Notice> : <Loading text="Ulanmoqda… Birinchi ochilish biroz cho‘zilishi mumkin." />}</Screen>;
  if (!auth.userId) return <Screen><LoginForm logo={require('../../assets/logo.png')} title="Admin ilovasi" hint="Faqat administrator hisobi bilan" onLogin={auth.signIn} /></Screen>;
  if (forbidden) return <Screen><Card><Empty icon="lock-closed-outline" title="Admin huquqi yo‘q" text="Bu hisobga administrator roli berilmagan." action="Boshqa hisob bilan kirish" onAction={() => void logout()} /></Card></Screen>;
  if (!me) return <Screen>{error ? <Notice tone="bad" text={error}><Button title="Qayta urinish" onPress={loadMe} /></Notice> : <Loading />}</Screen>;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }} />;
}
export default function Layout() {
  useEffect(() => { void initSound(require('../../assets/alert.wav')); }, []);
  return <AuthProvider app="admin"><StoreProvider><StatusBar style="dark" /><Gate /><ToastHost /></StoreProvider></AuthProvider>;
}
