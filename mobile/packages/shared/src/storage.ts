// Sessiya saqlash: telefonda Keychain/Keystore (expo-secure-store). Bitta yozuv ~2 KB bilan cheklangani uchun bo'laklarga bo'linadi.
import * as SecureStore from 'expo-secure-store';

const SIZE = 1800;
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }; // ekran qulflanganda ham fon GPS'i token o'qiy oladi

async function removeFrom(key: string, from: number) {
  for (let i = from; i < 20; i++) { if ((await SecureStore.getItemAsync(`${key}.${i}`, opts)) == null) return; await SecureStore.deleteItemAsync(`${key}.${i}`, opts); }
}
export const sessionStorage = {
  async getItem(key: string) {
    const n = Number(await SecureStore.getItemAsync(`${key}.n`, opts));
    if (!n) return null;
    const parts = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`, opts)));
    return parts.some(p => p == null) ? null : parts.join('');
  },
  async setItem(key: string, value: string) {
    const n = Math.ceil(value.length / SIZE);
    for (let i = 0; i < n; i++) await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * SIZE, (i + 1) * SIZE), opts);
    await SecureStore.setItemAsync(`${key}.n`, String(n), opts);
    await removeFrom(key, n);
  },
  async removeItem(key: string) { await SecureStore.deleteItemAsync(`${key}.n`, opts); await removeFrom(key, 0); },
};
