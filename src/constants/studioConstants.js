export const STORAGE_KEYS = {
  SONGS: 'pulsetrack_songs_v1',
  SETLISTS: 'pulsetrack_setlists_v1',
  DRAFT: 'pulsetrack_draft_v1',
  SESSION: 'pulsetrack_session_v1',
  GESTURES: 'pulsetrack_gestures_v1',
  CLICK: 'pulsetrack_click_v1',
  CLOUD: 'pulsetrack_cloud_meta_v1',
};

export const MUSICAL_KEYS = [
  'C', 'Cm', 'C#', 'C#m', 'D', 'Dm', 'D#', 'D#m',
  'E', 'Em', 'F', 'Fm', 'F#', 'F#m', 'G', 'Gm',
  'G#', 'G#m', 'A', 'Am', 'A#', 'A#m', 'B', 'Bm',
];

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const TIME_SIGNATURES = ['4/4', '3/4', '6/8', '2/4', '5/4', '7/8'];

export const SECTION_TYPES = [
  'Intro', 'Estrofa', 'Pre-Coro', 'Coro', 'Puente', 'Solo', 'Instrumental', 'Outro',
];

export const AUDIO_COLORS = ['#22d3ee', '#38bdf8', '#2dd4bf', '#60a5fa', '#34d399'];
export const MIDI_COLORS = ['#f8fafc', '#a78bfa', '#c4b5fd', '#94a3b8', '#67e8f9'];

export const DEFAULT_DRAFT = {
  id: null,
  title: '',
  artist: '',
  musicalKey: 'G',
  capo: 0,
  bpm: 120,
  timeSignature: '4/4',
  tags: '',
  notes: '',
  sections: [],
  tracks: [],
};

export const MIX_PRESETS = [
  { id: 'balanced', label: 'Balanceado' },
  { id: 'clickLeft', label: 'Click L / Pistas R' },
  { id: 'noVocals', label: 'Sin Voz' },
  { id: 'onlyClick', label: 'Solo Click' },
];

export function getTransposedKey(keyStr, semitones) {
  if (!keyStr || !semitones) return keyStr || '—';
  const isMinor = keyStr.endsWith('m');
  const root = isMinor ? keyStr.slice(0, -1) : keyStr;
  const idx = NOTE_NAMES.indexOf(root);
  if (idx === -1) return keyStr;
  const nextIdx = (idx + semitones + 120) % 12;
  return `${NOTE_NAMES[nextIdx]}${isMinor ? 'm' : ''}`;
}
