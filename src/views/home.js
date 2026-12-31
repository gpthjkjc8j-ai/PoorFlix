import { t, getLanguage, pickLocalized, genreLabel, moodLabel } from '../i18n.js';
import { icon, esc } from '../ui.js';
import {
  formatRuntime, formatCount, formatTime, prefersReducedMotion,
} from '../utils.js';
import {
  getProgress, getContinueList, getHistory, getList, getLikes,
} from '../store.js';
import { getItem, searchCatalog } from '../api.js';
import { CURATED, MOODS } from '../data.js';
import { paletteFor, posterHTML } from '../poster.js';
import { getRecommendations } from '../recommend.js';
import { CURATED_SECTIONS, sectionTitle, sectionSubtitle } from '../collections.js';
import {
  cardHTML, railHTML, resumeCardsHTML, skeletonCardsHTML, detailMetaChips, reasonText, normalizeCardItem,
} from '../components.js';

const HOME_SECTION_SLUGS = ['bobina', 'classicos', 'noir', 'medo', 'rir', 'abertos', 'curtas', 'silenciosos'];
const MOOD_ICONS = { rir: 'smile', suspense: 'eye', medo: 'moon', sonhar: 'spark', amar: 'heart', aventura: 'compass', refletir: 'lamp' };

function hasTasteSignals() {
  return getHistory().length > 0 || getList().length > 0 || getLikes().length > 0;
}

function heroCtaLabel(item) {
  const progress = getProgress(item.id);
  return progress && !progress.completed && progress.t > 5 ? t('resume') : t('watchNow');
}

export function renderHome(app, params, token) {
  const lang = getLanguage();
  const featured = CURATED.filter((item) => item.featured);
  const slides = featured.length ? featured : CURATED.slice(0, 5);
  const moodLinks = MOODS.map((mood) => `<a class="mood-chip" href="#/explorar?mood=${mood.id}" style="--mood-color:${mood.color}">
    <span class="mood-chip__icon">${icon(MOOD_ICONS[mood.id] || 'spark', { size: 18 })}</span>
    <span>${esc(moodLabel(mood.id, lang))}</span>
  </a>`).join('');

  app.main.innerHTML = `<div class="home">
    <section class="hero" data-hero aria-label="${esc(t('heroKicker'))}">
      <div class="hero__bg" data-hero-bg aria-hidden="true"></div>
      <div class="hero__grain" aria-hidden="true"></div>
      <div class="hero__inner">
        <div class="hero__copy">
          <p class="hero__kicker">${icon('ticket', { size: 16 })}<span>${esc(t('heroKicker'))}</span></p>
          <h1 class="hero__title" data-hero-title></h1>
          <p class="hero__tagline" data-hero-tagline></p>
          <div class="hero__meta" data-hero-meta></div>
          <p class="hero__synopsis" data-hero-synopsis></p>
          <div class="hero__actions">
            <button class="btn btn--primary btn--large" type="button" data-hero-play data-play="">${icon('play', { size: 19 })}<span data-hero-play-label>${esc(t('watchNow'))}</span></button>
            <a class="btn btn--ghost-light" data-hero-more href="#/">${icon('info', { size: 18 })}<span>${esc(t('moreInfo'))}</span></a>
            <button class="btn btn--ghost-light btn--icon-text" type="button" data-hero-list data-list-toggle="" aria-pressed="false">${icon('bookmark', { size: 18 })}<span data-list-label>${esc(t('addToList'))}</span></button>
          </div>
          <p class="hero__quality" data-hero-quality></p>
        </div>
        <div class="hero__art">
          <div class="hero__poster" data-hero-poster></div>
          <div class="hero__ticket">
            <span class="hero__ticket-icon">${icon('ticket', { size: 20 })}</span>
            <span class="hero__ticket-copy">
              <strong>${esc(t('heroFree'))}</strong>
              <span>${esc(t('heroLegal'))}</span>
            </span>
          </div>
          <div class="hero__controls">
            <div class="hero__dots" data-hero-dots></div>
            <div class="hero__arrows">
              <button class="hero__arrow" type="button" data-hero-prev aria-label="${esc(t('heroPrev'))}">${icon('chevronLeft', { size: 22 })}</button>
              <button class="hero__arrow" type="button" data-hero-next aria-label="${esc(t('heroNext'))}">${icon('chevronRight', { size: 22 })}</button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="mood-strip" aria-labelledby="mood-title">
      <h2 class="mood-strip__title" id="mood-title">${esc(t('moodTitle'))}</h2>
      <div class="mood-strip__list">${moodLinks}</div>
    </section>

    <div class="catalog-note" data-catalog-note>
      ${icon('film', { size: 16 })}
      <span data-catalog-note-text>${esc(t('catalogStatCurated', { count: CURATED.length }))}</span>
      <a href="#/explorar" class="catalog-note__link">${esc(t('navExplore'))} ${icon('arrowRight', { size: 14 })}</a>
    </div>

    <div class="home__rails" data-home-rails></div>
  </div>`;

  const q = (selector) => app.main.querySelector(selector);
  const heroEl = q('[data-hero]');
  const heroBg = q('[data-hero-bg]');
  const els = {
    title: q('[data-hero-title]'),
    tagline: q('[data-hero-tagline]'),
    meta: q('[data-hero-meta]'),
    synopsis: q('[data-hero-synopsis]'),
    play: q('[data-hero-play]'),
    playLabel: q('[data-hero-play-label]'),
    more: q('[data-hero-more]'),
    list: q('[data-hero-list]'),
    listLabel: q('[data-hero-list] [data-list-label]'),
    quality: q('[data-hero-quality]'),
    poster: q('[data-hero-poster]'),
    dots: q('[data-hero-dots]'),
    prev: q('[data-hero-prev]'),
    next: q('[data-hero-next]'),
    rails: q('[data-home-rails]'),
    catalogNote: q('[data-catalog-note-text]'),
  };

  els.dots.innerHTML = slides.map((item, index) =>
    `<button class="hero__dot" type="button" data-hero-dot="${index}" aria-label="${esc(t('heroDot', { n: index + 1 }))}"></button>`).join('');

  let current = 0;
  let heroTimer = null;
  let heroPaused = false;
  let heroQualityToken = 0;

  function applyListButton(item) {
    const saved = !!app.isInList(item.id);
    els.list.classList.toggle('is-active', saved);
    els.list.setAttribute('aria-pressed', saved ? 'true' : 'false');
    els.list.dataset.listToggle = item.id;
    const check = app.main.querySelector(`[data-list-toggle="${cssEscape(item.id)}"]`);
    if (check === els.list || !check) {
      els.list.innerHTML = `${icon('bookmark', { size: 18 })}<span data-list-label>${esc(saved ? t('inList') : t('addToList'))}</span>`;
      els.listLabel = els.list.querySelector('[data-list-label]');
    }
  }

  function applyQuality(item, full) {
    if (!full || !full.bestHeight) {
      els.quality.innerHTML = '';
      els.quality.hidden = true;
      return;
    }
    els.quality.hidden = false;
    const hd = full.bestHeight >= 1080;
    const message = hd
      ? t('heroQualityHD', { quality: full.bestLabel })
      : t('heroQuality', { quality: full.bestLabel });
    els.quality.classList.toggle('is-ai', !hd);
    els.quality.innerHTML = `${icon(hd ? 'check' : 'sparkles', { size: 16 })}<span>${esc(message)}</span>`;
  }

  function setHero(index) {
    if (!slides.length) return;
    current = (index + slides.length) % slides.length;
    const item = slides[current];
    const palette = paletteFor(item);
    heroEl.style.setProperty('--p-bg', palette.bg);
    heroEl.style.setProperty('--p-a', palette.a);
    heroEl.style.setProperty('--p-b', palette.b);
    heroEl.style.setProperty('--p-ink', palette.ink);
    els.title.textContent = item.title;
    document.title = `${item.title} — PoorFlix`;
    els.tagline.textContent = pickLocalized(item.tagline, lang);
    els.meta.innerHTML = detailMetaChips({ ...item, runtimeSeconds: item.runtimeMin ? item.runtimeMin * 60 : 0 });
    els.synopsis.textContent = pickLocalized(item.synopsis, lang);
    els.play.dataset.play = item.id;
    els.playLabel.textContent = heroCtaLabel(item);
    els.more.href = `#/filme/${encodeURIComponent(item.id)}`;
    applyListButton(item);
    els.poster.innerHTML = posterHTML(item, { variant: 'hero' });
    heroEl.dataset.item = item.id;
    for (const dot of els.dots.querySelectorAll('[data-hero-dot]')) {
      const active = Number(dot.dataset.heroDot) === current;
      dot.classList.toggle('is-active', active);
      if (active) dot.setAttribute('aria-current', 'true'); else dot.removeAttribute('aria-current');
    }
    // Ajusta a luz de fundo ao cartaz atual.
    heroBg.innerHTML = `<span class="hero__orb hero__orb--a"></span><span class="hero__orb hero__orb--b"></span>`;
    heroBg.className = `hero__bg hero__bg--${palette.name}`;

    // Qualidade real da fonte (sem bloquear a renderização do destaque).
    els.quality.hidden = true;
    els.quality.innerHTML = '';
    const qualityToken = ++heroQualityToken;
    const cached = app.getCachedItem(item.id);
    if (cached) {
      applyQuality(item, cached);
    } else {
      getItem(item.id).then((full) => {
        if (!app.isActive(token) || qualityToken !== heroQualityToken) return;
        app.rememberItems([full]);
        applyQuality(item, full);
      }).catch(() => { /* mantém o selo oculto se o acervo não responder */ });
    }
  }

  function stopAuto() {
    if (heroTimer) clearInterval(heroTimer);
    heroTimer = null;
  }

  function startAuto() {
    stopAuto();
    if (slides.length < 2 || heroPaused || prefersReducedMotion() || document.hidden) return;
    heroTimer = setInterval(() => {
      if (!app.isActive(token)) return;
      setHero(current + 1);
    }, 9000);
  }

  els.prev.addEventListener('click', () => { setHero(current - 1); startAuto(); });
  els.next.addEventListener('click', () => { setHero(current + 1); startAuto(); });
  els.dots.addEventListener('click', (event) => {
    const dot = event.target.closest('[data-hero-dot]');
    if (!dot) return;
    setHero(Number(dot.dataset.heroDot));
    startAuto();
  });
  heroEl.addEventListener('mouseenter', () => { heroPaused = true; stopAuto(); });
  heroEl.addEventListener('mouseleave', () => { heroPaused = false; startAuto(); });
  heroEl.addEventListener('focusin', () => { heroPaused = true; stopAuto(); });
  heroEl.addEventListener('focusout', (event) => {
    if (!heroEl.contains(event.relatedTarget)) {
      heroPaused = false;
      startAuto();
    }
  });
  const onVisibility = () => { if (document.hidden) stopAuto(); else startAuto(); };
  document.addEventListener('visibilitychange', onVisibility);
  app.cleanup(() => {
    stopAuto();
    document.removeEventListener('visibilitychange', onVisibility);
  });

  setHero(0);
  startAuto();

  // ----- Prateleiras editoriais e personalizadas -----
  const rails = [];
  const visibleContinue = getContinueList().slice(0, 12);
  if (visibleContinue.length) {
    rails.push(`<section class="rail rail--continue" aria-labelledby="rail-continue-title">
      <div class="rail__head">
        <div class="rail__heading">
          <h2 class="rail__title" id="rail-continue-title">${esc(t('railContinue'))}</h2>
        </div>
      </div>
      <div class="rail__track rail__track--resume">${resumeCardsHTML(visibleContinue)}</div>
    </section>`);
  }

  if (hasTasteSignals()) {
    const picks = getRecommendations({ limit: 10 });
    if (picks.length) {
      rails.push(railHTML({
        id: 'for-you',
        title: t('railForYou'),
        subtitle: t('railForYouSub'),
        items: picks.map((pick) => pick.item),
        noteFor: (_item, index) => reasonText(picks[index]?.reason),
      }));
    }
  }

  for (const slug of HOME_SECTION_SLUGS) {
    const section = CURATED_SECTIONS.find((entry) => entry.slug === slug);
    if (!section) continue;
    const items = CURATED.filter(section.match);
    if (!items.length) continue;
    const html = railHTML({
      id: `section-${section.slug}`,
      title: sectionTitle(section, lang),
      subtitle: sectionSubtitle(section, lang),
      items,
      href: `#/colecao/${section.slug}`,
    });
    if (html) rails.push(html);
  }

  // Prateleiras dinâmicas (acervo ao vivo)
  const dynamicSections = [
    { key: 'popular', params: { sort: 'popular' }, rows: 16, title: t('railArchive'), subtitle: t('railArchiveSub'), href: '#/explorar?ordem=popular' },
    { key: 'pt', params: { lang: 'pt', sort: 'popular' }, rows: 12, title: t('railPortuguese'), subtitle: t('railPortugueseSub'), href: '#/explorar?lang=pt' },
  ];
  for (const dyn of dynamicSections) {
    rails.push(`<section class="rail rail--dynamic" data-dynamic-rail="${dyn.key}" aria-busy="true" aria-labelledby="rail-dyn-${dyn.key}-title">
      <div class="rail__head">
        <div class="rail__heading">
          <h2 class="rail__title" id="rail-dyn-${dyn.key}-title">${esc(dyn.title)}</h2>
          <p class="rail__sub">${esc(dyn.subtitle)}</p>
        </div>
        <div class="rail__tools">
          <a class="rail__all" href="${dyn.href}">${esc(t('seeAll'))} ${icon('arrowRight', { size: 15 })}</a>
          <div class="rail__nav">
            <button class="rail__nav-btn" type="button" data-rail-dir="-1" aria-label="${esc(t('heroPrev'))}">${icon('chevronLeft', { size: 18 })}</button>
            <button class="rail__nav-btn" type="button" data-rail-dir="1" aria-label="${esc(t('heroNext'))}">${icon('chevronRight', { size: 18 })}</button>
          </div>
        </div>
      </div>
      <div class="rail__track" data-rail-track data-dyn-body>${skeletonCardsHTML(5)}</div>
    </section>`);
  }

  els.rails.innerHTML = rails.join('');

  for (const dyn of dynamicSections) {
    const sectionEl = els.rails.querySelector(`[data-dynamic-rail="${dyn.key}"]`);
    if (!sectionEl) continue;
    searchCatalog({ ...dyn.params, rows: dyn.rows, page: 1 }).then((result) => {
      if (!app.isActive(token)) return;
      const items = (result.items || []).map(normalizeCardItem).filter(Boolean);
      sectionEl.setAttribute('aria-busy', 'false');
      if (!items.length) {
        sectionEl.remove();
        return;
      }
      app.rememberItems(items);
      const body = sectionEl.querySelector('[data-dyn-body]');
      body.innerHTML = items.map((item) => cardHTML(item)).join('');
      if (dyn.key === 'popular' && result.total) {
        els.catalogNote.textContent = t('catalogStat', { count: formatCount(result.total, lang) });
      }
    }).catch(() => {
      if (!app.isActive(token)) return;
      sectionEl.remove();
    });
  }
}

function cssEscape(value) {
  if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(value);
  return String(value).replace(/["\\]/g, '\\$&');
}
