import React from 'react';
import { StyleSheet, View } from 'react-native';
import { FLOW, STATUS_ICON } from './status';
import { fmtDate } from './format';
import { B, Icon, Muted, Notice, type IconName } from './ui';
import { C } from './theme';

/** Buyurtma holatlari (vertikal). */
export function Timeline({ status, timeline = [] }: { status: string; timeline?: { status: string; at: string }[] }) {
  if (status === 'Bekor qilindi') return <Notice tone="bad" text="Buyurtma bekor qilindi." />;
  const cur = FLOW.indexOf(status === 'Kuryerga topshirildi' ? 'Kuryer yo‘lga chiqdi' : status);
  const at = Object.fromEntries(timeline.map(t => [t.status, t.at]));
  return <View>{FLOW.map((x, i) => {
    const done = i < cur || status === 'Yetkazildi', now = i === cur && !done;
    return <View key={x} style={{ flexDirection: 'row', gap: 12, minHeight: 50 }}>
      <View style={{ alignItems: 'center' }}>
        <View style={[s.dot, done && { backgroundColor: C.bright, borderColor: C.bright }, now && { borderColor: C.bright, borderWidth: 3, backgroundColor: '#fff' }]}>
          <Icon name={(done ? 'checkmark' : STATUS_ICON[x]) as IconName} size={16} color={done ? '#fff' : now ? C.bright : C.faint} /></View>
        {i < FLOW.length - 1 && <View style={[s.line, done && { backgroundColor: C.bright }]} />}</View>
      <View style={{ paddingTop: 4 }}><B style={!done && !now ? { color: C.faint, fontWeight: '600' } : null}>{x}</B>{at[x] && (done || now) ? <Muted>{fmtDate(at[x])}</Muted> : null}</View></View>;
  })}</View>;
}
const s = StyleSheet.create({
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: C.line, backgroundColor: '#f1f4f0', alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, width: 3, backgroundColor: C.line, marginVertical: 1 },
});
