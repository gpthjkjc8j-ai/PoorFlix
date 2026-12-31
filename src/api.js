import { CURATED_BY_ID } from './data.js';

const itemCache = new Map();
const itemInflight = new Map();
const searchCache = new Map();
const ITEM_TTL = 5 * 60 * 1000;
const SEARCH_TTL = 2 * 60 * 1000;

export function fileUrl(id, path, download = false) {
  const params = new URLSearchParams({ id, path });
  if (download) params.set('download', '1');
  return `/api/file?${params.toString()}`;
}

export function thumbUrl(id) {
  return `/api/thumb?id=${encodeURIComponent(id)}`;
}

async function readError(response) {
  let message = '';
  try {
    const data = await response.json();
    message = data?.error || '';
  } catch { /* resposta sem JSON */ }
  const error = new Error(message || `Erro ${response.status}`);
  error.status = response.status;
  return error;
}

export async function searchCatalog(params = {}) {
  const clean = {};
  for (const key of ['q', 'genre', 'mood', 'lang', 'decade', 'quality', 'sort', 'page']) {
    const value = params[key];
    if (value !== undefined && value !== null && value !== '') clean[key] = String(value);
  }
  if (params.rows) clean.rows = String(params.rows);
  const cacheKey = JSON.stringify(clean);
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.value;

  const query = new URLSearchParams(clean);
  let response;
  try {
    response = await fetch(`/api/search?${query.toString()}`, { headers: { Accept: 'application/json' } });
  } catch {
    const error = new Error('network');
    error.offline = true;
    throw error;
  }
  if (!response.ok) throw await readError(response);
  const data = await response.json();
  if (searchCache.size > 60) searchCache.delete(searchCache.keys().next().value);
  searchCache.set(cacheKey, { value: data, expires: Date.now() + SEARCH_TTL });
  return data;
}

export function getCachedItem(id) {
  const entry = itemCache.get(id);
  return entry && entry.expires > Date.now() ? entry.value : null;
}

function decorateItem(live, id) {
  const curated = CURATED_BY_ID[id] || null;
  const liveGenres = Array.isArray(live?.genres) ? live.genres : [];
  const genres = [];
  for (const g of [...(curated?.genres || []), ...liveGenres]) {
    if (g && !genres.includes(g)) genres.push(g);
  }
  const title = curated?.title || live?.title || id;
  const year = curated?.year || live?.year || null;
  return {
    ...(live || {}),
    id,
    title,
    year,
    genres,
    moods: curated?.moods || [],
    lang: curated?.lang || live?.languageCode || 'other',
    creator: live?.creator || '',
    director: curated?.director || live?.director || '',
    cast: curated?.cast || live?.cast || '',
    tagline: curated?.tagline || null,
    synopsis: curated?.synopsis || null,
    description: live?.description || '',
    runtimeMin: curated?.runtimeMin || 0,
    license: curated?.license || 'archive',
    licenseUrl: live?.licenseUrl || '',
    curated: !!curated,
    featured: !!curated?.featured,
    art: curated?.art,
    palette: curated?.palette,
    collections: curated?.collections || [],
    sourceUrl: live?.sourceUrl || `https://archive.org/details/${encodeURIComponent(id)}`,
    videos: Array.isArray(live?.videos) ? live.videos : [],
    subtitles: Array.isArray(live?.subtitles) ? live.subtitles : [],
    bestHeight: live?.bestHeight || 0,
    bestLabel: live?.bestLabel || '',
    has4k: !!live?.has4k,
    aiEligible: !!live?.aiEligible,
    thumbUrl: live?.thumbUrl || thumbUrl(id),
    licenses: curated ? curated.license : 'archive',
  };
}

export async function getItem(id) {
  const cached = itemCache.get(id);
  if (cached && cached.expires > Date.now()) return cached.value;
  if (itemInflight.has(id)) return itemInflight.get(id);
  const promise = (async () => {
    let response;
    try {
      response = await fetch(`/api/item?id=${encodeURIComponent(id)}`, { headers: { Accept: 'application/json' } });
    } catch {
      const error = new Error('network');
      error.offline = true;
      throw error;
    }
    if (!response.ok) throw await readError(response);
    const live = await response.json();
    const merged = decorateItem(live, id);
    if (itemCache.size > 80) itemCache.delete(itemCache.keys().next().value);
    itemCache.set(id, { value: merged, expires: Date.now() + ITEM_TTL });
    return merged;
  })();
  itemInflight.set(id, promise);
  try {
    return await promise;
  } finally {
    itemInflight.delete(id);
  }
}

// Stub de exibição para itens curados: permite renderizar a ficha mesmo se o acervo falhar.
export function curatedStub(id) {
  const curated = CURATED_BY_ID[id];
  if (!curated) return null;
  return decorateItem(null, id);
}

export function clearApiCaches() {
  itemCache.clear();
  searchCache.clear();
}
