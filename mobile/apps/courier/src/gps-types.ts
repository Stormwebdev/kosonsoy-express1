export type Fix = { lat: number; lng: number; accuracy: number | null; heading: number | null; speed: number | null; recordedAt: string };
export type Mode = 'order' | 'idle';
export type StartResult = 'ok' | 'denied' | 'blocked' | 'services_off';
