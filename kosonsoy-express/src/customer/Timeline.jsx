// Buyurtma holati timeline: 7 bosqich, backenddagi haqiqiy holat va vaqtlar bilan.
// Mobil (≤640px) — vertikal, kattaroq ekranlarda — gorizontal. Chiziq doiralar markazidan o'tadi
// va joriy bosqichgacha to'ladi. Bekor qilingan buyurtma — alohida ko'rinish.
import React from 'react';
import './timeline.css';

export const STEPS = [
  { status: 'Qabul qilindi', icon: '✓', label: 'Qabul qilindi' },
  { status: 'Tayyorlanmoqda', icon: '🍳', label: 'Tayyorlanmoqda' },
  { status: 'Kuryerga biriktirildi', icon: '🧑', label: 'Kuryerga biriktirildi' },
  { status: 'Kuryer qabul qildi', icon: '👍', label: 'Kuryer qabul qildi' },
  { status: 'Kuryer yo‘lga chiqdi', icon: '🛵', label: 'Kuryer yo‘lga chiqdi' },
  { status: 'Yetkazilmoqda', icon: '📍', label: 'Yetkazilmoqda' },
  { status: 'Yetkazildi', icon: '🏠', label: 'Yetkazildi' },
];
const LEGACY = { 'Kuryerga topshirildi': 'Kuryer yo‘lga chiqdi' };

export function stepIndex(status) {
  return STEPS.findIndex(s => s.status === (LEGACY[status] || status));
}

const fmtTime = at => at ? new Date(at).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';

export function Timeline({ status, timeline = [], compact = false }) {
  const times = Object.fromEntries(timeline.map(t => [LEGACY[t.status] || t.status, t.at]));
  if (status === 'Bekor qilindi') {
    // Bekor qilinishidan oldingi oxirgi bosqich
    const reached = STEPS.filter(s => times[s.status]).pop();
    return (
      <div className="ke-tl-cancel" role="status">
        <span className="ke-tl-cancel-ic">✕</span>
        <div>
          <b>Buyurtma bekor qilindi</b>
          <small>{times['Bekor qilindi'] ? fmtTime(times['Bekor qilindi']) : ''}{reached ? ` · oxirgi bosqich: ${reached.label}` : ''}</small>
        </div>
      </div>
    );
  }
  const cur = Math.max(0, stepIndex(status));
  const progress = cur / (STEPS.length - 1);
  return (
    <ol className={'ke-tl' + (compact ? ' compact' : '')} style={{ '--p': progress, '--n': STEPS.length }} aria-label={`Buyurtma holati: ${status}`}>
      <span className="ke-tl-track" aria-hidden="true"><i /></span>
      {STEPS.map((s, i) => {
        const state = i < cur || (i === cur && i === STEPS.length - 1) ? 'done' : i === cur ? 'current' : 'todo';
        return (
          <li key={s.status} className={state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="ke-tl-dot">{state === 'done' && i !== STEPS.length - 1 ? '✓' : s.icon}</span>
            <span className="ke-tl-text"><b>{s.label}</b>{times[s.status] && state !== 'todo' && <small>{fmtTime(times[s.status])}</small>}</span>
          </li>
        );
      })}
    </ol>
  );
}
