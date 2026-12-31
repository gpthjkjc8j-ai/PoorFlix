import { t, getLanguage, genreLabel, moodLabel, languageName } from './i18n.js';
import { icon, esc } from './ui.js';
import { posterHTML } from './poster.js';
import { formatRuntime, formatTime, formatSize } from './utils.js';
import { LICENSE_LABELS } from './data.js';

export function qualityLabelForHeight(height) {
  if (!height) return '';
  if (height >= 2160) return '4K';
  if (height >= 1440) return '1440p';
  if (height >= 1080) return '1080p';
  if (height >= 720) return '720p';
  if (height >= 480) return '480p';
  if (height >= 360) return '360p';
  return `${height}p`;
}

export function normalizeCardItem(item) {
  if (!item) return null;
  return {
    ...item,
    id: item.id || item.identifier,
    title: item.title || item.id || item.identifier,
    year: item.year || null,
    genres: Array.isArray(item.genres) ? item.genres : [],
    moods: Array.isArray(item.moods) ? item.moods : [],
    lang: item.lang || item.languageCode || item.language || 'other',
    license: item.license || 'archive',
  };
}

export function primaryGenre(item) {
  const first = (item?.genres || [])[0];
  return first ? genreLabel(first) : '';
}

export function metaLine(item, { includeRuntime = true } = {}) {
  const bits = [];
  if (item?.year) bits.push(`<span>${esc(item.year)}</span>`);
  const genre = primaryGenre(item);
  if (genre) bits.push(`<span>${esc(genre)}</span>`);
  if (includeRuntime && item?.runtimeMin) bits.push(`<span>${esc(formatRuntime(item.runtimeMin * 60, getLanguage()))}</span>`);
  else if (includeRuntime && item?.lengthSeconds) bits.push(`<span>${esc(formatRuntime(item.lengthSeconds, getLanguage()))}</span>`);
  return bits.join('');
}

export function cardHTML(item, { note = '', className = '' } = {}) {
  const data = normalizeCardItem(item);
  if (!data?.id) return '';
  const href = `#/filme/${encodeURIComponent(data.id)}`;
  const label = `${data.title}${data.year ? ` (${data.year})` : ''}`;
  return `<a class="card ${className}" href="${href}" aria-label="${esc(label)}">
    <div class="card__media">
      ${posterHTML(data, { variant: 'card' })}
      <span class="card__overlay" aria-hidden="true">${icon('play', { size: 18 })}<span>${esc(t('openInPlayer'))}</span></span>
    </div>
    <div class="card__meta">${metaLine(data)}</div>
    ${note ? `<div class="card__note">${icon('sparkles', { size: 12 })}<span>${esc(note)}</span></div>` : ''}
  </a>`;
}

function safeDomId(value) {
  return String(value || 'rail').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48);
}

export function railHTML({ id, title, subtitle = '', items = [], href = '', noteFor = null, className = '' }) {
  const list = (items || []).map(normalizeCardItem).filter(Boolean);
  if (!list.length) return '';
  const domId = safeDomId(id);
  const cards = list.map((item, index) => {
    const note = typeof noteFor === 'function' ? noteFor(item, index) : '';
    return cardHTML(item, { note });
  }).join('');
  return `<section class="rail ${className}" aria-labelledby="rail-${domId}-title">
    <div class="rail__head">
      <div class="rail__heading">
        <h2 class="rail__title" id="rail-${domId}-title">${esc(title)}</h2>
        ${subtitle ? `<p class="rail__sub">${esc(subtitle)}</p>` : ''}
      </div>
      <div class="rail__tools">
        ${href ? `<a class="rail__all" href="${href}">${esc(t('seeAll'))} ${icon('arrowRight', { size: 15 })}</a>` : ''}
        <div class="rail__nav" aria-hidden="false">
          <button class="rail__nav-btn" type="button" data-rail-dir="-1" aria-label="${esc(t('heroPrev'))}">${icon('chevronLeft', { size: 18 })}</button>
          <button class="rail__nav-btn" type="button" data-rail-dir="1" aria-label="${esc(t('heroNext'))}">${icon('chevronRight', { size: 18 })}</button>
        </div>
      </div>
    </div>
    <div class="rail__track" data-rail-track>${cards}</div>
  </section>`;
}

export function resumeCardsHTML(entries) {
  const lang = getLanguage();
  if (!entries?.length) return '';
  return entries.map((entry) => {
    const stub = normalizeCardItem(entry.stub);
    if (!stub?.id) return '';
    const pct = entry.d > 0 ? Math.max(1, Math.min(100, Math.round((entry.t / entry.d) * 100))) : 0;
    const remaining = formatRuntime(Math.max(0, entry.d - entry.t), lang);
    const label = `${t('resumeWatching')}: ${stub.title}`;
    return `<button class="resume-card" type="button" data-play="${esc(stub.id)}" aria-label="${esc(label)}">
      <span class="resume-card__poster">${posterHTML(stub, { variant: 'mini' })}</span>
      <span class="resume-card__body">
        <strong class="resume-card__title">${esc(stub.title)}</strong>
        <span class="resume-card__meta">${esc(stub.year || '')}${stub.year ? ' · ' : ''}${esc(t('watchedPercent', { percent: pct }))}</span>
        <span class="resume-card__progress"><span style="width:${pct}%"></span></span>
        <span class="resume-card__time">${esc(t('remainingTime', { time: remaining }))}</span>
      </span>
      <span class="resume-card__play" aria-hidden="true">${icon('play', { size: 18 })}</span>
    </button>`;
  }).join('');
}

export function emptyStateHTML({ iconName = 'popcorn', title, text, actionHref = '', actionLabel = '', actionAttr = '' }) {
  return `<div class="empty-state">
    <span class="empty-state__icon">${icon(iconName, { size: 32 })}</span>
    <h2 class="empty-state__title">${esc(title)}</h2>
    <p class="empty-state__text">${esc(text)}</p>
    ${actionHref || actionAttr ? `<a class="btn btn--primary" href="${esc(actionHref || '#/explorar')}" ${actionAttr}>${esc(actionLabel)}</a>` : ''}
  </div>`;
}

export function skeletonCardsHTML(count = 6, { className = '' } = {}) {
  return Array.from({ length: count }, () => `<div class="card card--skeleton ${className}" aria-hidden="true">
    <div class="skeleton skeleton--poster"></div>
    <div class="skeleton skeleton--line"></div>
  </div>`).join('');
}

export function skeletonRailHTML() {
  return `<div class="rail__track" aria-hidden="true">${skeletonCardsHTML(5)}</div>`;
}

export function reasonText(reason) {
  if (!reason) return '';
  const lang = getLanguage();
  if (reason.type === 'genre' && reason.genre) return t('becauseYouLike', { genre: genreLabel(reason.genre, lang) });
  if (reason.type === 'mood' && reason.mood) return t('becauseYouLike', { genre: moodLabel(reason.mood, lang) });
  return t('pickedForYou');
}

export function licenseLabel(item) {
  const map = LICENSE_LABELS[item?.license] || LICENSE_LABELS.archive;
  return map[getLanguage()] || map.pt;
}

export function languageLabelFor(item) {
  return languageName(item?.lang || item?.languageCode || 'other');
}

export function qualityBadgeLabel(height) {
  return qualityLabelForHeight(height);
}

export function variantLine(variant, lang = getLanguage()) {
  const parts = [];
  if (variant.height) parts.push(`${variant.label} · ${variant.width || '?'}×${variant.height}`);
  else parts.push(variant.label || t('quality'));
  if (variant.size) parts.push(formatSize(variant.size, lang));
  return parts.filter(Boolean).join(' · ');
}

export function detailMetaChips(item) {
  const lang = getLanguage();
  const chips = [];
  if (item.year) chips.push(`<span class="meta-chip">${esc(item.year)}</span>`);
  const runtimeSeconds = item.runtimeSeconds || (item.runtimeMin ? item.runtimeMin * 60 : 0);
  if (runtimeSeconds) chips.push(`<span class="meta-chip">${esc(formatRuntime(runtimeSeconds, lang))}</span>`);
  if (item.lang) chips.push(`<span class="meta-chip">${esc(languageName(item.lang, lang))}</span>`);
  for (const genre of (item.genres || []).slice(0, 3)) chips.push(`<span class="meta-chip meta-chip--genre">${esc(genreLabel(genre, lang))}</span>`);
  return chips.join('');
}

export function formatClock(seconds) {
  return formatTime(seconds, { forceHours: seconds >= 3600 });
}
