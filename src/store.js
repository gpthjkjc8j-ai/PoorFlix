import { readStored, writeStored, removeStored, normalizeText } from './utils.js';

const STORAGE_KEY = 'poorflix.v1';

function detectLanguage() {
  try {
    const lang = (navigator.language || 'pt').toLowerCase();
    return lang.startsWith('pt') ? 'pt' : 'en';
  } catch {
    return 'pt';
  }
}

function defaultState() {
  return {
    settings: {
      lang: detectLanguage(),
      theme: 'dark',
      autoAI: true,
      reduceData: false,
      subSize: 'md',
    },
    list: {},
    progress: {},
    history: [],
    likes: {},
    searches: [],
    stats: { seconds: 0 },
  };
}

function mergeLoaded(loaded) {
  const base = defaultState();
  if (!loaded || typeof loaded !== 'object') return base;
  return {
    settings: { ...base.settings, ...(loaded.settings || {}) },
    list: loaded.list && typeof loaded.list === 'object' ? loaded.list : {},
    progress: loaded.progress && typeof loaded.progress === 'object' ? loaded.progress : {},
    history: Array.isArray(loaded.history) ? loaded.history : [],
    likes: loaded.likes && typeof loaded.likes === 'object' ? loaded.likes : {},
    searches: Array.isArray(loaded.searches) ? loaded.searches : [],
    stats: { seconds: Number(loaded.stats?.seconds) || 0 },
  };
}

let state = mergeLoaded(readStored(STORAGE_KEY, null));
const listeners = new Set();

function persist(type) {
  const ok = writeStored(STORAGE_KEY, state);
  for (const listener of listeners) {
    try { listener(type, state); } catch { /* ignora ouvintes com erro */ }
  }
  return ok;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/* ------------------------------------------------------------------ */
/* Configurações                                                      */
/* ------------------------------------------------------------------ */

export function getSettings() {
  return { ...state.settings };
}

export function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  persist('settings');
  return getSettings();
}

/* ------------------------------------------------------------------ */
/* Stubs (versões leves dos filmes para guardar no aparelho)           */
/* ------------------------------------------------------------------ */

export function makeStub(item) {
  if (!item) return null;
  const id = item.id || item.identifier;
  if (!id) return null;
  return {
    id,
    title: item.title || id,
    year: item.year || null,
    genres: Array.isArray(item.genres) ? item.genres.slice(0, 5) : [],
    moods: Array.isArray(item.moods) ? item.moods.slice(0, 5) : [],
    lang: item.lang || item.languageCode || item.language || 'other',
    license: item.license || 'archive',
    curated: !!item.curated,
    art: typeof item.art === 'number' ? item.art : undefined,
    palette: item.palette || undefined,
    creator: item.creator || item.director || '',
    runtimeMin: item.runtimeMin || 0,
  };
}

/* ------------------------------------------------------------------ */
/* Minha lista                                                        */
/* ------------------------------------------------------------------ */

export function isInList(id) {
  return !!state.list[id];
}

export function toggleList(item) {
  const stub = makeStub(item);
  if (!stub) return { added: false, stub: null };
  if (state.list[stub.id]) {
    delete state.list[stub.id];
    persist('list');
    return { added: false, stub };
  }
  state.list[stub.id] = { stub, addedAt: Date.now() };
  persist('list');
  return { added: true, stub };
}

export function removeFromList(id) {
  if (!state.list[id]) return;
  delete state.list[id];
  persist('list');
}

export function getList() {
  return Object.values(state.list).sort((a, b) => b.addedAt - a.addedAt);
}

export function clearList() {
  state.list = {};
  persist('list');
}

/* ------------------------------------------------------------------ */
/* Progresso e continuar assistindo                                   */
/* ------------------------------------------------------------------ */

export function getProgress(id) {
  return state.progress[id] || null;
}

export function setProgress(stub, t, d, completed = false) {
  if (!stub?.id) return null;
  const duration = Number(d) || 0;
  const time = Math.max(0, Number(t) || 0);
  if (!duration || duration < 30) return null;
  const existing = state.progress[stub.id];
  const entry = {
    stub: makeStub(stub) || existing?.stub,
    t: completed ? duration : time,
    d: duration,
    completed: completed || !!existing?.completed && time >= duration - 20,
    updatedAt: Date.now(),
  };
  if (!completed && !existing?.completed && time < 5) return existing || null;
  state.progress[stub.id] = entry;
  // Mantém o histórico em sincronia.
  const historyEntry = state.history.find((h) => h.id === stub.id);
  if (historyEntry) {
    historyEntry.t = entry.t;
    historyEntry.d = entry.d;
    historyEntry.completed = entry.completed;
    historyEntry.at = Date.now();
  }
  persist('progress');
  return entry;
}

export function getContinueList() {
  return Object.values(state.progress)
    .filter((entry) => entry && entry.stub && !entry.completed && entry.d > 0 && entry.t >= 5 && entry.t < entry.d - 8)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function removeProgress(id) {
  if (!state.progress[id]) return;
  delete state.progress[id];
  persist('progress');
}

/* ------------------------------------------------------------------ */
/* Histórico                                                          */
/* ------------------------------------------------------------------ */

export function recordHistory(stub, extra = {}) {
  if (!stub?.id) return;
  const now = Date.now();
  const normalized = makeStub(stub);
  const existing = state.history.find((h) => h.id === stub.id);
  const progress = state.progress[stub.id];
  const entry = {
    ...normalized,
    at: now,
    t: progress?.t ?? extra.t ?? 0,
    d: progress?.d ?? extra.d ?? 0,
    completed: progress?.completed ?? extra.completed ?? false,
  };
  if (existing) {
    Object.assign(existing, entry);
    state.history = [existing, ...state.history.filter((h) => h.id !== stub.id)];
  } else {
    state.history.unshift(entry);
  }
  state.history = state.history.slice(0, 80);
  persist('history');
}

export function getHistory() {
  return [...state.history].sort((a, b) => b.at - a.at);
}

export function removeHistory(id) {
  const before = state.history.length;
  state.history = state.history.filter((h) => h.id !== id);
  if (state.history.length !== before) persist('history');
}

export function clearHistory() {
  state.history = [];
  persist('history');
}

/* ------------------------------------------------------------------ */
/* Curtidas e recomendações                                           */
/* ------------------------------------------------------------------ */

export function setLike(item, value) {
  const stub = makeStub(item);
  if (!stub) return;
  const current = state.likes[stub.id]?.value || 0;
  const next = current === value ? 0 : value;
  if (next === 0) delete state.likes[stub.id];
  else state.likes[stub.id] = { value: next, stub, at: Date.now() };
  persist('likes');
}

export function getLike(id) {
  return state.likes[id]?.value || 0;
}

export function getLikes() {
  return Object.values(state.likes).sort((a, b) => b.at - a.at);
}

/* ------------------------------------------------------------------ */
/* Tempo assistindo e estatísticas                                    */
/* ------------------------------------------------------------------ */

export function addWatchTime(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return;
  // Evita acumular saltos enormes caso o aparelho durma com o player aberto.
  state.stats.seconds = (Number(state.stats.seconds) || 0) + Math.min(value, 600);
  persist('time');
}

export function getStats() {
  const ids = new Set();
  const genreCount = {};
  const feed = [...state.history, ...Object.values(state.progress).map((p) => p.stub).filter(Boolean)];
  const completedSet = new Set();
  for (const entry of state.history) {
    if (!entry?.id) continue;
    ids.add(entry.id);
    if (entry.completed) completedSet.add(entry.id);
    for (const genre of entry.genres || []) genreCount[genre] = (genreCount[genre] || 0) + 1;
  }
  for (const entry of Object.values(state.progress)) {
    if (entry?.stub?.id) ids.add(entry.stub.id);
    if (entry?.completed && entry?.stub?.id) completedSet.add(entry.stub.id);
  }
  for (const entry of feed) {
    for (const genre of entry.genres || []) {
      if (!ids.has(entry.id)) continue;
    }
  }
  let favorite = '';
  let best = 0;
  for (const [genre, count] of Object.entries(genreCount)) {
    if (count > best) { best = count; favorite = genre; }
  }
  return {
    started: ids.size,
    completed: completedSet.size,
    seconds: Number(state.stats.seconds) || 0,
    favorite,
  };
}

/* ------------------------------------------------------------------ */
/* Buscas recentes                                                    */
/* ------------------------------------------------------------------ */

export function addSearch(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return;
  const key = normalizeText(q);
  state.searches = [q, ...state.searches.filter((s) => normalizeText(s) !== key)].slice(0, 8);
  persist('searches');
}

export function getSearches() {
  return [...state.searches];
}

export function clearSearches() {
  state.searches = [];
  persist('searches');
}

/* ------------------------------------------------------------------ */
/* Reset                                                              */
/* ------------------------------------------------------------------ */

export function resetAllData() {
  const keepLang = state.settings.lang;
  removeStored(STORAGE_KEY);
  state = defaultState();
  state.settings.lang = keepLang;
  persist('reset');
}

export function exportState() {
  return JSON.parse(JSON.stringify(state));
}
