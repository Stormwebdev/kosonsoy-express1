import React, { useState } from 'react';
import { View } from 'react-native';
import { Avatar, Button, Card, Chips, Confirm, ErrorText, H2, Input, Muted, Row, Screen, Sheet, Toggle, VEHICLES, errorText, isSoundOn, pickSquarePhoto, playAlert, request, setSoundOn, toast, type Courier } from '@kosonsoy/shared';
import { useStore } from '../../store';
export default function Profile() {
  const { auth, me, setMe, loadMe, logout, accepted, push } = useStore(), c = me!, [f, setF] = useState<Pick<Courier, 'firstName' | 'lastName' | 'phone' | 'vehicleType'> | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [out, setOut] = useState(false), [sound, setSound] = useState(isSoundOn());
  const photo = async () => { try { const x = await pickSquarePhoto(); if (!x) return; setMe(await request<Courier>('/api/courier/me/avatar', { method: 'PUT', token: await auth.token(), raw: x.blob, contentType: 'image/jpeg' })); toast('Rasm yangilandi'); } catch (e) { toast(errorText(e)); } };
  const save = async () => { setErr(''); setBusy(true); try { setMe(await request<Courier>('/api/courier/me', { method: 'PATCH', token: await auth.token(), body: f })); setF(null); toast('Saqlandi'); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } };
  return <Screen tab title="Profil" onRefresh={loadMe}><Card><Row style={{ gap: 16 }}><Avatar uri={c.avatarUrl} size={78} onPress={photo} /><View style={{ flex: 1 }}><H2>{c.firstName} {c.lastName}</H2><Muted>{c.phone}</Muted><Muted>{VEHICLES[c.vehicleType]} · {c.kind === 'internal' ? 'O‘zimizning kuryer' : 'Tashqi kuryer'}</Muted></View></Row>
    <Button title="Tahrirlash" icon="create-outline" onPress={() => { setErr(''); setF({ firstName: c.firstName, lastName: c.lastName, phone: c.phone, vehicleType: c.vehicleType }); }} /></Card>
    <Card><Toggle title="Buyurtma ovozi" hint="Yangi buyurtma kelganda" value={sound} onChange={v => { setSound(v); void setSoundOn(v).then(() => { if (v) playAlert(); }); }} />{push === 'not_configured' && <Muted>GPS yoqiq turganda yangi buyurtma xabari ekran o‘chiq bo‘lsa ham keladi.</Muted>}{push === 'denied' && <Muted>Bildirishnomalarga ruxsat berilmagan — telefon sozlamalarida yoqing.</Muted>}</Card>
    <Button title="Chiqish" kind="ghost" icon="log-out-outline" onPress={() => accepted ? toast('Avval faol buyurtmani yakunlang') : setOut(true)} />
    <Confirm open={out} onClose={() => setOut(false)} text="Hisobdan chiqasizmi? Joylashuv kuzatuvi ham to‘xtaydi." yes="Chiqish" onYes={() => void logout()} />
    <Sheet open={Boolean(f)} onClose={() => setF(null)} title="Ma’lumotlarni tahrirlash">{f && <><Input label="Ism" value={f.firstName} onChangeText={v => setF({ ...f, firstName: v })} /><Input label="Familiya" value={f.lastName} onChangeText={v => setF({ ...f, lastName: v })} /><Input label="Telefon" value={f.phone} onChangeText={v => setF({ ...f, phone: v })} keyboardType="phone-pad" />
      <Chips items={Object.entries(VEHICLES)} value={f.vehicleType} onChange={v => setF({ ...f, vehicleType: v })} /><ErrorText text={err} /><Button title="Saqlash" kind="yellow" busy={busy} onPress={save} /></>}</Sheet></Screen>;
}
