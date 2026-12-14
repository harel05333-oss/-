import type { Locale } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

/** 250 -> "4:10" (minutes:seconds per km). */
export function formatPace(secPerKm: number | null | undefined): string {
  if (secPerKm == null || !isFinite(secPerKm) || secPerKm <= 0) return '--:--';
  const s = Math.round(secPerKm);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

/** 3725 -> "1:02:05", 125 -> "2:05". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** 400 -> "400 m", 5000 -> "5 km", 1500 -> "1.5 km" (Hebrew units when he). */
export function formatDistance(meters: number, locale: Locale = 'en'): string {
  const km = locale === 'he' ? 'ק"מ' : 'km';
  const m = locale === 'he' ? "מ'" : 'm';
  if (meters < 1000) return `${Math.round(meters)} ${m}`;
  const v = meters / 1000;
  const txt = Number.isInteger(v) ? String(v) : v.toFixed(v < 10 ? 2 : 1).replace(/\.?0+$/, '');
  return `${txt} ${km}`;
}

/** Short human duration: 90 -> "90 sec", 600 -> "10 min", 750 -> "12:30 min". */
export function formatShortTime(seconds: number, locale: Locale = 'en'): string {
  const min = locale === 'he' ? "דק'" : 'min';
  const sec = locale === 'he' ? "שנ'" : 'sec';
  if (seconds < 120 && seconds % 60 !== 0) return `${seconds} ${sec}`;
  if (seconds % 60 === 0) return `${seconds / 60} ${min}`;
  return `${formatClock(seconds)} ${min}`;
}

/** "4:10" or "4.10" or "250" -> 250 seconds per km. Returns null when unreadable. */
export function parsePace(text: string): number | null {
  const t = text.trim().replace('.', ':');
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const sec = Number(m[2]);
  if (sec >= 60) return null;
  return Number(m[1]) * 60 + sec;
}

/** Sunday of the week that contains `date` (weeks run Sunday to Saturday). */
export function weekStart(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d;
}

/** Date -> "2026-12-14" (UTC calendar day). */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDay(d);
}

/** Today's calendar day in Israel, as "YYYY-MM-DD". */
export function todayInIsrael(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * What the coach types for a time: "10" = 10 minutes, "1:30" = 1 min 30 s,
 * "1:05:00" = 1 h 5 min. Returns seconds, or null when unreadable.
 */
export function parseClock(text: string): number | null {
  const t = text.trim().replace(/\./g, ':');
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t) * 60;
  const parts = t.split(':');
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  if (nums.slice(1).some((n) => n >= 60)) return null;
  return nums.reduce((acc, n) => acc * 60 + n, 0);
}
