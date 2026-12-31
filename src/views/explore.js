import { t, getLanguage, pickLocalized, genreLabel, moodLabel } from '../i18n.js';
import { icon, esc } from '../ui.js';
import { debounce, normalizeText, formatInteger } from '../utils.js';
import { searchCatalog } from '../api.js';
import { CURATED, GENRES, MOODS } from '../data.js';
import { CURATED_SECTIONS, sectionTitle, sectionSubtitle } from '../collections.js';
import { cardHTML, railHTML, skeletonCardsHTML, normalizeCardItem, emptyStateHTML } from '../components.js';

const DECADES = [2020, 2010, 2000, 1990, 1980, 1970, 1960, 1950, 1940, 1930, 1920, 1910, 1900];
const QUALITIES = ['', 'hd', '1080p', '720p', '4k'];
const SORTS = ['popular', 'recentes', 'ano-desc', 'ano-asc'];
const LANGS = ['', 'en', 'pt', 'silent'];

function cleanFilters(raw) {
  const genres = new Set(GENRES.map((g) => g.id));
  const moods = new Set(MOODS.map((m) => m.id));
  return {
    q: String(raw.q || '').trim().slice(0, 100),
    genre: genres.has(raw.genre) ? raw.genre : '',
    mood: moods.has(raw.mood) ? raw.mood : '',
    lang: LANGS.includes(raw.lang) ? raw.lang : '',
    decade: DECADES.map(String).includes(String(raw.decade || '')) ? String(raw.decade) : '',
    quality: QUALITIES.includes(raw.quality) ? raw.quality : '',
    sort: SORTS.includes(raw.sort) ? raw.sort : 'popular',
  };
}

function filtersToQuery(filters) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.genre) params.set('genre', filters.genre);
  if (filters.mood) params.set('mood', filters.mood);
  if (filters.lang) params.set('lang', filters.lang);
  if (filters.decade) params.set('decade', filters.decade);
  if (filters.quality) params.set('quality', filters.quality);
  if (filters.sort && filters.sort !== 'popular') params.set('sort', filters.sort);
  const query = params.toString();
  return query ? `#/explorar?${query}` : '#/explorar';
}

function optionList(entries, current) {
  return entries.map(([value, label]) => `<option value="${esc(value)}" ${String(value) === String(current) ? 'selected' : ''}>${esc(label)}</option>`).join('');
}

function curatedMatches(filters, lang) {
  const hasCuratedSignal = !!(filters.q || filters.genre || filters.mood || filters.lang || filters.decade);
  if (!hasCuratedSignal) return [];
  const terms = normalizeText(filters.q).split(/\s+/).filter(Boolean);
  return CURATED.filter((item) => {
    if (filters.genre && !item.genres?.includes(filters.genre)) return false;
    if (filters.mood && !item.moods?.includes(filters.mood)) return false;
    if (filters.lang && item.lang !== filters.lang) return false;
    if (filters.decade && Math.floor(Number(item.year) / 10) * 10 !== Number(filters.decade)) return false;
    if (terms.length) {
      const haystack = normalizeText([
        item.title,
        item.director,
        item.cast,
        pickLocalized(item.synopsis, 'pt'),
        pickLocalized(item.synopsis, 'en'),
        pickLocalized(item.tagline, lang),
        (item.genres || []).map((g) => `${genreLabel(g, 'pt')} ${genreLabel(g, 'en')}`).join(' '),
      ].join(' '));
      if (!terms.every((term) => haystack.includes(term))) return false;
    }
    return true;
  }).slice(0, 8);
}

export function renderExplore(app, rawParams, token) {
  const lang = getLanguage();
  let filters = cleanFilters(rawParams || {});
  let items = [];
  let total = 0;
  let page = 1;
  let hasMore = false;
  let loading = false;
  let loadingMore = false;
  let error = null;
  let loadedOnce = false;
  let requestSeq = 0;

  const genreOptions = [['', t('filterAll')], ...GENRES.map((g) => [g.id, genreLabel(g.id, lang)])];
  const moodOptions = [['', t('filterAll')], ...MOODS.map((m) => [m.id, moodLabel(m.id, lang)])];
  const langOptions = [['', t('filterAll')], ['en', t('languageEn')], ['pt', t('languagePt')], ['silent', lang === 'pt' ? 'Sem diálogo' : 'Silent']];
  const decadeOptions = [['', t('filterAll')], ...DECADES.map((d) => [String(d), t('decadeLabel', { decade: d })])];
  const qualityOptions = [['', t('anyQuality')], ['hd', t('qualityHD')], ['1080p', t('quality1080')], ['720p', t('quality720')], ['4k', t('quality4k')]];
  const sortOptions = [['popular', t('sortPopular')], ['recentes', t('sortNew')], ['ano-desc', t('sortYearDesc')], ['ano-asc', t('sortYearAsc')]];

  app.main.innerHTML = `<div class="explore">
    <header class="explore__head">
      <div class="explore__intro">
        <p class="explore__eyebrow">${icon('reel', { size: 16 })}<span>${esc(t('archiveSource'))} · ${esc(t('sourceArchive'))}</span></p>
        <h1 class="page-title">${esc(t('exploreTitle'))}</h1>
        <p class="page-sub">${esc(t('exploreSub'))}</p>
      </div>
      <button class="btn btn--accent-outline explore__random" type="button" data-explore-random title="${esc(t('randomPickHint'))}">
        ${icon('spark', { size: 18 })}<span>${esc(t('randomPick'))}</span>
      </button>
    </header>

    <section class="filter-console" aria-label="${esc(t('filterSort'))}">
      <div class="filter-search">
        <span class="filter-search__icon">${icon('search', { size: 20 })}</span>
        <input id="explore-q" type="search" inputmode="search" autocomplete="off" spellcheck="false"
          value="${esc(filters.q)}" placeholder="${esc(t('exploreSearchPlaceholder'))}" aria-label="${esc(t('searchButton'))}">
        <button class="filter-search__clear" type="button" data-explore-clear-q aria-label="${esc(t('searchClear'))}" ${filters.q ? '' : 'hidden'}>${icon('x', { size: 18 })}</button>
      </div>
      <div class="filter-row">
        <label class="filter-field">
          <span>${esc(t('filterGenre'))}</span>
          <select id="filter-genre">${optionList(genreOptions, filters.genre)}</select>
        </label>
        <label class="filter-field">
          <span>${esc(t('filterMood'))}</span>
          <select id="filter-mood">${optionList(moodOptions, filters.mood)}</select>
        </label>
        <label class="filter-field">
          <span>${esc(t('filterLang'))}</span>
          <select id="filter-lang">${optionList(langOptions, filters.lang)}</select>
        </label>
        <label class="filter-field">
          <span>${esc(t('filterDecade'))}</span>
          <select id="filter-decade">${optionList(decadeOptions, filters.decade)}</select>
        </label>
        <label class="filter-field">
          <span>${esc(t('filterQuality'))}</span>
          <select id="filter-quality">${optionList(qualityOptions, filters.quality)}</select>
        </label>
        <label class="filter-field">
          <span>${esc(t('filterSort'))}</span>
          <select id="filter-sort">${optionList(sortOptions, filters.sort)}</select>
        </label>
        <button class="filter-clear" type="button" data-explore-clear-filters>${icon('x', { size: 15 })}<span>${esc(t('clearFilters'))}</span></button>
      </div>
    </section>

    <section class="explore__curated" data-explore-curated hidden aria-labelledby="explore-curated-title"></section>

    <section class="explore__results" aria-live="polite" aria-busy="false" data-explore-results>
      <div class="results-head">
        <h2 class="results-title" id="explore-results-title">${esc(t('archiveResults'))}</h2>
        <p class="results-count" data-results-count></p>
      </div>
      <div class="grid" data-results-grid></div>
      <div class="results-foot">
        <p class="results-error" data-results-error hidden></p>
        <button class="btn btn--ghost-light results-more" type="button" data-explore-more hidden>${esc(t('loadMore'))}</button>
      </div>
    </section>
  </div>`;

  const q = (selector) => app.main.querySelector(selector);
  const searchInput = q('#explore-q');
  const clearQBtn = q('[data-explore-clear-q]');
  const selects = {
    genre: q('#filter-genre'),
    mood: q('#filter-mood'),
    lang: q('#filter-lang'),
    decade: q('#filter-decade'),
    quality: q('#filter-quality'),
    sort: q('#filter-sort'),
  };
  const curatedSection = q('[data-explore-curated]');
  const resultsSection = q('[data-explore-results]');
  const gridEl = q('[data-results-grid]');
  const countEl = q('[data-results-count]');
  const errorEl = q('[data-results-error]');
  const moreBtn = q('[data-explore-more]');

  function renderCurated() {
    const matches = curatedMatches(filters, lang);
    if (!matches.length) {
      curatedSection.hidden = true;
      curatedSection.innerHTML = '';
      return;
    }
    curatedSection.hidden = false;
    curatedSection.innerHTML = `<div class="results-head">
        <h2 class="results-title" id="explore-curated-title">${esc(t('curatedMatches'))}</h2>
        <p class="results-count">${esc(t('catalogStatCurated', { count: matches.length }))}</p>
      </div>
      <div class="rail__track rail__track--curated">${matches.map((item) => cardHTML(item)).join('')}</div>`;
  }

  function renderResults() {
    const resultsSection = app.main.querySelector('[data-explore-results]');
    if (!resultsSection) return;
    resultsSection.setAttribute('aria-busy', loading ? 'true' : 'false');
    const grid = resultsSection.querySelector('[data-results-grid]');
    const countEl = resultsSection.querySelector('[data-results-count]');
    const errorEl = resultsSection.querySelector('[data-results-error]');
    const moreBtn = resultsSection.querySelector('[data-explore-more]');

    errorEl.hidden = true;
    errorEl.innerHTML = '';
    moreBtn.hidden = true;
    moreBtn.disabled = false;
    moreBtn.textContent = t('loadMore');

    if (loading && !items.length) {
      countEl.textContent = t('searchLoading');
      grid.className = 'grid grid--loading';
      grid.innerHTML = skeletonCardsHTML(8);
      return;
    }
    grid.className = 'grid';
    if (error && !items.length) {
      countEl.textContent = '';
      grid.innerHTML = `<div class="results-empty">
        <span class="results-empty__icon">${icon('wifiOff', { size: 30 })}</span>
        <h3>${esc(t('errorCatalog'))}</h3>
        <p>${esc(error.offline ? t('errorNetwork') : (error.message || t('errorGeneric')))}</p>
        <button class="btn btn--primary" type="button" data-explore-retry>${icon('replay', { size: 17 })}<span>${esc(t('retry'))}</span></button>
      </div>`;
      return;
    }
    if (loadedOnce && !items.length && !loading) {
      countEl.textContent = '';
      grid.innerHTML = `<div class="results-empty">
        <span class="results-empty__icon">${icon('popcorn', { size: 30 })}</span>
        <h3>${esc(t('nothingFound'))}</h3>
        <p>${esc(t('nothingFoundHint'))}</p>
        <button class="btn btn--primary" type="button" data-explore-clear-filters>${esc(t('clearFilters'))}</button>
      </div>`;
      return;
    }
    countEl.textContent = t('resultsCount', { shown: formatInteger(items.length, lang), total: formatInteger(total, lang) });
    grid.innerHTML = items.map((item) => cardHTML(item)).join('');
    if (error) {
      errorEl.hidden = false;
      errorEl.textContent = error.offline ? t('errorNetwork') : (error.message || t('errorGeneric'));
    }
    if (hasMore) {
      moreBtn.hidden = false;
      if (loadingMore) {
        moreBtn.disabled = true;
        moreBtn.textContent = t('loadingMore');
      }
    }
  }

  async function loadResults({ append = false } = {}) {
    if (append && (loading || loadingMore || !hasMore)) return;
    const seq = ++requestSeq;
    if (append) loadingMore = true;
    else { loading = true; loadingMore = false; error = null; items = []; total = 0; hasMore = false; loadedOnce = false; }
    renderResults();
    const desiredPage = append ? page + 1 : 1;
    const request = { ...filters, rows: 24, page: desiredPage };
    try {
      const res = await searchCatalog(request);
      if (seq !== requestSeq || !app.isActive(token)) return;
      const fetched = (res.items || []).map(normalizeCardItem).filter(Boolean);
      items = append ? [...items, ...fetched] : fetched;
      total = Number(res.total) || 0;
      hasMore = !!res.hasMore;
      page = desiredPage;
      error = null;
      loadedOnce = true;
      app.rememberItems(fetched);
    } catch (err) {
      if (seq !== requestSeq || !app.isActive(token)) return;
      error = err;
      if (!append) {
        items = [];
        total = 0;
        hasMore = false;
        loadedOnce = true;
      }
    } finally {
      if (seq === requestSeq) {
        loading = false;
        loadingMore = false;
        renderResults();
      }
    }
  }

  function syncControls() {
    searchInput.value = filters.q;
    clearQBtn.hidden = !filters.q;
    for (const [key, select] of Object.entries(selects)) select.value = filters[key];
  }

  function applyFilters({ resetScroll = false } = {}) {
    const query = filtersToQuery(filters);
    try { history.replaceState(history.state, '', query); } catch { /* ignora */ }
    renderCurated();
    renderResults();
    loadResults({ append: false });
    if (resetScroll) {
      const y = app.main.getBoundingClientRect().top + window.scrollY;
      if (y < 0) window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  function resetFilters() {
    filters = cleanFilters({});
    syncControls();
    applyFilters();
  }

  const debouncedSearch = debounce(() => {
    filters.q = searchInput.value.trim().slice(0, 100);
    clearQBtn.hidden = !filters.q;
    applyFilters();
  }, 380);

  searchInput.addEventListener('input', () => {
    clearQBtn.hidden = !searchInput.value;
    debouncedSearch();
  });
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      debouncedSearch.cancel();
      filters.q = searchInput.value.trim().slice(0, 100);
      applyFilters();
    } else if (event.key === 'Escape' && searchInput.value) {
      searchInput.value = '';
      filters.q = '';
      clearQBtn.hidden = true;
      debouncedSearch.cancel();
      applyFilters();
    }
  });
  clearQBtn.addEventListener('click', () => {
    searchInput.value = '';
    filters.q = '';
    clearQBtn.hidden = true;
    debouncedSearch.cancel();
    applyFilters();
    searchInput.focus();
  });
  for (const [key, select] of Object.entries(selects)) {
    select.addEventListener('change', () => {
      filters[key] = select.value;
      applyFilters();
    });
  }

  const onMainClick = (event) => {
    const target = event.target.closest('[data-explore-retry], [data-explore-more], [data-explore-clear-filters], [data-explore-random]');
    if (!target) return;
    if (target.matches('[data-explore-retry]')) {
      loadResults({ append: items.length > 0 });
    } else if (target.matches('[data-explore-more]')) {
      loadResults({ append: true });
    } else if (target.matches('[data-explore-clear-filters]')) {
      debouncedSearch.cancel();
      resetFilters();
    } else if (target.matches('[data-explore-random]')) {
      let pool = CURATED.filter((item) => {
        if (filters.mood && !item.moods?.includes(filters.mood)) return false;
        if (filters.genre && !item.genres?.includes(filters.genre)) return false;
        return true;
      });
      if (!pool.length) pool = CURATED;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      location.hash = `#/filme/${encodeURIComponent(pick.id)}`;
    }
  };
  app.main.addEventListener('click', onMainClick);

  app.cleanup(() => {
    requestSeq += 1;
    debouncedSearch.cancel();
    app.main.removeEventListener('click', onMainClick);
  });

  // Carga inicial
  renderCurated();
  renderResults();
  loadResults({ append: false });
}
