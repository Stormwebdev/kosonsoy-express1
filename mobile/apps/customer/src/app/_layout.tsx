import React, { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, C, ToastHost, initSound, onNotificationTap } from '@kosonsoy/shared';
import { StoreProvider } from '../store';

export default function Layout() {
  useEffect(() => { void initSound(require('../../assets/alert.wav')); }, []);
  // Xabar bosilganda aynan shu buyurtma ochiladi
  useEffect(() => onNotificationTap(d => { const id = typeof d.publicId === 'string' ? d.publicId : ''; router.push(id ? `/order/${id}` : '/notifications'); }), []);
  return <AuthProvider app="customer"><StoreProvider>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'slide_from_right' }}>
      <Stack.Screen name="(tabs)" /><Stack.Screen name="login" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
    </Stack><ToastHost /></StoreProvider></AuthProvider>;
}
