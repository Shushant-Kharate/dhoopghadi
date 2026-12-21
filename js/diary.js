// Heat-hours diary: entries live only in this browser's localStorage.
const KEY = 'dg.diary.v1';

export const CSV_COLUMNS = [
  'date',
  'place',
  'workload',
  'sun_or_shade',
  'acclimatised',
  'hours_worked',
  'breaks_taken',
  'felt_unwell',
  'peak_wbgt_est_c',
  'hours_at_very_high_or_extreme',
  'note',
];

export function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(entries) {
  const lines = [CSV_COLUMNS.join(',')];
  for (const e of entries) lines.push(CSV_COLUMNS.map((c) => csvCell(e[c])).join(','));
  return lines.join('\r\n') + '\r\n';
}

export function loadDiary(storage) {
  try {
    const v = JSON.parse(storage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveDiary(storage, entries) {
  storage.setItem(KEY, JSON.stringify(entries));
}

export function addEntry(storage, entry) {
  const entries = loadDiary(storage);
  entries.push(entry);
  entries.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  saveDiary(storage, entries);
  return entries;
}

export function clearDiary(storage) {
  storage.removeItem(KEY);
}
