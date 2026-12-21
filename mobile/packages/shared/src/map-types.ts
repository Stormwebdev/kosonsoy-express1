import type { StyleProp, ViewStyle } from 'react-native';
import type { LatLng } from './types';

export type MarkerKind = 'home' | 'order' | 'orderNew' | 'place' | 'courier' | 'free' | 'busy' | 'offline' | 'me';
export type MapMarker = LatLng & { id: string; kind: MarkerKind; label?: string; heading?: number | null; dim?: boolean; selected?: boolean };
export type MapProps = {
  markers: MapMarker[]; route?: [number, number][]; dashed?: boolean;
  /** Xarita faqat fitKey o'zgarganda qayta moslanadi — har GPS yangilanishida sakramaydi. */
  fitKey?: string; fit?: LatLng[]; follow?: LatLng | null;
  onPick?: (p: LatLng) => void; onMarker?: (id: string) => void; onDrag?: () => void; style?: StyleProp<ViewStyle>;
};
export const mapState = (p: MapProps) => ({
  markers: p.markers, route: p.route, dashed: p.dashed, fitKey: p.fitKey ?? 'once', fit: (p.fit ?? p.markers).map(m => [m.lat, m.lng]),
  follow: p.follow ? [p.follow.lat, p.follow.lng] : null, pickable: Boolean(p.onPick),
});
export function handleMessage(raw: string, p: MapProps, onReady: () => void) {
  let m: any;
  try { m = JSON.parse(raw); } catch { return; }
  if (m.type === 'ready') onReady();
  else if (m.type === 'pick') p.onPick?.({ lat: m.lat, lng: m.lng });
  else if (m.type === 'marker') p.onMarker?.(m.id);
  else if (m.type === 'drag') p.onDrag?.();
}
