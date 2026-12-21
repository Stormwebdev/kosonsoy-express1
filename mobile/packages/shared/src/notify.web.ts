import type { Role } from './types';
export type PushState = 'on' | 'denied' | 'not_configured';
export const requestNotifications = async () => false;
export const presentLocal = async (_t: string, _b: string, _d?: Record<string, string>) => {};
export const registerPush = async (_app: Role, _t: string): Promise<PushState> => 'not_configured';
export const unregisterPush = async (_t: string | null) => {};
export const onNotificationTap = (_cb: (d: Record<string, any>) => void) => () => {};
export const onNotificationReceived = (_cb: () => void) => () => {};
