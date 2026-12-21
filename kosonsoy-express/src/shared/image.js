/** Profil rasmi: markazdan kvadrat qilib qirqiladi va kichraytiriladi (telefon kamerasi rasmlari 2 MB chegaraga sig'ishi uchun). */
export async function squareJpeg(file, size = 512) {
  if (file.type && !file.type.startsWith('image/')) throw new Error('Faqat rasm faylini tanlang.');
  if (file.size > 30 * 1024 * 1024) throw new Error('Rasm juda katta (30 MB dan oshmasin).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Bu rasmni ochib bo‘lmadi. JPG, PNG yoki WEBP tanlang.')); i.src = url; });
    const s = Math.min(img.naturalWidth, img.naturalHeight), out = Math.min(size, s);
    const c = document.createElement('canvas'); c.width = c.height = out;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, out, out);
    g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, out, out);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
    if (!blob) throw new Error('Rasmni tayyorlab bo‘lmadi. Boshqa rasm tanlang.');
    return blob;
  } finally { URL.revokeObjectURL(url); }
}
