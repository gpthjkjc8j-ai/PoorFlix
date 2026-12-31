// Utilitários puros: formatação, armazenamento seguro e funções auxiliares.

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function debounce(fn, wait = 250) {
  let timer = null;
  const debounced = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
  debounced.cancel = () => clearTimeout(timer);
  return debounced;
}

export function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function formatTime(totalSeconds, { forceHours = false } = {}) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0 || forceHours) return `${h}:${pad(m)}:${pad(s)}`;
  return `${m}:${pad(s)}`;
}

export function formatRuntimeParts(totalSeconds) {
  const seconds = Math.max(0, Math.round(Number(totalSeconds) || 0));
  return { hours: Math.floor(seconds / 3600), minutes: Math.round((seconds % 3600) / 60) };
}

export function formatRuntime(totalSeconds, lang = 'pt') {
  const { hours, minutes } = formatRuntimeParts(totalSeconds);
  if (!hours && !minutes) return '';
  if (lang === 'en') {
    if (hours && minutes) return `${hours}h ${minutes}m`;
    if (hours) return `${hours}h`;
    return `${minutes}m`;
  }
  if (hours && minutes) return `${hours}h ${minutes}min`;
  if (hours) return `${hours}h`;
  return `${minutes}min`;
}

export function formatSize(bytes, lang = 'pt') {
  const value = Number(bytes) || 0;
  if (!value) return '';
  const locale = lang === 'en' ? 'en-US' : 'pt-BR';
  const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 0 });
  if (value >= 1024 ** 3) return `${fmt.format(value / 1024 ** 3)} GB`;
  if (value >= 1024 ** 2) return `${fmt.format(value / 1024 ** 2)} MB`;
  if (value >= 1024) return `${fmt.format(value / 1024)} KB`;
  return `${value} B`;
}

export function formatCount(value, lang = 'pt') {
  const number = Number(value) || 0;
  const locale = lang === 'en' ? 'en-US' : 'pt-BR';
  try {
    return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(number);
  } catch {
    return String(number);
  }
}

export function formatInteger(value, lang = 'pt') {
  const locale = lang === 'en' ? 'en-US' : 'pt-BR';
  try { return new Intl.NumberFormat(locale).format(Number(value) || 0); } catch { return String(value || 0); }
}

export function formatDate(timestamp, lang = 'pt') {
  if (!timestamp) return '';
  const locale = lang === 'en' ? 'en-US' : 'pt-BR';
  try {
    return new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function formatRelative(timestamp, lang, t) {
  if (!timestamp) return '';
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return t('justNow');
  if (minutes < 60) return t('minutesAgo', { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('hoursAgo', { n: hours });
  const days = Math.floor(hours / 24);
  if (days === 1) return t('yesterday');
  if (days < 14) return t('daysAgo', { n: days });
  return formatDate(timestamp, lang);
}

export function formatTotalHours(seconds, lang = 'pt') {
  const total = Number(seconds) || 0;
  if (total < 3600) return lang === 'en' ? `${Math.round(total / 60)}m` : `${Math.round(total / 60)} min`;
  const hours = total / 3600;
  const fmt = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 });
  return lang === 'en' ? `${fmt.format(hours)}h` : `${fmt.format(hours)} h`;
}

export function readStored(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeStored(key) {
  try { localStorage.removeItem(key); } catch { /* ignora */ }
}

export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* tenta o fallback */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function safeDecode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

export function randomId(prefix = 'pf') {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}
