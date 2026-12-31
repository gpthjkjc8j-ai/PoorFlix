import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const HOST = '0.0.0.0';
const ARCHIVE = 'https://archive.org';
const USER_AGENT = 'PoorFlix/1.0 (streaming de cinema livre; Node.js)';

const SEARCH_TTL = 10 * 60 * 1000;
const ITEM_TTL = 60 * 60 * 1000;
const searchCache = new Map();
const itemCache = new Map();

/* ------------------------------------------------------------------ */
/* Catálogo: consultas ao acervo público do Internet Archive           */
/* ------------------------------------------------------------------ */

const BASE_QUERY = 'mediatype:movies AND format:"h.264" AND collection:feature_films';
const SEARCH_FIELDS = [
  'identifier', 'title', 'year', 'date', 'description', 'creator',
  'subject', 'language', 'downloads', 'avg_rating', 'licenseurl',
  'addeddate', 'collection',
];

const GENRE_QUERIES = {
  comedia: '(subject:comedy OR subject:comedies OR subject:comedia OR subject:comédia OR collection:Comedy_Films)',
  romance: '(subject:romance OR subject:romantic OR subject:romántico)',
  suspense: '(subject:thriller OR subject:"film noir" OR subject:noir OR subject:mystery OR subject:suspense OR collection:film_noir)',
  terror: '(subject:horror OR subject:terror OR subject:scary OR title:horror)',
  ficcao: '(subject:"science fiction" OR subject:sci-fi OR subject:"sci fi" OR subject:scifi OR subject:fantasy OR subject:fantasia)',
  acao: '(subject:action OR subject:adventure OR subject:aventura OR subject:western OR subject:swashbuckler)',
  drama: '(subject:drama OR subject:dramatic OR collection:Drama_Films)',
  animacao: '(subject:animation OR subject:animated OR subject:cartoon OR subject:cartoons OR collection:classic_cartoons)',
  faroeste: '(subject:western OR subject:"western film" OR subject:cowboy)',
  documentario: '(subject:documentary OR subject:documentário OR subject:documentario OR collection:documentary_films)',
  musical: '(subject:musical OR subject:music OR subject:opera)',
  guerra: '(subject:war OR subject:"world war" OR subject:guerra)',
  infantil: '(subject:family OR subject:children OR subject:fairy OR subject:fantasy OR subject:kids)',
};

const MOOD_QUERIES = {
  rir: GENRE_QUERIES.comedia,
  suspense: GENRE_QUERIES.suspense,
  medo: GENRE_QUERIES.terror,
  sonhar: `(${GENRE_QUERIES.ficcao} OR ${GENRE_QUERIES.animacao})`,
  amar: `(${GENRE_QUERIES.romance} OR ${GENRE_QUERIES.drama})`,
  aventura: GENRE_QUERIES.acao,
  refletir: GENRE_QUERIES.drama,
};

const LANGUAGE_QUERIES = {
  pt: 'language:(Portuguese OR Português OR portuguese OR Português OR pt OR "pt-BR" OR "pt-PT")',
  en: 'language:(English OR english OR eng OR Inglês OR ingles)',
  silent: '(collection:silent_films OR subject:silent OR subject:"silent film" OR title:silent)',
};

const SORT_MAP = {
  popular: 'downloads desc',
  recentes: 'addeddate desc',
  'ano-desc': 'year desc',
  'ano-asc': 'year asc',
};

const BLOCKED_WORDS = /\b(porn|porno|pornô|xxx|nudist|nudism|nudista|nude|naked|erotic|erótico|erotico|sexploitation|stripper|striptease|softcore|hardcore|orgy|fetish|adult film|adult movie)\b/i;

const GENRE_HINTS = [
  ['comedia', /comed|comédi|comedi|humor|screwball|sitcom|stand.?up/i],
  ['romance', /romance|romântic|romantic|amor/i],
  ['suspense', /noir|thriller|suspense|mystery|mistério|misterio|crime|detective|policial|espionagem|spy/i],
  ['terror', /horror|terror|zombie|vampir|monster|monstro|ghost|fantasma|haunted/i],
  ['ficcao', /sci.?fi|science fiction|ficção científica|ficcao cientifica|fantasy|fantasia|space|espacial|futur/i],
  ['acao', /action|ação|acao|adventure|aventura|western|faroeste|cowboy|martial|kung fu|war|guerra/i],
  ['animacao', /animat|animação|animacao|cartoon|desenho/i],
  ['documentario', /documentar|documentário|documentario|biograph|biograf/i],
  ['musical', /musical|music|música|opera|óp era/i],
  ['drama', /drama|dramatic|romance|melodrama/i],
  ['infantil', /family|família|familia|children|criança|kids|fairy|infantil/i],
];

function cacheGet(map, key) {
  const hit = map.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    map.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(map, key, value, ttl) {
  if (map.size >= 300) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
  map.set(key, { value, expires: Date.now() + ttl });
}

async function archiveFetch(url, { timeout = 15000, ...options } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept': 'application/json, text/plain, */*',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function decodeEntities(input) {
  return String(input)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeFromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeFromCodePoint(parseInt(dec, 10)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function safeFromCodePoint(code) {
  try { return String.fromCodePoint(code); } catch { return ''; }
}

function cleanText(value, maxLength = 0) {
  if (value == null) return '';
  let text = Array.isArray(value) ? value.join(' ') : String(value);
  text = text
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*\/\s*p\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[ \t\f\r]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
  text = decodeEntities(text)
    .replace(/[ \t\f\r]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
  if (maxLength && text.length > maxLength) {
    const cut = text.slice(0, maxLength);
    const lastSpace = cut.lastIndexOf(' ');
    text = `${cut.slice(0, lastSpace > maxLength * 0.65 ? lastSpace : maxLength).trim()}…`;
  }
  return text;
}

function cleanInline(value, maxLength = 200) {
  const text = cleanText(value).replace(/\s*\n+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return maxLength && text.length > maxLength ? `${text.slice(0, maxLength - 1).trim()}…` : text;
}

function toList(value) {
  if (!value) return [];
  const list = Array.isArray(value) ? value : String(value).split(/[;,]/);
  return list.map((item) => cleanInline(item, 80)).filter(Boolean);
}

function parseYear(doc) {
  const candidates = [doc.year, doc.date];
  for (const candidate of candidates) {
    if (candidate == null) continue;
    const match = String(candidate).match(/(1[6-9]\d{2}|20[0-2]\d)/);
    if (match) return Number(match[1]);
  }
  return null;
}

function mapGenresFromSubjects(subjects) {
  const found = [];
  const raw = subjects.join(' | ');
  for (const [slug, pattern] of GENRE_HINTS) {
    if (pattern.test(raw) && !found.includes(slug)) found.push(slug);
  }
  return found.slice(0, 5);
}

function normalizeLanguage(raw) {
  const text = cleanInline(raw, 80).toLowerCase();
  if (!text) return '';
  if (/\b(pt|por|port|portugu)/.test(text)) return 'pt';
  if (/\b(en|eng|ingl)/.test(text)) return 'en';
  if (/\b(silent|mudo|muta)\b/.test(text)) return 'silent';
  if (/\b(es|spa|spanish|español)\b/.test(text)) return 'es';
  if (/\b(fr|fra|french|franc[eê]s)\b/.test(text)) return 'fr';
  return 'other';
}

function titleKey(title, year) {
  return `${title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()}|${year || ''}`;
}

function normalizeSearchDoc(doc) {
  const title = cleanInline(doc.title || doc.identifier, 140);
  const year = parseYear(doc);
  const subjects = toList(doc.subject).slice(0, 12);
  const collections = toList(doc.collection).filter((c) => !/^fav-/i.test(c));
  const description = cleanText(doc.description, 420);
  return {
    id: String(doc.identifier || ''),
    title,
    year,
    creator: cleanInline(doc.creator, 100),
    subjects,
    genres: mapGenresFromSubjects([...subjects, ...collections]),
    language: normalizeLanguage(doc.language),
    languageRaw: cleanInline(doc.language, 60),
    downloads: Number(doc.downloads) || 0,
    description,
    licenseUrl: cleanInline(doc.licenseurl, 200),
    addedAt: cleanInline(doc.addeddate, 40),
    source: 'archive',
  };
}

function sanitizeWords(input, maxWords = 8) {
  const raw = String(input || '').normalize('NFKC');
  const words = raw.split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, maxWords);
  return words.map((word) => word.slice(0, 40));
}

function buildSearchQuery(params) {
  const clauses = [BASE_QUERY];
  const words = sanitizeWords(params.q);
  for (const word of words) {
    const safe = word.replace(/["\\]/g, '');
    if (!safe) continue;
    clauses.push(`(title:${safe}* OR creator:${safe}* OR subject:${safe}* OR description:${safe})`);
  }
  if (GENRE_QUERIES[params.genre]) clauses.push(GENRE_QUERIES[params.genre]);
  if (MOOD_QUERIES[params.mood]) clauses.push(MOOD_QUERIES[params.mood]);
  if (LANGUAGE_QUERIES[params.lang]) clauses.push(LANGUAGE_QUERIES[params.lang]);
  if (/^(19|20)\d0$/.test(params.decade || '')) {
    const start = Number(params.decade);
    clauses.push(`year:[${start} TO ${start + 9}]`);
  }
  if (params.quality === '4k') {
    clauses.push('(title:4k OR identifier:4k OR description:"4K" OR subject:4K)');
  } else if (params.quality === '1080p') {
    clauses.push('(title:1080p OR identifier:1080p OR description:"1080p" OR subject:1080p)');
  } else if (params.quality === '720p') {
    clauses.push('(title:720p OR identifier:720p OR description:"720p" OR subject:720p)');
  } else if (params.quality === 'hd') {
    clauses.push('(title:1080p OR title:720p OR identifier:1080p OR identifier:720p OR description:"1080p" OR description:"720p" OR subject:1080p OR subject:720p)');
  }
  return clauses.join(' AND ');
}

async function searchArchive(rawParams) {
  const params = {
    q: rawParams.get('q') || '',
    genre: (rawParams.get('genre') || '').toLowerCase(),
    mood: (rawParams.get('mood') || '').toLowerCase(),
    lang: (rawParams.get('lang') || '').toLowerCase(),
    decade: rawParams.get('decade') || '',
    quality: (rawParams.get('quality') || '').toLowerCase(),
    sort: SORT_MAP[rawParams.get('sort')] ? rawParams.get('sort') : 'popular',
    page: Math.min(Math.max(parseInt(rawParams.get('page') || '1', 10) || 1, 1), 200),
    rows: Math.min(Math.max(parseInt(rawParams.get('rows') || '24', 10) || 24, 1), 48),
  };

  const cacheKey = JSON.stringify(params);
  const cached = cacheGet(searchCache, cacheKey);
  if (cached) return cached;

  const query = buildSearchQuery(params);
  const url = new URL('/advancedsearch.php', ARCHIVE);
  url.searchParams.set('q', query);
  for (const field of SEARCH_FIELDS) url.searchParams.append('fl[]', field);
  url.searchParams.set('sort[]', SORT_MAP[params.sort]);
  url.searchParams.set('rows', String(params.rows));
  url.searchParams.set('start', String((params.page - 1) * params.rows));
  url.searchParams.set('output', 'json');

  let upstream;
  try {
    upstream = await archiveFetch(url.toString(), { timeout: 14000 });
  } catch (error) {
    const err = new Error('O acervo demorou para responder. Tente novamente.');
    err.status = 504;
    throw err;
  }
  if (!upstream.ok) {
    const err = new Error(`O acervo respondeu com erro (${upstream.status}).`);
    err.status = 502;
    throw err;
  }
  const data = await upstream.json();
  const docs = Array.isArray(data?.response?.docs) ? data.response.docs : [];
  const numFound = Number(data?.response?.numFound) || 0;

  const seen = new Set();
  const items = [];
  for (const doc of docs) {
    if (!doc?.identifier) continue;
    const item = normalizeSearchDoc(doc);
    if (!item.title || BLOCKED_WORDS.test(`${item.title} ${item.subjects.join(' ')}`)) continue;
    const key = titleKey(item.title, item.year);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }

  const result = {
    page: params.page,
    rows: params.rows,
    total: numFound,
    hasMore: docs.length > 0 && (params.page - 1) * params.rows + params.rows < numFound,
    items,
    query,
  };
  cacheSet(searchCache, cacheKey, result, SEARCH_TTL);
  return result;
}

/* ------------------------------------------------------------------ */
/* Detalhes de um filme: metadados + arquivos reproduzíveis            */
/* ------------------------------------------------------------------ */

function isSafeId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 200 &&
    !id.includes('/') && !id.includes('\\') && !id.includes('..') &&
    !/[\u0000-\u001f]/.test(id);
}

function isSafeFilePath(filePath) {
  if (typeof filePath !== 'string' || !filePath || filePath.length > 500) return false;
  if (/[\u0000-\u001f]/.test(filePath)) return false;
  if (filePath.startsWith('/') || filePath.startsWith('\\')) return false;
  return filePath.split('/').every((part) => part && part !== '.' && part !== '..');
}

function buildFileUrl(id, filePath, download = false) {
  const q = new URLSearchParams();
  q.set('id', id);
  q.set('path', filePath);
  if (download) q.set('download', '1');
  return `/api/file?${q.toString()}`;
}

function inferHeightFromName(name) {
  const match = String(name).match(/(2160|1440|1080|720|480|360)p/i);
  return match ? Number(match[1]) : 0;
}

function qualityLabel(height) {
  if (!height) return 'Original';
  if (height >= 2160) return '4K';
  if (height >= 1440) return '1440p';
  if (height >= 1080) return '1080p';
  if (height >= 720) return '720p';
  if (height >= 480) return '480p';
  if (height >= 360) return '360p';
  return `${height}p`;
}

function pickPlayableVideos(id, files) {
  const candidates = [];
  for (const file of files) {
    if (!file || typeof file.name !== 'string') continue;
    const name = file.name;
    const lower = name.toLowerCase();
    if (lower.includes('.thumbs/') || lower.startsWith('.')) continue;
    if (!/\.(mp4|m4v)$/.test(lower)) continue;
    if (Number(file.size || 0) > 0 && Number(file.size) < 50_000) continue;
    const format = cleanInline(file.format || '', 40).toLowerCase();
    const isH264 = /h\.?264|avc/.test(format);
    const isMpeg4 = /mpeg4|mpeg-4|mp4/.test(format);
    if (!isH264 && !isMpeg4 && format) continue;
    let height = Number(file.height) || 0;
    let width = Number(file.width) || 0;
    if (!height && !width) height = inferHeightFromName(name);
    if (!height && width) height = Math.round(width * 9 / 16);
    const size = Number(file.size) || 0;
    const length = parseFloat(file.length) || 0;
    candidates.push({ file, name, format, isH264, width, height, size, length });
  }

  // Mantém a melhor fonte de cada faixa de resolução (prioriza H.264 e o arquivo principal).
  const bestByTier = new Map();
  for (const candidate of candidates) {
    const tier = candidate.height >= 2160 ? '2160' : candidate.height >= 1440 ? '1440' :
      candidate.height >= 1080 ? '1080' : candidate.height >= 720 ? '720' :
      candidate.height >= 480 ? '480' : candidate.height >= 360 ? '360' :
      candidate.height ? String(candidate.height) : 'original';
    const current = bestByTier.get(tier);
    if (!current || scoreVideo(candidate) > scoreVideo(current)) {
      bestByTier.set(tier, candidate);
    }
  }

  return [...bestByTier.values()]
    .sort((a, b) => (b.height - a.height) || (scoreVideo(b) - scoreVideo(a)))
    .slice(0, 10)
    .map(({ name, format, isH264, width, height, size, length }) => ({
      path: name,
      label: qualityLabel(height),
      width,
      height,
      size,
      lengthSeconds: length,
      format: format || 'mp4',
      codec: isH264 ? 'h264' : 'mpeg4',
      url: buildFileUrl(id, name),
      downloadUrl: buildFileUrl(id, name, true),
    }));
}

function scoreVideo(candidate) {
  return (candidate.isH264 ? 1e14 : 0) +
    (candidate.length > 900 ? 1e12 : 0) +
    (candidate.length > 300 ? 1e11 : 0) +
    candidate.size;
}

function subtitleLanguage(name, fallbackLanguage) {
  const lower = name.toLowerCase();
  if (/(^|[._-])(pt|pt-br|pt_br|por|port|portuguese|português|portugues)(?=[._-]|$)/.test(lower)) return 'pt';
  if (/(^|[._-])(es|spa|spanish|español|espanol)(?=[._-]|$)/.test(lower)) return 'es';
  if (/(^|[._-])(fr|fra|french|français|francais)(?=[._-]|$)/.test(lower)) return 'fr';
  if (/(^|[._-])(en|eng|english|inglês|ingles)(?=[._-]|$)/.test(lower)) return 'en';
  return fallbackLanguage === 'pt' ? 'pt' : fallbackLanguage === 'en' ? 'en' : 'und';
}

function pickSubtitles(id, files, fallbackLanguage) {
  const results = [];
  const used = new Set();
  const sorted = [...files].sort((a, b) => {
    const sa = /\.vtt$/i.test(a.name || '') ? 0 : 1;
    const sb = /\.vtt$/i.test(b.name || '') ? 0 : 1;
    return sa - sb;
  });
  for (const file of sorted) {
    const name = file?.name || '';
    const lower = name.toLowerCase();
    if (!/\.(srt|vtt)$/.test(lower) || lower.includes('.thumbs/')) continue;
    const size = Number(file.size) || 0;
    if (size > 4_000_000) continue;
    const lang = subtitleLanguage(lower, fallbackLanguage);
    const auto = /\.asr\.|auto|generated/.test(lower);
    const dedupeKey = `${lang}:${auto ? 'auto' : 'file'}`;
    if (used.has(dedupeKey)) continue;
    used.add(dedupeKey);
    results.push({
      path: name,
      lang,
      auto,
      format: lower.endsWith('.vtt') ? 'vtt' : 'srt',
      size,
      url: buildFileUrl(id, name),
    });
    if (results.length >= 12) break;
  }
  return results.sort((a, b) => {
    const rank = (s) => (s.lang === 'pt' ? 0 : s.lang === 'en' ? 1 : s.lang === 'es' ? 2 : 3);
    return rank(a) - rank(b);
  });
}

function parseRuntimeSeconds(raw) {
  if (raw == null) return 0;
  const text = String(raw).trim();
  if (/^\d+(\.\d+)?$/.test(text)) return Number(text);
  const parts = text.split(':').map(Number);
  if (parts.length >= 2 && parts.every((n) => Number.isFinite(n))) {
    return parts.reduce((acc, n) => acc * 60 + n, 0);
  }
  const hours = text.match(/(\d+)\s*h/i);
  const minutes = text.match(/(\d+)\s*m/i);
  return (hours ? Number(hours[1]) * 3600 : 0) + (minutes ? Number(minutes[1]) * 60 : 0);
}

async function fetchItemDetails(id) {
  const cached = cacheGet(itemCache, id);
  if (cached) return cached;

  let upstream;
  try {
    upstream = await archiveFetch(`${ARCHIVE}/metadata/${encodeURIComponent(id)}`, { timeout: 16000 });
  } catch {
    const err = new Error('O acervo demorou para responder. Tente novamente.');
    err.status = 504;
    throw err;
  }
  if (upstream.status === 404) {
    const err = new Error('Filme não encontrado no acervo.');
    err.status = 404;
    throw err;
  }
  if (!upstream.ok) {
    const err = new Error(`O acervo respondeu com erro (${upstream.status}).`);
    err.status = 502;
    throw err;
  }
  const data = await upstream.json();
  if (data?.is_dark) {
    const err = new Error('Este item está temporariamente oculto no acervo.');
    err.status = 404;
    throw err;
  }
  const meta = data?.metadata || {};
  const files = Array.isArray(data?.files) ? data.files : [];

  const title = cleanInline(meta.title || id, 160);
  const year = parseYear(meta);
  const subjects = toList(meta.subject).slice(0, 16);
  const collections = toList(meta.collection).filter((c) => !/^fav-/i.test(c)).slice(0, 12);
  const language = cleanInline(meta.language, 80);
  const languageCode = normalizeLanguage(language);
  const videos = pickPlayableVideos(id, files);
  const subtitles = pickSubtitles(id, files, languageCode);
  const bestVideo = videos[0] || null;
  const runtimeSeconds = bestVideo?.lengthSeconds || parseRuntimeSeconds(meta.runtime);
  const cast = cleanInline(meta.cast || meta.credits || meta.actor || '', 200);
  const description = cleanText(meta.description, 1400);

  const result = {
    id,
    title,
    year,
    creator: cleanInline(meta.creator, 120),
    director: cleanInline(meta.director || '', 120),
    cast,
    description,
    subjects,
    genres: mapGenresFromSubjects([...subjects, ...collections]),
    language,
    languageCode,
    runtimeSeconds,
    downloads: Number(meta.downloads) || 0,
    licenseUrl: cleanInline(meta.licenseurl, 220),
    collections,
    videos,
    subtitles,
    bestHeight: bestVideo?.height || 0,
    bestLabel: bestVideo?.label || '',
    has4k: videos.some((v) => v.height >= 2160),
    aiEligible: !!bestVideo && bestVideo.height > 0 && bestVideo.height < 1080,
    sourceUrl: `https://archive.org/details/${encodeURIComponent(id)}`,
    thumbUrl: `/api/thumb?id=${encodeURIComponent(id)}`,
    fetchedAt: Date.now(),
  };
  cacheSet(itemCache, id, result, ITEM_TTL);
  return result;
}

/* ------------------------------------------------------------------ */
/* Proxy de arquivos e capas do Archive (suporte a Range para vídeo)   */
/* ------------------------------------------------------------------ */

async function handleFileProxy(req, res, url) {
  const id = url.searchParams.get('id') || '';
  const filePath = url.searchParams.get('path') || '';
  if (!isSafeId(id) || !isSafeFilePath(filePath)) {
    return sendJson(res, 400, { error: 'Parâmetros de arquivo inválidos.' });
  }

  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
  const target = `${ARCHIVE}/download/${encodeURIComponent(id)}/${encodedPath}`;
  const controller = new AbortController();
  const connectTimer = setTimeout(() => controller.abort(), 20000);

  const headers = {
    'User-Agent': USER_AGENT,
    'Accept-Encoding': 'identity',
  };
  const range = req.headers.range;
  if (range && /^bytes=\d*-\d*$/.test(range)) headers.Range = range;

  let upstream;
  try {
    upstream = await fetch(target, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers,
      redirect: 'follow',
      signal: controller.signal,
    });
  } catch {
    clearTimeout(connectTimer);
    if (!res.headersSent) sendJson(res, 504, { error: 'Não foi possível acessar o arquivo no acervo.' });
    return;
  }
  clearTimeout(connectTimer);

  const finish = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on('close', finish);

  if (!upstream.ok && upstream.status !== 206) {
    const status = upstream.status === 404 ? 404 : upstream.status === 416 ? 416 : 502;
    if (!res.headersSent) {
      sendJson(res, status, { error: status === 404 ? 'Arquivo não encontrado no acervo.' : 'O acervo não conseguiu entregar este arquivo.' }, 'no-store', upstream.status === 416 ? { 'Content-Range': upstream.headers.get('content-range') || 'bytes */1' } : undefined);
    }
    return;
  }

  const outHeaders = {
    'Content-Type': upstream.headers.get('content-type') || guessMime(filePath),
    'Accept-Ranges': upstream.headers.get('accept-ranges') || 'bytes',
    'Cache-Control': 'public, max-age=3600',
    'Access-Control-Allow-Origin': '*',
  };
  const passthrough = ['content-length', 'content-range', 'last-modified', 'etag'];
  for (const name of passthrough) {
    const value = upstream.headers.get(name);
    if (value) outHeaders[name.replace(/(^|-)([a-z])/g, (_, dash, letter) => dash + letter.toUpperCase())] = value;
  }
  if (url.searchParams.get('download') === '1') {
    const filename = filePath.split('/').pop() || 'poorflix';
    const ascii = filename.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\- ]+/g, '_').replace(/"/g, '');
    outHeaders['Content-Disposition'] = `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
  }

  res.writeHead(upstream.status, outHeaders);
  if (req.method === 'HEAD' || !upstream.body) {
    res.end();
    return;
  }
  try {
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch {
    if (!res.writableEnded) res.destroy();
  }
}

async function handleThumbProxy(req, res, url) {
  const id = url.searchParams.get('id') || '';
  if (!isSafeId(id)) return sendJson(res, 400, { error: 'Identificador inválido.' });
  let upstream;
  try {
    upstream = await archiveFetch(`${ARCHIVE}/services/img/${encodeURIComponent(id)}`, { timeout: 12000 });
  } catch {
    return sendJson(res, 504, { error: 'Imagem indisponível.' });
  }
  if (!upstream.ok) return sendJson(res, upstream.status === 404 ? 404 : 502, { error: 'Imagem indisponível.' });
  const type = upstream.headers.get('content-type') || '';
  const buffer = Buffer.from(await upstream.arrayBuffer());
  if (!type.startsWith('image/') || buffer.length > 6_000_000) {
    return sendJson(res, 404, { error: 'Imagem indisponível.' });
  }
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': buffer.length,
    'Cache-Control': 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : buffer);
}

/* ------------------------------------------------------------------ */
/* Servidor HTTP                                                      */
/* ------------------------------------------------------------------ */

function sendJson(res, status, payload, cacheControl = 'no-store', extraHeaders = undefined) {
  if (res.headersSent) {
    if (!res.writableEnded) res.end();
    return;
  }
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
    ...(extraHeaders || {}),
  });
  res.end(body);
}

async function handleApi(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  }

  switch (url.pathname) {
    case '/api/health':
      return sendJson(res, 200, { ok: true, service: 'poorflix', time: new Date().toISOString() }, 'no-store');
    case '/api/search': {
      try {
        const result = await searchArchive(url.searchParams);
        return sendJson(res, 200, result, 'public, max-age=60');
      } catch (error) {
        return sendJson(res, error.status || 500, { error: error.message || 'Não foi possível consultar o acervo.' });
      }
    }
    case '/api/item': {
      const id = url.searchParams.get('id') || '';
      if (!isSafeId(id)) return sendJson(res, 400, { error: 'Identificador inválido.' });
      try {
        const item = await fetchItemDetails(id);
        return sendJson(res, 200, item, 'public, max-age=120');
      } catch (error) {
        return sendJson(res, error.status || 500, { error: error.message || 'Não foi possível carregar o filme.' });
      }
    }
    case '/api/file':
      return handleFileProxy(req, res, url);
    case '/api/thumb':
      return handleThumbProxy(req, res, url);
    default:
      return sendJson(res, 404, { error: 'Rota não encontrada.' });
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.vtt': 'text/vtt; charset=utf-8',
  '.srt': 'text/plain; charset=utf-8',
};

function guessMime(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

const STATIC_BLOCKED = new Set(['.git', '.github', 'android', '_scratch', 'node_modules', 'server.js', 'package.json', 'package-lock.json', 'Dockerfile', '.dockerignore', 'README.md']);
const COMPRESSIBLE = /^(text\/|application\/(json|manifest\+json|xml)|image\/svg)/;

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return sendJson(res, 400, { error: 'Caminho inválido.' });
  }
  if (pathname === '/') pathname = '/index.html';
  const relative = pathname.replace(/^\/+/, '');
  if (!relative || relative.startsWith('.') || relative.split('/').some((part) => part === '..' || part === '' || part === '.')) {
    return sendJson(res, 404, { error: 'Não encontrado.' });
  }
  const firstSegment = relative.split('/')[0];
  if (STATIC_BLOCKED.has(firstSegment) || firstSegment.startsWith('.')) {
    return sendJson(res, 404, { error: 'Não encontrado.' });
  }

  const filePath = path.resolve(ROOT, relative);
  if (!filePath.startsWith(ROOT + path.sep)) return sendJson(res, 404, { error: 'Não encontrado.' });

  let stat;
  try {
    stat = await fsp.stat(filePath);
    if (stat.isDirectory()) {
      const indexPath = path.join(filePath, 'index.html');
      stat = await fsp.stat(indexPath);
      return streamStatic(req, res, indexPath, stat, '.html');
    }
  } catch {
    // Rota do app (hash routing): devolve o index.html.
    try {
      const fallback = path.join(ROOT, 'index.html');
      const fallbackStat = await fsp.stat(fallback);
      return streamStatic(req, res, fallback, fallbackStat, '.html');
    } catch {
      return sendJson(res, 404, { error: 'Não encontrado.' });
    }
  }
  return streamStatic(req, res, filePath, stat, path.extname(filePath).toLowerCase());
}

function streamStatic(req, res, filePath, stat, ext) {
  const type = MIME[ext] || 'application/octet-stream';
  const isHtml = ext === '.html';
  const isVersioned = ['/src/', '/styles/', '/data/'].some((prefix) => req.url.startsWith(prefix)) || ext === '.html' || ext === '.webmanifest' || filePath.endsWith('sw.js');
  const headers = {
    'Content-Type': type,
    'Cache-Control': isVersioned ? 'no-cache' : 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };
  const acceptsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const canCompress = acceptsGzip && COMPRESSIBLE.test(type) && stat.size > 1024;
  if (canCompress) {
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = 'Accept-Encoding';
  } else {
    headers['Content-Length'] = stat.size;
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => res.destroy());
  if (canCompress) {
    const gzip = zlib.createGzip({ level: 6 });
    stream.pipe(gzip).pipe(res);
  } else {
    stream.pipe(res);
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  let url;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  } catch {
    return sendJson(res, 400, { error: 'Requisição inválida.' });
  }
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return await serveStatic(req, res, url);
  } catch (error) {
    console.error('[poorflix] erro inesperado:', error);
    if (!res.headersSent) return sendJson(res, 500, { error: 'Erro interno do servidor.' });
    if (!res.writableEnded) res.end();
  }
});

server.requestTimeout = 0;
server.headersTimeout = 30_000;
server.keepAliveTimeout = 65_000;

server.listen(PORT, HOST, () => {
  console.log(`PoorFlix disponível em http://${HOST}:${PORT}`);
});
