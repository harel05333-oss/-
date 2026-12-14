// Colours follow the Team Harel site: dark navy with a bright blue accent.
export const colors = {
  bg: '#0a0c10',
  card: '#111827',
  cardRaised: '#1a2233',
  border: '#243049',
  text: '#ffffff',
  textMuted: '#9ca3af',
  textFaint: '#6b7280',
  accent: '#2563eb',
  accentSoft: 'rgba(37,99,235,0.18)',
  good: '#22c55e',
  warn: '#f59e0b',
  bad: '#ef4444',
  // Step colours, used on the run screen and in summaries.
  warmup: '#38bdf8',
  interval: '#f97316',
  recovery: '#22c55e',
  rest: '#a3a3a3',
  cooldown: '#818cf8',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16 } as const;
