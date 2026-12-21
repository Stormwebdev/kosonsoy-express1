// Umumiy dizayn tizimi: yashil, oq va sariq Kosonsoy Express uslubi.
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { C, R, shadow } from './theme';
import type { Tone } from './status';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export const Icon = ({ name, size = 22, color = C.green }: { name: IconName; size?: number; color?: string }) => <Ionicons name={name} size={size} color={color} />;
const native = Platform.OS !== 'web';

// ---------- Matn ----------
type TP = { children: React.ReactNode; style?: StyleProp<TextStyle>; lines?: number };
export const H1 = ({ children, style, lines }: TP) => <Text numberOfLines={lines} accessibilityRole="header" style={[s.h1, style]}>{children}</Text>;
export const H2 = ({ children, style, lines }: TP) => <Text numberOfLines={lines} accessibilityRole="header" style={[s.h2, style]}>{children}</Text>;
export const B = ({ children, style, lines }: TP) => <Text numberOfLines={lines} style={[s.b, style]}>{children}</Text>;
export const P = ({ children, style, lines }: TP) => <Text numberOfLines={lines} style={[s.p, style]}>{children}</Text>;
export const Muted = ({ children, style, lines }: TP) => <Text numberOfLines={lines} style={[s.muted, style]}>{children}</Text>;

// ---------- Bosiladigan sirt (yengil siqilish animatsiyasi) ----------
export function Tap({ children, onPress, style, disabled, label, outer }: { children: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; disabled?: boolean; label?: string; outer?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(1)).current;
  const to = (x: number) => Animated.spring(v, { toValue: x, useNativeDriver: native, speed: 40, bounciness: 4 }).start();
  return <Pressable style={outer} onPress={onPress} disabled={disabled || !onPress} onPressIn={() => to(0.97)} onPressOut={() => to(1)}
    accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: Boolean(disabled) }}>
    <Animated.View style={[style, { transform: [{ scale: v }] }, disabled && { opacity: 0.5 }]}>{children}</Animated.View>
  </Pressable>;
}
type BtnKind = 'primary' | 'yellow' | 'ghost' | 'danger';
const KINDS: Record<BtnKind, [string, string]> = { primary: [C.green, '#fff'], yellow: [C.yellow, C.deep], ghost: [C.soft, C.green], danger: [C.redSoft, C.red] };
/** grow — qatorda teng bo'linib joylashadi. */
export function Button({ title, onPress, kind = 'primary', icon, busy, disabled, style, small, grow }: {
  title: string; onPress: () => void; kind?: BtnKind; icon?: IconName; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; small?: boolean; grow?: boolean;
}) {
  const [bg, fg] = KINDS[kind];
  return <Tap label={title} disabled={disabled || busy} onPress={() => { if (native) void Haptics.selectionAsync(); onPress(); }} outer={grow ? { flex: 1 } : undefined} style={[s.btn, small && s.btnSmall, { backgroundColor: bg }, style]}>
    {busy ? <ActivityIndicator color={fg} /> : <>{icon && <Icon name={icon} size={small ? 16 : 20} color={fg} />}<Text style={[s.btnText, small && { fontSize: 13 }, { color: fg }]}>{title}</Text></>}
  </Tap>;
}
const Dot = ({ n, inline }: { n: number; inline?: boolean }) => <View style={[s.dot, inline && { position: 'relative', top: 0, right: 0 }]}><Text style={s.dotText}>{n > 9 ? '9+' : n}</Text></View>;
export const IconButton = ({ name, onPress, label, color = C.green, bg = C.card, badge }: { name: IconName; onPress: () => void; label: string; color?: string; bg?: string; badge?: number }) =>
  <Tap label={label} onPress={onPress} style={[s.iconBtn, { backgroundColor: bg }]}><Icon name={name} color={color} />{badge ? <Dot n={badge} /> : null}</Tap>;

// ---------- Bloklar ----------
export const Card = ({ children, style, onPress, label }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) =>
  onPress ? <Tap onPress={onPress} label={label} style={[s.card, style]}>{children}</Tap> : <View style={[s.card, style]}>{children}</View>;
export const Row = ({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[s.row, style]}>{children}</View>;
const TONES: Record<Tone, [string, string]> = { ok: ['#e6f6ec', '#087443'], bad: [C.redSoft, C.red], warn: [C.warnSoft, C.warn], info: [C.infoSoft, C.info], mute: ['#eef1ee', C.sub] };
/** start — ustun ichida yakka turganda chapga tekislanadi. */
export const Badge = ({ text, tone = 'info', start }: { text: string; tone?: Tone; start?: boolean }) => <View style={[s.badge, start && { alignSelf: 'flex-start' }, { backgroundColor: TONES[tone][0] }]}><Text style={[s.badgeText, { color: TONES[tone][1] }]}>{text}</Text></View>;
export const Notice = ({ text, tone = 'warn', children }: { text: string; tone?: Tone; children?: React.ReactNode }) =>
  <View style={[s.notice, { backgroundColor: TONES[tone][0] }]}><Text style={{ color: TONES[tone][1], fontSize: 13, lineHeight: 19 }}>{text}</Text>{children}</View>;
export const Empty = ({ icon, title, text, action, onAction }: { icon: IconName; title: string; text?: string; action?: string; onAction?: () => void }) =>
  <View style={s.empty}><View style={s.emptyIcon}><Icon name={icon} size={38} /></View><H2 style={{ textAlign: 'center' }}>{title}</H2>
    {text ? <Muted style={{ textAlign: 'center' }}>{text}</Muted> : null}{action && onAction ? <Button title={action} onPress={onAction} style={{ marginTop: 8 }} /> : null}</View>;
export const Loading = ({ text }: { text?: string }) => <View style={s.empty}><ActivityIndicator size="large" color={C.green} />{text ? <Muted style={{ textAlign: 'center' }}>{text}</Muted> : null}</View>;

/** Mutlaqo dumaloq avatar: eni = bo'yi, rasm markazdan qirqiladi. */
export function Avatar({ uri, size = 64, onPress }: { uri?: string | null; size?: number; onPress?: () => void }) {
  const box = <View style={{ width: size, height: size }}>
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" contentPosition="center" transition={150} /> : <Icon name="person" size={size * 0.5} />}</View>
    {onPress && <View style={s.cam}><Icon name="camera" size={14} color={C.deep} /></View>}</View>;
  return onPress ? <Tap onPress={onPress} label="Rasmni almashtirish" outer={{ alignSelf: 'center' }}>{box}</Tap> : box;
}
export const Photo = ({ uri, style }: { uri?: string | null; style?: any }) => uri
  ? <Image source={{ uri }} style={[{ backgroundColor: C.soft }, style]} contentFit="cover" transition={200} recyclingKey={uri} />
  : <View style={[{ backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' }, style]}><Icon name="image-outline" size={30} color={C.faint} /></View>;
export function Chips<T extends string>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
    {items.map(([k, l]) => <Tap key={k} label={l} onPress={() => onChange(k)} style={[s.chip, value === k && { backgroundColor: C.green, borderColor: C.green }]}><Text style={[s.chipText, value === k && { color: '#fff' }]}>{l}</Text></Tap>)}</ScrollView>;
}
export const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) =>
  <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}><Text style={strong ? s.b : s.muted}>{label}</Text><Text style={[s.b, { flexShrink: 1, textAlign: 'right' }, strong && { fontSize: 18, color: C.green }]}>{value}</Text></Row>;
export const MenuRow = ({ icon, title, hint, onPress, badge }: { icon: IconName; title: string; hint?: string; onPress: () => void; badge?: number }) =>
  <Tap onPress={onPress} label={title} style={s.menu}><View style={s.menuIcon}><Icon name={icon} size={20} /></View>
    <View style={{ flex: 1 }}><B>{title}</B>{hint ? <Muted>{hint}</Muted> : null}</View>{badge ? <Dot n={badge} inline /> : null}<Icon name="chevron-forward" size={18} color={C.faint} /></Tap>;
export const Toggle = ({ title, hint, value, onChange, disabled }: { title: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) =>
  <Row style={{ paddingVertical: 6, justifyContent: 'space-between' }}><View style={{ flex: 1 }}><B>{title}</B>{hint ? <Muted>{hint}</Muted> : null}</View>
    <Switch accessibilityLabel={title} value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: C.bright, false: '#cfd8d0' }} thumbColor="#fff" /></Row>;

export function Input({ label, style, ...p }: TextInputProps & { label?: string }) {
  const [focus, setFocus] = useState(false);
  return <View style={{ gap: 6 }}>{label ? <Text style={s.label}>{label}</Text> : null}
    <TextInput accessibilityLabel={label || p.placeholder} placeholderTextColor={C.faint} {...p} onFocus={e => { setFocus(true); p.onFocus?.(e); }} onBlur={e => { setFocus(false); p.onBlur?.(e); }}
      style={[s.input, p.multiline && { minHeight: 76, textAlignVertical: 'top' }, focus && { borderColor: C.bright, backgroundColor: '#fff' }, style]} /></View>;
}
export const ErrorText = ({ text }: { text?: string }) => text ? <Text accessibilityRole="alert" style={s.err}>{text}</Text> : null;

// ---------- Ekran ----------
export function Screen({ title, sub, back, right, children, scroll = true, onRefresh, footer, tab }: {
  title?: string; sub?: string; back?: boolean; right?: React.ReactNode; children: React.ReactNode; scroll?: boolean; onRefresh?: () => Promise<unknown> | void; footer?: React.ReactNode; tab?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const refresh = async () => { setBusy(true); try { await onRefresh?.(); } finally { setBusy(false); } };
  return <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={tab ? ['top'] : ['top', 'bottom']}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {title !== undefined && <Row style={s.head}>
        {back && <IconButton name="chevron-back" label="Orqaga" onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }} />}
        <View style={{ flex: 1 }}><H1 lines={1}>{title}</H1>{sub ? <Muted lines={1}>{sub}</Muted> : null}</View>{right}</Row>}
      {scroll ? <ScrollView style={{ flex: 1 }} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        refreshControl={onRefresh ? <RefreshControl refreshing={busy} onRefresh={refresh} colors={[C.green]} tintColor={C.green} /> : undefined}>{children}</ScrollView> : <View style={{ flex: 1 }}>{children}</View>}
      {footer ? <View style={s.footer}>{footer}</View> : null}
    </KeyboardAvoidingView></SafeAreaView>;
}
/** Pastdan chiqadigan oyna. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const i = useSafeAreaInsets();
  return <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: '#06231c99' }]} onPress={onClose} accessibilityLabel="Fon" />
      <View style={[s.sheet, { paddingBottom: i.bottom + 16 }]}><Row><H2 style={{ flex: 1 }}>{title}</H2><IconButton name="close" label="Oynani yopish" onPress={onClose} bg={C.soft} /></Row>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 4 }} showsVerticalScrollIndicator={false}>{children}</ScrollView></View>
    </KeyboardAvoidingView></Modal>;
}
/** Tasdiqlash oynasi (barcha platformalarda bir xil). */
export function Confirm({ text, onYes, onClose, yes = 'Ha', danger, open }: { open: boolean; text: string; onYes: () => void; onClose: () => void; yes?: string; danger?: boolean }) {
  return <Sheet open={open} onClose={onClose} title="Tasdiqlang"><P>{text}</P>
    <Row><Button grow title="Yo‘q" kind="ghost" onPress={onClose} /><Button grow title={yes} kind={danger ? 'danger' : 'primary'} onPress={() => { onClose(); onYes(); }} /></Row></Sheet>;
}

// ---------- Qisqa xabar (toast) ----------
let show: ((t: string) => void) | null = null;
export const toast = (t: string) => show?.(t);
export function ToastHost() {
  const [text, setText] = useState(''), v = useRef(new Animated.Value(0)).current, i = useSafeAreaInsets(), timer = useRef<any>(null);
  useEffect(() => {
    show = t => {
      setText(t); clearTimeout(timer.current);
      Animated.spring(v, { toValue: 1, useNativeDriver: native }).start();
      timer.current = setTimeout(() => Animated.timing(v, { toValue: 0, duration: 200, useNativeDriver: native }).start(), 3200);
    };
    return () => { show = null; clearTimeout(timer.current); };
  }, [v]);
  return <Animated.View accessibilityLiveRegion="polite" style={[s.toast, { pointerEvents: 'none', top: i.top + 10, opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] }) }] }]}>
    <Text style={{ color: '#fff', fontWeight: '700', textAlign: 'center' }}>{text}</Text></Animated.View>;
}

const s = StyleSheet.create({
  h1: { fontSize: 24, fontWeight: '800', color: C.text, letterSpacing: -0.5 }, h2: { fontSize: 18, fontWeight: '800', color: C.text }, b: { fontSize: 15, fontWeight: '700', color: C.text },
  p: { fontSize: 14, lineHeight: 20, color: C.text }, muted: { fontSize: 13, lineHeight: 18, color: C.sub }, label: { fontSize: 13, fontWeight: '700', color: C.sub }, err: { color: C.red, fontSize: 13, lineHeight: 18 },
  btn: { minHeight: 50, borderRadius: R.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18 },
  btnSmall: { minHeight: 40, paddingHorizontal: 13, borderRadius: R.sm }, btnText: { fontSize: 15, fontWeight: '800', textAlign: 'center', flexShrink: 1 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 1, right: 0, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#e5484d', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }, dotText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: 16, gap: 8, borderWidth: 1, borderColor: C.line, ...shadow }, row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: { borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 4 }, badgeText: { fontSize: 11, fontWeight: '800' }, notice: { borderRadius: R.md, padding: 13, gap: 10 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 46, paddingHorizontal: 24 }, emptyIcon: { width: 78, height: 78, borderRadius: 39, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  cam: { position: 'absolute', right: -3, bottom: -3, width: 28, height: 28, borderRadius: 14, backgroundColor: C.yellow, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  chip: { borderRadius: R.pill, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, paddingHorizontal: 15, paddingVertical: 10 }, chipText: { fontSize: 13, fontWeight: '700', color: C.sub },
  menu: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 8 }, menuIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  input: { borderWidth: 1.5, borderColor: C.line, borderRadius: R.sm, backgroundColor: '#fbfcfa', paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text },
  head: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, minHeight: 60 }, body: { padding: 16, paddingTop: 6, gap: 14, paddingBottom: 32 },
  footer: { padding: 14, backgroundColor: C.card, borderTopWidth: 1, borderColor: C.line, gap: 8 }, sheet: { backgroundColor: C.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, gap: 12, maxHeight: '88%' },
  toast: { position: 'absolute', left: 24, right: 24, backgroundColor: C.deep, borderRadius: R.md, paddingVertical: 13, paddingHorizontal: 18, zIndex: 999, elevation: 12 },
});
