import React, { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { router } from 'expo-router';
import { B, Badge, Button, C, Card, Empty, Loading, Muted, Notice, P, Row, Screen, Toggle, fmtDate, isSoundOn, playAlert, request, setSoundOn } from '@kosonsoy/shared';
import { useStore } from '../store';
export default function Notifications() {
  const { auth, notices, unread, loadNotices, push, enablePush } = useStore(), [sound, setSound] = useState(isSoundOn()), [fresh, setFresh] = useState<Set<number>>(new Set());
  useEffect(() => { // ko'rilgan xabarlar o'qilgan bo'ladi, lekin shu tashrifda "Yangi" belgisi qoladi
    if (!unread || !notices) return;
    setFresh(s => new Set([...s, ...notices.filter(n => !n.read).map(n => n.id)]));
    void (async () => { try { await request('/api/me/notifications/read', { method: 'POST', token: await auth.token() }); await loadNotices(); } catch { /* keyingi safar */ } })();
  }, [unread, notices]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Screen back title="Bildirishnomalar" onRefresh={loadNotices}>
    <Card><Toggle title="Xabar ovozi" hint="Yangi xabar kelganda" value={sound} onChange={v => { setSound(v); void setSoundOn(v).then(() => { if (v) playAlert(); }); }} /></Card>
    {push === 'denied' && <Notice text="Telefon sozlamalarida bildirishnomalarga ruxsat berilmagan."><Button small title="Sozlamalarni ochish" onPress={() => void Linking.openSettings()} /></Notice>}
    {push === 'not_configured' && <Muted>Hozircha xabarlar ilova ochiq turganda keladi.</Muted>}
    {!auth.userId ? <Empty icon="notifications-outline" title="Xabarlar uchun kiring" text="Buyurtma holati o‘zgarganda shu yerda xabar olasiz." action="Kirish" onAction={() => router.push('/login')} /> : !notices ? <Loading /> : !notices.length ? <Empty icon="notifications-outline" title="Hozircha xabar yo‘q" /> :
      notices.map(n => { const isNew = !n.read || fresh.has(n.id); return <Card key={n.id} label={n.title} style={isNew ? { backgroundColor: '#fffbea', borderColor: '#f3dc92' } : undefined} onPress={n.publicId ? () => router.push(`/order/${n.publicId}`) : undefined}>
        <Row><B style={{ flex: 1 }}>{n.title}</B>{isNew && <Badge text="Yangi" tone="ok" />}</Row><P>{n.body}</P><Muted style={{ color: C.faint }}>{fmtDate(n.createdAt)}</Muted></Card>; })}
    {push === 'denied' && <Button kind="ghost" title="Qayta tekshirish" onPress={() => void enablePush()} />}</Screen>;
}
