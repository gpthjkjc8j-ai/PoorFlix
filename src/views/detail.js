import { t, getLanguage, pickLocalized, languageName } from '../i18n.js';
import { icon, esc } from '../ui.js';
import { formatSize, formatRuntime, formatTime } from '../utils.js';
import { getItem, curatedStub } from '../api.js';
import { isInList, getProgress, getLike } from '../store.js';
import { getRecommendations } from '../recommend.js';
import { paletteFor, posterHTML } from '../poster.js';
import {
  detailMetaChips, railHTML, licenseLabel, normalizeCardItem,
} from '../components.js';

function loadingHTML() {
  return `<div class="detail detail--loading">
    <div class="detail__top">
      <button class="back-link" type="button" data-back>${icon('arrowLeft', { size: 17 })}<span>${esc(t('back'))}</span></button>
    </div>
    <div class="detail__grid">
      <div class="skeleton skeleton--detail-poster"></div>
      <div class="detail__info">
        <div class="skeleton skeleton--line skeleton--short"></div>
        <div class="skeleton skeleton--title"></div>
        <div class="skeleton skeleton--line"></div>
        <div class="skeleton skeleton--line"></div>
        <div class="skeleton skeleton--line skeleton--short"></div>
        <p class="detail__loading-text">${esc(t('loadingDetails'))}</p>
      </div>
    </div>
  </div>`;
}

function errorHTML(app, id, stub, error) {
  const data = normalizeCardItem(stub) || { id, title: id, year: null };
  const message = error?.offline ? t('errorNetwork') : (error?.message || t('errorDetails'));
  return `<div class="detail detail--error-page">
    <div class="detail__top">
      <button class="back-link" type="button" data-back>${icon('arrowLeft', { size: 17 })}<span>${esc(t('back'))}</span></button>
    </div>
    <div class="error-card">
      ${stub ? `<div class="error-card__poster">${posterHTML(data, { variant: 'mini' })}</div>` : ''}
      <div class="error-card__body">
        <span class="error-card__icon">${icon('alert', { size: 26 })}</span>
        <h1 class="error-card__title">${esc(stub ? data.title : t('errorDetails'))}</h1>
        <p class="error-card__text">${esc(message)}</p>
        <p class="error-card__hint">${esc(t('errorDetailsHint'))}</p>
        <div class="error-card__actions">
          <button class="btn btn--primary" type="button" data-retry-detail="${esc(id)}">${icon('replay', { size: 17 })}<span>${esc(t('retry'))}</span></button>
          <a class="btn btn--ghost-light" href="#/explorar">${esc(t('backToExplore'))}</a>
        </div>
      </div>
    </div>
  </div>`;
}

function captionsSummary(subtitles, lang) {
  if (!subtitles?.length) return t('noCaptions');
  const seen = new Set();
  const names = [];
  for (const sub of subtitles) {
    let label = languageName(sub.lang, lang);
    if (sub.auto) label = `${label} (${t('subtitlesAuto').toLowerCase()})`;
    if (!seen.has(label)) { seen.add(label); names.push(label); }
  }
  return t('captionsAvailable', { langs: names.join(', ') });
}

function sourceNote(item) {
  if (item.license === 'cc-by' || item.license === 'cc-by-sa') return t('sourceNoteOpen');
  if (item.curated) return t('sourceNotePublic');
  return t('sourceNoteArchive');
}

export function renderDetail(app, id, token) {
  const lang = getLanguage();
  app.main.innerHTML = loadingHTML();
  let cancelled = false;
  app.cleanup(() => { cancelled = true; });

  getItem(id).then((item) => {
    if (cancelled || !app.isActive(token)) return;
    app.rememberItems([item]);
    document.title = `${item.title}${item.year ? ` (${item.year})` : ''} — PoorFlix`;
    renderDetailContent(app, item, lang);
  }).catch((error) => {
    if (cancelled || !app.isActive(token)) return;
    const stub = curatedStub(id) || app.resolveItem(id);
    document.title = `${stub?.title || id} — PoorFlix`;
    app.main.innerHTML = errorHTML(app, id, stub, error);
  });
}

function renderDetailContent(app, item, lang) {
  if (!app.main) return;
  const curated = !!item.curated;
  const saved = isInList(item.id);
  const liked = getLike(item.id) === 1;
  const progress = getProgress(item.id);
  const hasProgress = !!(progress && !progress.completed && progress.t > 5 && progress.d > 0);
  const videos = item.videos || [];
  const subtitles = item.subtitles || [];
  const hasVideos = videos.length > 0;
  const bestHeight = item.bestHeight || 0;
  const bestLabel = item.bestLabel || '';
  const aiEligible = hasVideos && bestHeight > 0 && bestHeight < 1080;
  const hdNative = hasVideos && bestHeight >= 1080;
  const palette = paletteFor(item);
  const tagline = item.tagline ? pickLocalized(item.tagline, lang) : '';
  const synopsis = item.synopsis ? pickLocalized(item.synopsis, lang) : (item.description || '');
  const recs = getRecommendations({ forItem: item, limit: 8 }).map((entry) => entry.item);
  const ctaLabel = !hasVideos ? t('unavailable') : (hasProgress ? t('resume') : t('watchNow'));

  let aiCallout = '';
  let aiCalloutKind = 'native';
  if (!hasVideos) {
    aiCallout = t('noSources');
    aiCalloutKind = 'muted';
  } else if (aiEligible) {
    aiCallout = t('aiCalloutEligible', { quality: bestLabel || `${bestHeight}p` });
    aiCalloutKind = 'ai';
  } else if (hdNative) {
    aiCallout = t('aiCalloutHD', { quality: bestLabel || `${bestHeight}p` });
    aiCalloutKind = 'hd';
  } else {
    aiCallout = t('aiCalloutUnknown');
    aiCalloutKind = 'muted';
  }

  const badges = [];
  badges.push(`<span class="badge badge--license">${icon('shield', { size: 14 })}<span>${esc(licenseLabel(item))}</span></span>`);
  if (curated) badges.push(`<span class="badge badge--curated">${icon('spark', { size: 14 })}<span>${esc(t('curatedBadge'))}</span></span>`);
  if (bestLabel) badges.push(`<span class="badge badge--quality">${esc(bestLabel)}</span>`);
  if (aiEligible) badges.push(`<span class="badge badge--ai">${icon('sparkles', { size: 14 })}<span>${esc(t('aiBadge'))} 1080p</span></span>`);
  if (item.has4k) badges.push(`<span class="badge badge--quality">4K</span>`);

  const credits = [];
  if (item.director) credits.push([t('directedBy'), item.director]);
  if (item.cast) credits.push([t('starring'), item.cast]);
  if (!curated && item.creator && item.creator !== item.director) credits.push([t('fromCreator'), item.creator]);

  const variantsRows = videos.map((variant, index) => {
    const size = formatSize(variant.size, lang);
    const dims = variant.width && variant.height ? `${variant.width}×${variant.height}` : '—';
    return `<div class="source-row ${index === 0 ? 'is-best' : ''}">
      <span class="source-row__quality">${esc(variant.label || t('quality'))}</span>
      <span class="source-row__dims">${esc(dims)}</span>
      <span class="source-row__size">${esc(size || '—')}</span>
      ${index === 0 ? `<span class="p-tag">${esc(t('bestSource'))}</span>` : '<span></span>'}
      <a class="source-row__download" href="${esc(variant.downloadUrl)}" download aria-label="${esc(`${t('downloadFile')} — ${variant.label || ''}`)}" title="${esc(t('downloadFile'))}">${icon('download', { size: 18 })}</a>
    </div>`;
  }).join('');

  const metaChips = detailMetaChips({ ...item, runtimeSeconds: item.runtimeSeconds || (item.runtimeMin ? item.runtimeMin * 60 : 0) });
  const recRail = recs.length ? railHTML({ id: 'detail-recs', title: t('youMightLike'), items: recs }) : '';

  app.main.innerHTML = `<div class="detail" style="--p-bg:${palette.bg};--p-a:${palette.a};--p-b:${palette.b};--p-ink:${palette.ink}">
    <div class="detail__glow" aria-hidden="true"></div>
    <div class="detail__top">
      <button class="back-link" type="button" data-back>${icon('arrowLeft', { size: 17 })}<span>${esc(t('back'))}</span></button>
    </div>

    <div class="detail__grid">
      <aside class="detail__art" aria-hidden="true">
        <div class="detail__poster">${posterHTML(item, { variant: 'detail' })}</div>
      </aside>

      <div class="detail__info">
        <div class="detail__badges">${badges.join('')}</div>
        <h1 class="detail__title">${esc(item.title)}</h1>
        ${tagline ? `<p class="detail__tagline">${esc(tagline)}</p>` : ''}
        <div class="detail__meta">${metaChips}</div>
        ${synopsis ? `<p class="detail__synopsis">${esc(synopsis)}</p>` : ''}

        ${credits.length ? `<dl class="credit-list">
          ${credits.map(([label, value]) => `<div class="credit-row"><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}
        </dl>` : ''}

        <div class="detail__actions">
          <button class="btn btn--primary btn--large detail__play" type="button" data-play="${esc(item.id)}" ${hasVideos ? '' : 'disabled'}>
            ${icon('play', { size: 20 })}<span>${esc(ctaLabel)}</span>
            ${hasVideos && bestLabel ? `<span class="btn__suffix">${esc(bestLabel)}${aiEligible ? ' + IA' : ''}</span>` : ''}
          </button>
          <button class="btn btn--ghost-light detail__list ${saved ? 'is-active' : ''}" type="button" data-list-toggle="${esc(item.id)}" aria-pressed="${saved ? 'true' : 'false'}">
            ${icon(saved ? 'check' : 'plus', { size: 18 })}<span data-list-label>${esc(saved ? t('inList') : t('addToList'))}</span>
          </button>
          <button class="icon-action ${liked ? 'is-active' : ''}" type="button" data-like="${esc(item.id)}" aria-pressed="${liked ? 'true' : 'false'}" aria-label="${esc(liked ? t('likedFilm') : t('likeFilm'))}" title="${esc(liked ? t('likedFilm') : t('likeFilm'))}">
            ${icon('heart', { size: 20 })}<span>${esc(liked ? t('likedFilm') : t('likeFilm'))}</span>
          </button>
          <button class="icon-action" type="button" data-share="${esc(item.id)}" aria-label="${esc(t('share'))}" title="${esc(t('share'))}">
            ${icon('share', { size: 20 })}
          </button>
        </div>

        ${hasProgress ? `<p class="detail__resume-note">${icon('clock', { size: 15 })}<span>${esc(t('watchedPercent', { percent: Math.round((progress.t / progress.d) * 100) }))} · ${esc(t('remainingTime', { time: formatRuntime(Math.max(0, progress.d - progress.t), lang) }))}</span></p>` : ''}
      </div>
    </div>

    <div class="detail__panels">
      <section class="panel panel--quality" aria-labelledby="quality-title">
        <header class="panel__head">
          <span class="panel__icon">${icon('sparkles', { size: 22 })}</span>
          <div>
            <h2 id="quality-title">${esc(t('qualityAndAI'))}</h2>
            <p>${esc(t('qualityIntro'))}</p>
          </div>
        </header>

        <div class="ai-callout ai-callout--${aiCalloutKind}">
          <span class="ai-callout__icon">${icon(aiCalloutKind === 'ai' ? 'bolt' : aiCalloutKind === 'hd' ? 'check' : 'info', { size: 20 })}</span>
          <div>
            <p class="ai-callout__text">${esc(aiCallout)}</p>
            ${aiCalloutKind === 'ai' ? `<p class="ai-callout__note">${esc(t('aiLocalNote'))}</p>` : ''}
          </div>
        </div>

        ${hasVideos ? `<div class="source-table" role="group" aria-label="${esc(t('sourceList'))}">
          ${variantsRows}
        </div>` : `<p class="panel__note">${esc(t('noSources'))} ${esc(t('noSourcesHint'))}</p>`}

        <p class="panel__captions">${icon('captions', { size: 17 })}<span>${esc(captionsSummary(subtitles, lang))}</span></p>
        <p class="panel__note">${esc(t('downloadHint'))}</p>
      </section>

      <section class="panel panel--source" aria-labelledby="source-title">
        <header class="panel__head">
          <span class="panel__icon">${icon('shield', { size: 22 })}</span>
          <div>
            <h2 id="source-title">${esc(t('sourceAndLicense'))}</h2>
            <p>${esc(t('sourceArchive'))}</p>
          </div>
        </header>
        <p class="panel__note panel__note--lead">${esc(sourceNote(item))}</p>
        ${!curated && item.description ? `<div class="archive-desc">
          <h3>${esc(t('archiveDescription'))}</h3>
          <p>${esc(item.description)}</p>
        </div>` : ''}
        <a class="btn btn--ghost-light btn--small panel__archive-link" href="${esc(item.sourceUrl || `https://archive.org/details/${encodeURIComponent(item.id)}`)}" target="_blank" rel="noopener noreferrer">
          ${icon('external', { size: 16 })}<span>${esc(t('viewOnArchive'))}</span>
        </a>
      </section>
    </div>

    ${recRail ? `<section class="detail__recommend" aria-label="${esc(t('youMightLike'))}">${recRail}</section>` : ''}
  </div>`;

}
