import React, { useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { errorText } from './api';
import { Button, Card, Chips, ErrorText, H1, Input, Muted } from './ui';
import { VEHICLES } from './format';

export type RegisterData = { email: string; password: string; firstName: string; lastName: string; phone: string; vehicleType: string };
/** Kirish / ro'yxatdan o'tish formasi (uchala ilova uchun). onRegister berilmasa — faqat kirish. */
export function LoginForm({ logo, title, hint, onLogin, onRegister, courier }: {
  logo?: number; title: string; hint?: string; onLogin: (email: string, password: string) => Promise<void>; onRegister?: (d: RegisterData) => Promise<void>; courier?: boolean;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login'), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [f, setF] = useState<RegisterData>({ email: '', password: '', firstName: '', lastName: '', phone: '', vehicleType: 'motorcycle' });
  const set = (k: keyof RegisterData) => (v: string) => setF(x => ({ ...x, [k]: v }));
  const reg = mode === 'register';
  const submit = async () => {
    setErr('');
    if (!f.email.trim() || !f.password) { setErr('Email va parolni kiriting.'); return; }
    if (reg && !f.firstName.trim()) { setErr('Ismingizni kiriting.'); return; }
    if (reg && (f.password.length < 8 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password))) { setErr('Parol kamida 8 belgi, harf va raqamdan iborat bo‘lsin.'); return; }
    setBusy(true);
    try { if (reg) await onRegister!(f); else await onLogin(f.email, f.password); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  return <Card style={{ gap: 14 }}>
    <View style={{ alignItems: 'center', gap: 6 }}>
      {logo ? <View style={{ backgroundColor: '#07543f', borderRadius: 16, paddingHorizontal: 16, paddingVertical: 8 }}><Image source={logo} style={{ width: 168, height: 57 }} contentFit="contain" /></View> : null}
      <H1 style={{ textAlign: 'center' }}>{title}</H1>{hint ? <Muted style={{ textAlign: 'center' }}>{hint}</Muted> : null}</View>
    {onRegister && <Chips items={[['login', 'Kirish'], ['register', courier ? 'Kuryer bo‘lish' : 'Ro‘yxatdan o‘tish']]} value={mode} onChange={v => { setMode(v); setErr(''); }} />}
    {reg && <>
      <Input label="Ism" value={f.firstName} onChangeText={set('firstName')} maxLength={60} autoComplete="given-name" />
      <Input label="Familiya" value={f.lastName} onChangeText={set('lastName')} maxLength={60} autoComplete="family-name" />
      <Input label={courier ? 'Telefon' : 'Telefon (ixtiyoriy)'} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="+998 90 123 45 67" autoComplete="tel" />
      {courier && <Chips items={Object.entries(VEHICLES)} value={f.vehicleType} onChange={set('vehicleType')} />}</>}
    <Input label="Email" value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />
    <Input label="Parol" value={f.password} onChangeText={set('password')} secureTextEntry autoCapitalize="none" autoComplete={reg ? 'new-password' : 'current-password'} onSubmitEditing={submit} />
    <ErrorText text={err} /><Button title={reg ? 'Hisob yaratish' : 'Hisobga kirish'} onPress={submit} busy={busy} kind="yellow" />
    {reg && courier ? <Muted>Ro‘yxatdan o‘tgach, administrator hisobingizni tasdiqlaydi.</Muted> : null}
  </Card>;
}
