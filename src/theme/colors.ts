export const COLORS = {
  accentBlue: '#4F5FFF',
  accentHover: '#3B47E0',
  panel: '#12141A',
  panelAlt: '#1A1D25',
  panelDark: '#0B0C0F',
  bgDeep: '#0B0C0F',
  bgMain: '#0B0C0F',
  statusOk: '#38C172',
  statusError: '#D34C4C',
  statusInfo: '#4B7BEC',
  textSecondary: '#94A3B8',
  sage: '#8A9A86',
} as const;

export const TIER_BORDER_COLORS: Record<string, string> = {
  'S': 'border-[#7C9CFF]/40 hover:border-[#7C9CFF]/80',
  'S+': 'border-[#6A8DFF]/40 hover:border-[#6A8DFF]/80',
  'A': 'border-blue-500/30 hover:border-blue-500/60',
  'B': 'border-slate-500/30 hover:border-slate-500/60',
  'Telegram channels': 'border-indigo-500/30 hover:border-indigo-500/60',
  'Reddit': 'border-amber-500/20 hover:border-amber-500/50',
  'X': 'border-sky-500/20 hover:border-sky-500/50',
};

export const TIER_BADGE_COLORS: Record<string, string> = {
  'S+': 'bg-[#7C9CFF]/15 text-[#7C9CFF] border-[#7C9CFF]/40',
  'S': 'bg-[#7C9CFF]/10 text-[#7C9CFF] border-[#7C9CFF]/30',
  'A': 'bg-blue-500/10 text-blue-400 border-blue-500/30',
  'B': 'bg-white/5 text-slate-400 border-white/10',
};
