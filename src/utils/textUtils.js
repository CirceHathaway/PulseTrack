export function normalizeText(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function matchesQuery(text, query) {
  const q = normalizeText(query);
  if (!q) return true;
  return normalizeText(text).includes(q);
}

export function sortSongsAlpha(songs, direction = 'asc') {
  return [...songs].sort((a, b) => {
    const cmp = (a.title || '').localeCompare(b.title || '', 'es', {
      sensitivity: 'base',
      numeric: true,
    });
    return direction === 'asc' ? cmp : -cmp;
  });
}

export function getInitialLetter(title = '') {
  const clean = normalizeText(title).toUpperCase();
  const ch = clean.charAt(0);
  return ch >= 'A' && ch <= 'Z' ? ch : '#';
}

export function formatTime(sec) {
  const safe = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function parseTimeToSec(value) {
  if (typeof value === 'number') return Math.max(0, value);
  const str = String(value || '').trim();
  if (!str) return 0;
  if (str.includes(':')) {
    const [m, s] = str.split(':').map((n) => Number(n) || 0);
    return Math.max(0, m * 60 + s);
  }
  return Math.max(0, Number(str) || 0);
}

export function makeId(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 MB';
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function slugify(text = '') {
  return normalizeText(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cancion';
}