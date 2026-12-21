import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Button, Card, Confirm, ErrorText, H2, Input, Loading, MenuRow, Muted, Notice, Row, Screen, Sheet, errorText, pickSquarePhoto, request, toast, type Profile } from '@kosonsoy/shared';
import { useStore } from '../../store';

function Editor({ p, photo0, onClose }: { p: Profile; photo0: { uri: string; blob: Blob } | null; onClose: () => void }) {
  const { auth, setProfile } = useStore(), [f, setF] = useState({ firstName: p.firstName || '', lastName: p.lastName || '', phone: p.phone || '' });
  const [photo, setPhoto] = useState(photo0), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const pick = async () => { try { const x = await pickSquarePhoto(); if (x) setPhoto(x); } catch { setErr('Bu rasmni ochib bo‘lmadi. Boshqasini tanlang.'); } };
  const save = async () => { // muvaffaqiyatda yopiladi, xatoda ochiq qoladi
    setErr(''); setBusy(true);
    try {
      const token = await auth.token(); let next = { ...p, ...(await request<Profile>('/api/me', { method: 'PATCH', token, body: f })) }; setProfile(next);
      if (photo) { next = { ...next, ...(await request<Profile>('/api/me/avatar', { method: 'PUT', token, raw: photo.blob, contentType: 'image/jpeg' })) }; setProfile(next); }
      toast('Profil saqlandi'); onClose();
    } catch (e) { setErr('Saqlanmadi: ' + errorText(e)); setBusy(false); }
  };
  return <><View style={{ alignItems: 'center', gap: 8 }}><Avatar uri={photo?.uri || p.avatarUrl} size={108} onPress={pick} /><Muted>Almashtirish uchun rasmni bosing</Muted></View>
    <Input label="Ism" value={f.firstName} onChangeText={v => setF({ ...f, firstName: v })} maxLength={60} /><Input label="Familiya" value={f.lastName} onChangeText={v => setF({ ...f, lastName: v })} maxLength={60} />
    <Input label="Telefon" value={f.phone} onChangeText={v => setF({ ...f, phone: v })} keyboardType="phone-pad" placeholder="+998 90 123 45 67" /><ErrorText text={err} /><Button title="Saqlash" kind="yellow" busy={busy} onPress={save} /></>;
}
export default function ProfileTab() {
  const { auth, profile: p, profileError, loadProfile, unread, logout } = useStore(), [edit, setEdit] = useState<{ photo: { uri: string; blob: Blob } | null } | null>(null), [out, setOut] = useState(false);
  const quick = async () => { try { const x = await pickSquarePhoto(); if (x) setEdit({ photo: x }); } catch { toast('Bu rasmni ochib bo‘lmadi'); } };
  return <Screen tab title="Profil" onRefresh={loadProfile}>
    {!auth.userId ? <Card style={{ alignItems: 'center', paddingVertical: 24 }}><Avatar size={76} /><H2>Mehmon</H2><Muted style={{ textAlign: 'center' }}>Buyurtmalar tarixi va xabarlar uchun hisobingizga kiring</Muted><Button title="Kirish yoki ro‘yxatdan o‘tish" kind="yellow" onPress={() => router.push('/login')} /></Card>
      : !p ? profileError ? <Notice tone="bad" text={profileError}><Button small title="Qayta urinish" onPress={loadProfile} /></Notice> : <Loading />
        : <Card><Row style={{ gap: 16 }}><Avatar uri={p.avatarUrl} size={76} onPress={quick} /><View style={{ flex: 1 }}><H2 lines={2}>{[p.firstName, p.lastName].filter(Boolean).join(' ') || 'Ismingizni kiriting'}</H2><Muted lines={1}>{p.email}</Muted><Muted>{p.phone || 'Telefon kiritilmagan'}</Muted></View></Row>
          <Row><Button grow title="Tahrirlash" icon="create-outline" onPress={() => setEdit({ photo: null })} /><Button grow title="Chiqish" kind="ghost" icon="log-out-outline" onPress={() => setOut(true)} /></Row></Card>}
    <Card style={{ gap: 2 }}><MenuRow icon="receipt-outline" title="Buyurtmalar tarixi" onPress={() => router.push('/orders')} /><MenuRow icon="location-outline" title="Manzillarim" onPress={() => router.push('/addresses')} /><MenuRow icon="notifications-outline" title="Bildirishnomalar" badge={unread} onPress={() => router.push('/notifications')} />
      <MenuRow icon="shield-checkmark-outline" title="Maxfiylik siyosati" onPress={() => void Linking.openURL('https://kosonsoy-express1.vercel.app/privacy.html')} /></Card>
    <Sheet open={Boolean(p && edit)} onClose={() => setEdit(null)} title="Profilni tahrirlash">{p && edit ? <Editor p={p} photo0={edit.photo} onClose={() => setEdit(null)} /> : null}</Sheet>
    <Confirm open={out} onClose={() => setOut(false)} text="Hisobingizdan chiqasizmi?" yes="Chiqish" onYes={() => void logout()} /></Screen>;
}
