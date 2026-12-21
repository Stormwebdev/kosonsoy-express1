import '../gps'; // fon GPS vazifasi ilova ishga tushishi bilan e'lon qilinadi
import React, { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, Button, C, Card, Empty, Loading, LoginForm, Notice, Screen, ToastHost, initSound, onNotificationTap } from '@kosonsoy/shared';
import { StoreProvider, useStore } from '../store';

function Gate() {
  const { auth, me, meError, notCourier, loadMe, register, logout } = useStore();
  useEffect(() => onNotificationTap(() => router.navigate('/')), []);
  if (!auth.ready) return <Screen>{auth.error ? <Notice tone="bad" text={auth.error}><Button title="Qayta urinish" onPress={auth.retry} /></Notice> : <Loading text="Ulanmoqda… Birinchi ochilish biroz cho‘zilishi mumkin." />}</Screen>;
  if (!auth.userId) return <Screen><LoginForm courier logo={require('../../assets/logo.png')} title="Kuryer ilovasi" hint="Buyurtmalar, navigatsiya va daromad" onLogin={auth.signIn} onRegister={register} /></Screen>;
  if (notCourier) return <Screen><Card><Empty icon="alert-circle-outline" title="Bu hisob kuryer emas" text="Bu email bilan kuryer sifatida ro‘yxatdan o‘tilmagan." action="Boshqa hisob bilan kirish" onAction={() => void logout()} /></Card></Screen>;
  if (!me) return <Screen>{meError ? <Notice tone="bad" text={meError}><Button title="Qayta urinish" onPress={loadMe} /></Notice> : <Loading />}</Screen>;
  if (me.status !== 'approved') return <Screen onRefresh={loadMe}><Card><Empty icon={me.status === 'pending' ? 'hourglass-outline' : 'ban-outline'} title={me.status === 'pending' ? 'Tasdiqlash kutilmoqda' : 'Hisob bloklangan'} text={me.status === 'pending' ? 'Administrator hisobingizni tekshirmoqda.' : me.blockedReason || 'Administrator bilan bog‘laning.'} />
    <Button title="Holatni tekshirish" onPress={loadMe} /><Button title="Chiqish" kind="ghost" onPress={() => void logout()} /></Card></Screen>;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}><Stack.Screen name="(tabs)" /><Stack.Screen name="navigation" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} /></Stack>;
}
export default function Layout() {
  useEffect(() => { void initSound(require('../../assets/alert.wav')); }, []);
  return <AuthProvider app="courier"><StoreProvider><StatusBar style="dark" /><Gate /><ToastHost /></StoreProvider></AuthProvider>;
}
