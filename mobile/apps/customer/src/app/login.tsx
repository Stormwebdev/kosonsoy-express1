import React from 'react';
import { router } from 'expo-router';
import { Button, LoginForm, Notice, Screen, toast } from '@kosonsoy/shared';
import { useStore } from '../store';
export default function Login() {
  const { auth, register } = useStore(), done = (t: string) => { toast(t); if (router.canGoBack()) router.back(); else router.replace('/'); };
  return <Screen back title="Hisob">{auth.error ? <Notice tone="bad" text={auth.error}><Button small title="Qayta urinish" onPress={auth.retry} /></Notice> : null}
    <LoginForm logo={require('../../assets/logo.png')} title="Kosonsoy Express" hint="Buyurtma tarixi, manzillar va xabarlar bitta hisobda" onLogin={async (e, p) => { await auth.signIn(e, p); done('Xush kelibsiz!'); }} onRegister={async d => { await register(d); done('Ro‘yxatdan o‘tdingiz!'); }} /></Screen>;
}
