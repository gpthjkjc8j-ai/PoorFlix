// PoorFlix — aplicação principal: rotas, shell, busca, ajustes e delegação de eventos.

import { t, setLanguage, getLanguage, pickLocalized, genreLabel } from './i18n.js';
import { icon, esc, toast, openModal, closeModal, confirmDialog, logoMark } from './ui.js';
import {
  debounce, normalizeText, copyToClipboard, isIos, isStandalone,
} from './utils.js';
import * as store from './store.js';
import { searchCatalog, getCachedItem, curatedStub } from './api.js';
import { CURATED, CURATED_BY_ID } from './data.js';
import { posterHTML } from './poster.js';
import { PlayerController } from './player.js';
import { normalizeCardItem } from './components.js';
import { renderHome } from './views/home.js';
import { renderExplore } from './views/explore.js';
import { renderDetail } from './views/detail.js';
import { renderMyList } from './views/mylist.js';
import { renderCollection, renderNotFound } from './views/collection.js';

const BASE_TITLE = 'PoorFlix — Cinema livre, grátis e legal';

const state = {
  installPrompt: null,
  currentToken: 0,
  cleanups: [],
  itemIndex: new Map(),
  lastDepth: 0,
  currentRoute: { name: 'home', params: {} },
  settingsDialog: null,
  settingsSection: 'top',
  searchOpen: false,
  searchSeq: 0,
  searchOverlay: null,
  searchInput: null,
  searchBody: null,
  searchPrevFocus: null,
};

const player = new PlayerController(document.getElementById('player-root'));
let currentRoute = state.currentRoute;

/* ------------------------------------------------------------------ */
/* Índice local de itens (para lista, curtidas e player)               */
/* ------------------------------------------------------------------ */

function rememberItems(items) {
  if (!Array.isArray(items)) return;
  for (const raw of items) {
    const item = normalizeCardItem(raw);
    if (!item?.id) continue;
    const previous = state.itemIndex.get(item.id);
    state.itemIndex.set(item.id, previous ? { ...previous, ...item } : item);
    if (state.itemIndex.size > 600) {
      const oldest = state.itemIndex.keys().next().value;
      state.itemIndex.delete(oldest);
    }
  }
}

function storedStub(id) {
  for (const entry of store.getList()) if (entry.stub?.id === id) return entry.stub;
  for (const entry of store.getContinueList()) if (entry.stub?.id === id) return entry.stub;
  const historyEntry = store.getHistory().find((entry) => entry.id === id);
  if (historyEntry) return historyEntry;
  const like = store.getLikes().find((entry) => entry.stub?.id === id);
  if (like) return like.stub;
  return null;
}

function resolveItem(id) {
  if (!id) return null;
  return getCachedItem(id)
    || (CURATED_BY_ID[id] ? curatedStub(id) : null)
    || state.itemIndex.get(id)
    || storedStub(id)
    || null;
}

const app = {
  main: document.getElementById('main'),
  player,
  isActive(token) { return token === state.currentToken; },
  cleanup(fn) { if (typeof fn === 'function') state.cleanups.push(fn); },
  rememberItems,
  resolveItem,
  getCachedItem,
  isInList(id) { return store.isInList(id); },
  refresh() { renderRoute({ force: true, preserveScroll: true }); },
  getCurrentRoute() { return currentRoute; },
};

/* ------------------------------------------------------------------ */
/* Shell (topbar, tabbar, rodapé)                                      */
/* ------------------------------------------------------------------ */

function buildShell() {
  const lang = getLanguage();
  const topbar = document.getElementById('topbar');
  const tabbar = document.getElementById('tabbar');
  const footer = document.getElementById('site-footer');

  topbar.innerHTML = `<div class="topbar__inner">
    <a class="brand" href="#/" aria-label="PoorFlix — ${esc(t('navHome'))}">
      ${logoMark(40)}
      <span class="brand__word">Poor<span>Flix</span></span>
    </a>
    <nav class="topnav" aria-label="${esc(lang === 'pt' ? 'Navegação principal' : 'Main navigation')}">
      <a class="topnav__link" href="#/" data-nav="home">${esc(t('navHome'))}</a>
      <a class="topnav__link" href="#/explorar" data-nav="explore">${esc(t('navExplore'))}</a>
      <a class="topnav__link" href="#/minha-lista" data-nav="mylist">${esc(t('navMyList'))}</a>
    </nav>
    <div class="topbar__actions">
      <button class="search-pill" type="button" data-open-search aria-label="${esc(t('searchTitle'))}">
        ${icon('search', { size: 18 })}
        <span class="search-pill__text">${esc(t('searchPlaceholder'))}</span>
        <kbd class="search-pill__kbd" aria-hidden="true">/</kbd>
      </button>
      <button class="top-icon-btn topbar__search-mobile" type="button" data-open-search aria-label="${esc(t('searchTitle'))}">${icon('search', { size: 21 })}</button>
      <button class="top-lang-btn" type="button" id="top-lang" aria-label="${esc(lang === 'pt' ? 'Switch to English' : 'Mudar para português')}" title="${esc(lang === 'pt' ? 'English' : 'Português')}">
        ${icon('globe', { size: 18 })}<span>${lang === 'pt' ? 'EN' : 'PT'}</span>
      </button>
      <button class="top-icon-btn" type="button" id="top-settings" aria-label="${esc(t('navSettings'))}">${icon('sliders', { size: 21 })}</button>
    </div>
  </div>`;

  tabbar.innerHTML = `
    <a class="tabbar__item" href="#/" data-nav="home">${icon('home', { size: 21 })}<span>${esc(t('navHome'))}</span></a>
    <a class="tabbar__item" href="#/explorar" data-nav="explore">${icon('compass', { size: 21 })}<span>${esc(t('navExplore'))}</span></a>
    <a class="tabbar__item" href="#/minha-lista" data-nav="mylist">${icon('bookmark', { size: 21 })}<span>${esc(t('navMyList'))}</span></a>
    <button class="tabbar__item" type="button" id="tab-settings">${icon('sliders', { size: 21 })}<span>${esc(t('navSettings'))}</span></button>`;

  footer.innerHTML = `<div class="footer__inner">
    <div class="footer__lead">
      <a class="brand brand--footer" href="#/" aria-label="PoorFlix">
        ${logoMark(30)}
        <span class="brand__word">Poor<span>Flix</span></span>
      </a>
      <p>${esc(t('tagline'))} ${esc(t('catalogStatCurated', { count: CURATED.length }))}</p>
    </div>
    <div class="footer__links">
      <button type="button" class="footer__link" data-open-about>${icon('info', { size: 16 })}<span>${esc(t('aboutApp'))}</span></button>
      <button type="button" class="footer__link" data-open-settings="install">${icon('download', { size: 16 })}<span>${esc(t('installApp'))}</span></button>
      <a class="footer__link" href="https://archive.org" target="_blank" rel="noopener noreferrer">${icon('external', { size: 16 })}<span>Internet Archive</span></a>
    </div>
    <p class="footer__fine">${esc(t('sourceNotePublic'))}</p>
  </div>`;

  applyStaticTexts();
}

function applyStaticTexts() {
  const skip = document.querySelector('.skip-link');
  if (skip) skip.textContent = t('skipToContent');
  const banner = document.getElementById('offline-banner');
  if (banner) banner.innerHTML = `${icon('wifiOff', { size: 18 })}<span><strong>${esc(t('offline'))}</strong> ${esc(t('offlineHint'))}</span>`;
}

function updateActiveNav(route) {
  const keys = { home: 'home', explore: 'explore', mylist: 'mylist' };
  const key = keys[route?.name] || '';
  for (const el of document.querySelectorAll('[data-nav]')) {
    const active = el.dataset.nav === key;
    el.classList.toggle('is-active', active);
    if (active) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }
}

/* ------------------------------------------------------------------ */
/* Tema, idioma e status da conexão                                    */
/* ------------------------------------------------------------------ */

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', next === 'light' ? '#F3ECE0' : '#0C1A21');
}

function changeTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  store.updateSettings({ theme: next });
  applyTheme(next);
  if (state.settingsDialog) fillSettings(state.settingsDialog, state.settingsSection);
  toast(t('settingsSaved'), { duration: 1500 });
}

function changeLanguage(lang) {
  if (lang !== 'pt' && lang !== 'en') return;
  if (lang === getLanguage()) return;
  store.updateSettings({ lang });
  setLanguage(lang);
  closeSearch();
  buildShell();
  player.refreshLanguage();
  renderRoute({ preserveScroll: true });
  if (state.settingsDialog) fillSettings(state.settingsDialog, state.settingsSection);
  toast(t('languageChanged'), { duration: 1700 });
}

function updateOnlineStatus(showToast = false) {
  const banner = document.getElementById('offline-banner');
  const online = navigator.onLine !== false;
  if (banner) banner.hidden = online;
  document.body.classList.toggle('is-offline', !online);
  if (showToast) toast(online ? t('onlineAgain') : t('offline'), { duration: 2600 });
}

/* ------------------------------------------------------------------ */
/* Busca (overlay)                                                     */
/* ------------------------------------------------------------------ */

const debouncedSuggest = debounce((query) => runSearchSuggestions(query), 220);

function searchCurated(query) {
  const terms = normalizeText(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return CURATED.map((item) => {
    const haystack = normalizeText([
      item.title, item.director, item.cast,
      pickLocalized(item.synopsis, 'pt'), pickLocalized(item.synopsis, 'en'),
      (item.genres || []).map((genre) => `${genreLabel(genre, 'pt')} ${genreLabel(genre, 'en')}`).join(' '),
    ].join(' '));
    if (!terms.every((term) => haystack.includes(term))) return null;
    const titleNorm = normalizeText(item.title);
    const phrase = terms.join(' ');
    const score = (titleNorm.startsWith(terms[0]) ? 12 : 0) + (titleNorm.includes(phrase) ? 6 : 0) + (item.featured ? 1 : 0);
    return { item, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score).map((entry) => entry.item);
}

function createSearchOverlay() {
  const root = document.getElementById('overlay-root');
  const overlay = document.createElement('div');
  overlay.className = 'search-overlay';
  overlay.id = 'search-overlay';
  overlay.hidden = true;
  root.appendChild(overlay);
  state.searchOverlay = overlay;

  overlay.addEventListener('mousedown', (event) => {
    if (event.target === overlay) closeSearch();
  });

  overlay.addEventListener('click', (event) => {
    const closeBtn = event.target.closest('[data-search-close]');
    if (closeBtn) { closeSearch(); return; }
    const chip = event.target.closest('[data-search-chip]');
    if (chip) {
      const query = chip.dataset.searchChip || '';
      debouncedSuggest.cancel();
      if (state.searchInput) {
        state.searchInput.value = query;
        state.searchInput.focus();
        runSearchSuggestions(query);
      }
      return;
    }
    const result = event.target.closest('[data-search-result], [data-search-all]');
    if (result) {
      const query = (state.searchInput?.value || '').trim();
      if (query.length >= 2) store.addSearch(query);
      const href = result.getAttribute('href');
      if (href && href.startsWith('#')) {
        event.preventDefault();
        closeSearch();
        location.hash = href;
      } else {
        closeSearch();
      }
    }
  });
}

function renderSearchShell() {
  const overlay = state.searchOverlay;
  if (!overlay) return;
  overlay.innerHTML = `<div class="search-panel" role="dialog" aria-modal="true" aria-labelledby="search-heading">
    <div class="search-panel__bar">
      <span class="search-panel__icon">${icon('search', { size: 22 })}</span>
      <input id="search-input" class="search-panel__input" type="search" inputmode="search" enterkeyhint="search"
        placeholder="${esc(t('searchPlaceholder'))}" aria-label="${esc(t('searchTitle'))}" autocomplete="off" autocapitalize="off" spellcheck="false">
      <button class="icon-btn search-panel__close" type="button" data-search-close aria-label="${esc(t('searchClose'))}">${icon('x', { size: 20 })}</button>
    </div>
    <h2 id="search-heading" class="sr-only">${esc(t('searchTitle'))}</h2>
    <div class="search-panel__body" data-search-body></div>
  </div>`;
  state.searchBody = overlay.querySelector('[data-search-body]');
  state.searchInput = overlay.querySelector('#search-input');
  state.searchInput.addEventListener('input', () => {
    const value = state.searchInput.value;
    if (!value.trim()) {
      state.searchSeq += 1;
      debouncedSuggest.cancel();
      renderSearchHome();
    } else {
      debouncedSuggest(value);
    }
  });
  state.searchInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    debouncedSuggest.cancel();
    const query = state.searchInput.value.trim();
    if (query.length < 2) return;
    store.addSearch(query);
    closeSearch();
    location.hash = `#/explorar?q=${encodeURIComponent(query)}`;
  });
}

function renderSearchHome() {
  if (!state.searchBody) return;
  const lang = getLanguage();
  const recents = store.getSearches();
  const trending = lang === 'pt'
    ? [['Noir', 'noir'], ['Chaplin', 'Chaplin'], ['Terror', 'terror'], ['Faroeste', 'faroeste'], ['Comédia', 'comédia'], ['Ficção científica', 'ficção científica']]
    : [['Noir', 'noir'], ['Chaplin', 'Chaplin'], ['Horror', 'horror'], ['Western', 'western'], ['Comedy', 'comedy'], ['Sci-fi', 'sci-fi']];
  const recentsHTML = recents.length ? `<section class="search-suggest">
      <h3 class="search-suggest__title">${esc(t('searchRecent'))}</h3>
      <div class="search-chips">${recents.map((q) => `<button class="search-chip" type="button" data-search-chip="${esc(q)}">${icon('clock', { size: 14 })}<span>${esc(q)}</span></button>`).join('')}</div>
    </section>` : '';
  const trendingHTML = `<section class="search-suggest">
      <h3 class="search-suggest__title">${esc(t('searchTrending'))}</h3>
      <div class="search-chips">${trending.map(([label, query]) => `<button class="search-chip search-chip--suggest" type="button" data-search-chip="${esc(query)}">${icon('spark', { size: 14 })}<span>${esc(label)}</span></button>`).join('')}</div>
    </section>`;
  state.searchBody.innerHTML = `<p class="search-panel__hint">${esc(t('searchHint'))}</p>${recentsHTML}${trendingHTML}`;
}

async function runSearchSuggestions(rawQuery) {
  const query = String(rawQuery || '').trim();
  if (!query) { state.searchSeq += 1; renderSearchHome(); return; }
  if (query.length < 2) {
    state.searchSeq += 1;
    if (state.searchBody) state.searchBody.innerHTML = `<p class="search-panel__hint">${esc(t('searchHint'))}</p>`;
    return;
  }
  const seq = ++state.searchSeq;
  if (!state.searchBody) return;
  state.searchBody.innerHTML = `<div class="search-loading"><span class="p-spinner" aria-hidden="true"></span><span>${esc(t('searchLoading'))}</span></div>`;
  let archive = [];
  let archiveError = null;
  try {
    const result = await searchCatalog({ q: query, rows: 8, page: 1 });
    archive = (result.items || []).map(normalizeCardItem).filter(Boolean);
  } catch (error) {
    archiveError = error;
  }
  if (seq !== state.searchSeq || !state.searchOverlay || state.searchOverlay.hidden) return;
  const curated = searchCurated(query).slice(0, 3);
  const curatedIds = new Set(curated.map((item) => item.id));
  const archiveFiltered = archive.filter((item) => !curatedIds.has(item.id)).slice(0, Math.max(0, 8 - curated.length));
  rememberItems([...curated, ...archiveFiltered]);
  renderSearchResults(query, curated, archiveFiltered, archiveError);
}

function renderSearchResults(query, curated, archive, error) {
  if (!state.searchBody) return;
  const rows = [
    ...curated.map((item) => ({ item, badge: t('searchCurated') })),
    ...archive.map((item) => ({ item, badge: t('sourceArchive') })),
  ];
  if (!rows.length) {
    state.searchBody.innerHTML = `<div class="search-empty">
      <span class="search-empty__icon">${icon(error ? 'wifiOff' : 'search', { size: 28 })}</span>
      <h3>${esc(error ? t('errorCatalog') : t('searchNoResults'))}</h3>
      <p>${esc(error ? (error.offline ? t('errorNetwork') : (error.message || t('errorGeneric'))) : t('searchNoResultsHint'))}</p>
    </div>`;
    return;
  }
  const rowsHTML = rows.map(({ item, badge }) => {
    const meta = [item.year, item.genres?.[0] ? genreLabel(item.genres[0]) : ''].filter(Boolean).join(' · ');
    return `<a class="search-row" href="#/filme/${encodeURIComponent(item.id)}" data-search-result>
      <span class="search-row__poster">${posterHTML(item, { variant: 'mini' })}</span>
      <span class="search-row__info">
        <strong>${esc(item.title)}</strong>
        <span>${esc(meta || badge)}</span>
      </span>
      <span class="search-row__badge">${esc(badge)}</span>
      ${icon('chevronRight', { size: 18 })}
    </a>`;
  }).join('');
  state.searchBody.innerHTML = `<div class="search-results">
    <div class="search-results__list">${rowsHTML}</div>
    <a class="search-all" href="#/explorar?q=${encodeURIComponent(query)}" data-search-all>
      ${icon('search', { size: 17 })}<span>${esc(t('searchSeeAll', { query }))}</span>${icon('arrowRight', { size: 16 })}
    </a>
  </div>`;
}

function openSearch() {
  if (player.mode === 'full') return;
  if (state.searchOpen) {
    state.searchInput?.focus();
    return;
  }
  state.searchPrevFocus = document.activeElement;
  state.searchOpen = true;
  document.body.classList.add('has-search');
  if (!state.searchOverlay) createSearchOverlay();
  renderSearchShell();
  state.searchOverlay.hidden = false;
  renderSearchHome();
  requestAnimationFrame(() => {
    state.searchOverlay?.classList.add('is-open');
    state.searchInput?.focus();
  });
}

function closeSearch() {
  if (!state.searchOpen) return;
  state.searchOpen = false;
  state.searchSeq += 1;
  debouncedSuggest.cancel();
  document.body.classList.remove('has-search');
  if (state.searchOverlay) {
    state.searchOverlay.classList.remove('is-open');
    state.searchOverlay.hidden = true;
  }
  const target = state.searchPrevFocus;
  state.searchPrevFocus = null;
  if (target && typeof target.focus === 'function' && document.contains(target)) {
    try { target.focus({ preventScroll: true }); } catch { /* ignora */ }
  }
}

/* ------------------------------------------------------------------ */
/* Ajustes / Sobre                                                    */
/* ------------------------------------------------------------------ */

function installPlatformHint() {
  if (isStandalone()) return t('installDone');
  if (isIos()) return t('installIos');
  if (/android/i.test(navigator.userAgent)) return t('installAndroid');
  return t('installUnavailable');
}

async function promptInstall() {
  const evt = state.installPrompt;
  if (!evt) {
    toast(installPlatformHint(), { duration: 5200 });
    return;
  }
  state.installPrompt = null;
  try {
    evt.prompt();
    const choice = await evt.userChoice;
    if (choice?.outcome === 'accepted') toast(t('installDone'));
  } catch { /* ignora */ }
  if (state.settingsDialog) fillSettings(state.settingsDialog, state.settingsSection);
}

function switchRowHTML({ key, title, description, checked }) {
  return `<div class="setting-row">
    <div class="setting-row__copy">
      <strong>${esc(title)}</strong>
      <p>${esc(description)}</p>
    </div>
    <button class="switch ${checked ? 'is-on' : ''}" type="button" role="switch" aria-checked="${checked ? 'true' : 'false'}" aria-label="${esc(title)}" data-setting-toggle="${esc(key)}">
      <span class="switch__track"><span class="switch__thumb"></span></span>
    </button>
  </div>`;
}

function fillSettings(dialog, section = 'top') {
  if (!dialog) return;
  state.settingsSection = section;
  const settings = store.getSettings();
  const lang = getLanguage();
  const standalone = isStandalone();
  const installHint = installPlatformHint();

  dialog.content.innerHTML = `<div class="settings">
    <p class="settings__lead">${esc(t('settingsSub'))}</p>

    <section class="settings__section" id="settings-language">
      <h3 class="settings__title">${icon('globe', { size: 17 })}<span>${esc(t('languageLabel'))}</span></h3>
      <div class="segmented" role="group" aria-label="${esc(t('languageLabel'))}">
        <button class="segmented__btn ${lang === 'pt' ? 'is-active' : ''}" type="button" data-setting-lang="pt" aria-pressed="${lang === 'pt'}">Português</button>
        <button class="segmented__btn ${lang === 'en' ? 'is-active' : ''}" type="button" data-setting-lang="en" aria-pressed="${lang === 'en'}">English</button>
      </div>
    </section>

    <section class="settings__section" id="settings-theme">
      <h3 class="settings__title">${icon(settings.theme === 'light' ? 'sun' : 'moon', { size: 17 })}<span>${esc(t('appearance'))}</span></h3>
      <div class="theme-grid" role="group" aria-label="${esc(t('appearance'))}">
        <button class="theme-option theme-option--dark ${settings.theme !== 'light' ? 'is-active' : ''}" type="button" data-setting-theme="dark" aria-pressed="${settings.theme !== 'light'}">
          <span class="theme-option__icon">${icon('moon', { size: 22 })}</span>
          <span class="theme-option__name">${esc(t('themeDark'))}</span>
          <span class="theme-option__hint">${esc(t('themeDarkHint'))}</span>
        </button>
        <button class="theme-option theme-option--light ${settings.theme === 'light' ? 'is-active' : ''}" type="button" data-setting-theme="light" aria-pressed="${settings.theme === 'light'}">
          <span class="theme-option__icon">${icon('sun', { size: 22 })}</span>
          <span class="theme-option__name">${esc(t('themeLight'))}</span>
          <span class="theme-option__hint">${esc(t('themeLightHint'))}</span>
        </button>
      </div>
    </section>

    <section class="settings__section" id="settings-playback">
      <h3 class="settings__title">${icon('play', { size: 17 })}<span>${esc(t('playback'))}</span></h3>
      ${switchRowHTML({ key: 'autoAI', title: t('autoAI'), description: t('autoAIDesc'), checked: settings.autoAI !== false })}
      ${switchRowHTML({ key: 'reduceData', title: t('reduceData'), description: t('reduceDataDesc'), checked: !!settings.reduceData })}
    </section>

    <section class="settings__section" id="settings-install">
      <h3 class="settings__title">${icon('download', { size: 17 })}<span>${esc(t('installApp'))}</span></h3>
      <p class="settings__text">${esc(t('installDesc'))}</p>
      ${standalone
        ? `<p class="settings__done">${icon('check', { size: 18 })}<span>${esc(t('installDone'))}</span></p>`
        : state.installPrompt
          ? `<button class="btn btn--primary" type="button" data-setting-install>${icon('download', { size: 18 })}<span>${esc(t('installAction'))}</span></button>`
          : `<p class="settings__hint">${icon('info', { size: 16 })}<span>${esc(installHint)}</span></p>`}
    </section>

    <section class="settings__section" id="settings-data">
      <h3 class="settings__title">${icon('shield', { size: 17 })}<span>${esc(t('dataSection'))}</span></h3>
      <p class="settings__text">${esc(t('dataNote'))}</p>
      <div class="settings__buttons">
        <button class="btn btn--ghost-light btn--small" type="button" data-setting-clear="history">${icon('clock', { size: 16 })}<span>${esc(t('clearHistory'))}</span></button>
        <button class="btn btn--ghost-light btn--small" type="button" data-setting-clear="list">${icon('bookmark', { size: 16 })}<span>${esc(t('clearList'))}</span></button>
        <button class="btn btn--danger btn--small" type="button" data-setting-reset>${icon('trash', { size: 16 })}<span>${esc(t('resetAll'))}</span></button>
      </div>
    </section>

    <section class="settings__section settings__section--about" id="settings-about" data-settings-about>
      <h3 class="settings__title">${icon('reel', { size: 17 })}<span>${esc(t('aboutApp'))}</span></h3>
      <p class="settings__text">${esc(t('aboutDesc'))}</p>
      <p class="settings__text">${esc(t('aboutVision'))}</p>
      <div class="about-callout">
        <h4>${esc(t('aboutLegalTitle'))}</h4>
        <p>${esc(t('aboutLegalText'))}</p>
      </div>
      <h4 class="settings__subtitle">${esc(t('creditsTitle'))}</h4>
      <p class="settings__text">${esc(t('creditsBody'))}</p>
      <p class="settings__version">PoorFlix · ${esc(t('versionLabel'))} 1.0</p>
    </section>

    <div class="settings__foot">
      <button class="btn btn--primary" type="button" data-setting-done>${esc(t('done'))}</button>
    </div>
  </div>`;

  const q = (selector) => dialog.content.querySelector(selector);
  dialog.content.querySelectorAll('[data-setting-lang]').forEach((btn) => {
    btn.addEventListener('click', () => changeLanguage(btn.dataset.settingLang));
  });
  dialog.content.querySelectorAll('[data-setting-theme]').forEach((btn) => {
    btn.addEventListener('click', () => changeTheme(btn.dataset.settingTheme));
  });
  dialog.content.querySelectorAll('[data-setting-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.settingToggle;
      const current = store.getSettings();
      store.updateSettings({ [key]: !current[key] });
      fillSettings(dialog, state.settingsSection);
      toast(t('settingsSaved'), { duration: 1500 });
    });
  });
  const installBtn = q('[data-setting-install]');
  if (installBtn) installBtn.addEventListener('click', promptInstall);
  const doneBtn = q('[data-setting-done]');
  if (doneBtn) doneBtn.addEventListener('click', () => dialog.close());

  const historyBtn = q('[data-setting-clear="history"]');
  if (historyBtn) historyBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: t('clearHistory'), message: t('clearHistoryConfirm'), confirmLabel: t('clearHistory'),
      cancelLabel: t('cancel'), danger: true, iconName: 'trash',
    });
    if (!ok) return;
    store.clearHistory();
    toast(t('historyCleared'));
    if (currentRoute.name === 'mylist') renderRoute({ preserveScroll: true });
  });

  const listBtn = q('[data-setting-clear="list"]');
  if (listBtn) listBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: t('clearList'), message: t('clearListConfirm'), confirmLabel: t('clearList'),
      cancelLabel: t('cancel'), danger: true, iconName: 'bookmark',
    });
    if (!ok) return;
    store.clearList();
    toast(t('listCleared'));
    if (currentRoute.name === 'mylist') renderRoute({ preserveScroll: true });
  });

  const resetBtn = q('[data-setting-reset]');
  if (resetBtn) resetBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: t('resetAll'), message: t('resetAllConfirm'), confirmLabel: t('resetAll'),
      cancelLabel: t('cancel'), danger: true, iconName: 'alert',
    });
    if (!ok) return;
    player.close();
    store.resetAllData();
    const fresh = store.getSettings();
    setLanguage(fresh.lang);
    applyTheme(fresh.theme);
    buildShell();
    toast(t('resetDone'));
    fillSettings(dialog, state.settingsSection);
    renderRoute({ preserveScroll: true });
  });

  requestAnimationFrame(() => {
    const about = dialog.content.querySelector('[data-settings-about]');
    const install = dialog.content.querySelector('#settings-install');
    if (section === 'about' && about) {
      about.scrollIntoView({ block: 'start', behavior: 'auto' });
    } else if (section === 'install' && install) {
      install.scrollIntoView({ block: 'start', behavior: 'auto' });
    } else {
      dialog.content.scrollTop = 0;
    }
  });
}

function openSettings(section = 'top') {
  if (player.mode === 'full') return;
  state.settingsSection = section;
  const dialog = openModal({
    title: t('settingsTitle'),
    html: '',
    className: 'modal--settings',
    closeLabel: t('close'),
    onClose: () => { state.settingsDialog = null; },
  });
  if (!dialog) return;
  state.settingsDialog = dialog;
  fillSettings(dialog, section);
}

/* ------------------------------------------------------------------ */
/* Ações de conteúdo                                                   */
/* ------------------------------------------------------------------ */

function updateListButtons(id) {
  const saved = store.isInList(id);
  for (const btn of document.querySelectorAll('[data-list-toggle]')) {
    if (btn.dataset.listToggle !== id) continue;
    btn.classList.toggle('is-active', saved);
    btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    btn.innerHTML = `${icon(saved ? 'check' : 'plus', { size: 18 })}<span data-list-label>${esc(saved ? t('inList') : t('addToList'))}</span>`;
  }
}

function updateLikeButtons(id) {
  const liked = store.getLike(id) === 1;
  for (const btn of document.querySelectorAll('[data-like]')) {
    if (btn.dataset.like !== id) continue;
    btn.classList.toggle('is-active', liked);
    btn.setAttribute('aria-pressed', liked ? 'true' : 'false');
    btn.setAttribute('aria-label', liked ? t('likedFilm') : t('likeFilm'));
    btn.setAttribute('title', liked ? t('likedFilm') : t('likeFilm'));
    const label = btn.querySelector('span');
    if (label) label.textContent = liked ? t('likedFilm') : t('likeFilm');
  }
}

async function shareItem(item) {
  if (!item?.id) return;
  const url = `${location.origin}${location.pathname}#/filme/${encodeURIComponent(item.id)}`;
  const title = item.title || 'PoorFlix';
  const text = t('shareText', { title });
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  const ok = await copyToClipboard(url);
  toast(ok ? t('linkCopied') : t('errorGeneric'));
}

function goBack() {
  const depth = Number(history.state?.poorflixDepth) || 1;
  if (depth > 1) {
    history.back();
  } else {
    location.hash = '#/';
  }
}

// Gancho usado pelo app Android (botão físico de voltar) para fechar camadas
// abertas antes de sair do app. Retorna true quando tratou o evento.
window.PoorFlixBack = () => {
  if (state.searchOpen) { closeSearch(); return true; }
  if (document.body.classList.contains('has-modal')) { closeModal(); return true; }
  if (player.mode === 'full') {
    if (player.popoverType) {
      player._closePopover();
      return true;
    }
    player.close();
    return true;
  }
  const depth = Number(history.state?.poorflixDepth) || 1;
  if (depth > 1) {
    history.back();
    return true;
  }
  return false;
};

function onDocumentClick(event) {
  if (event.defaultPrevented) return;

  // Controles do shell
  const shellBtn = event.target.closest('[data-open-search], #top-lang, #top-settings, #tab-settings, [data-open-about], [data-open-settings]');
  if (shellBtn) {
    event.preventDefault();
    if (shellBtn.matches('[data-open-search]')) { openSearch(); return; }
    if (shellBtn.id === 'top-lang') { changeLanguage(getLanguage() === 'pt' ? 'en' : 'pt'); return; }
    if (shellBtn.id === 'top-settings' || shellBtn.id === 'tab-settings') { openSettings('top'); return; }
    const section = shellBtn.dataset.openSettings || (shellBtn.hasAttribute('data-open-about') ? 'about' : 'top');
    openSettings(section);
    return;
  }

  // Ações de conteúdo
  const actionEl = event.target.closest('[data-play], [data-list-toggle], [data-like], [data-share], [data-back], [data-rail-dir], [data-retry-detail]');
  if (!actionEl) return;

  if (actionEl.matches('[data-play]')) {
    event.preventDefault();
    const id = actionEl.dataset.play;
    if (!id) return;
    closeSearch();
    const item = resolveItem(id) || { id };
    player.open(item);
    return;
  }

  if (actionEl.matches('[data-list-toggle]')) {
    event.preventDefault();
    const id = actionEl.dataset.listToggle;
    if (!id) return;
    const item = resolveItem(id);
    if (!item) return;
    const { added } = store.toggleList(item);
    updateListButtons(id);
    toast(added ? t('addedToList') : t('removedFromList'), { duration: 2000 });
    return;
  }

  if (actionEl.matches('[data-like]')) {
    event.preventDefault();
    const id = actionEl.dataset.like;
    if (!id) return;
    const item = resolveItem(id);
    if (!item) return;
    store.setLike(item, 1);
    updateLikeButtons(id);
    return;
  }

  if (actionEl.matches('[data-share]')) {
    event.preventDefault();
    const id = actionEl.dataset.share;
    const item = resolveItem(id) || { id, title: id };
    shareItem(item);
    return;
  }

  if (actionEl.matches('[data-back]')) {
    event.preventDefault();
    goBack();
    return;
  }

  if (actionEl.matches('[data-rail-dir]')) {
    event.preventDefault();
    const rail = actionEl.closest('.rail');
    const track = rail?.querySelector('[data-rail-track]');
    if (!track) return;
    const direction = Number(actionEl.dataset.railDir) || 1;
    track.scrollBy({ left: direction * Math.max(track.clientWidth * 0.8, 240), behavior: 'smooth' });
    return;
  }

  if (actionEl.matches('[data-retry-detail]')) {
    event.preventDefault();
    renderRoute({ force: true, preserveScroll: true });
  }
}

/* ------------------------------------------------------------------ */
/* Rotas                                                               */
/* ------------------------------------------------------------------ */

function parseHash() {
  const raw = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash;
  const [pathPart, queryPart = ''] = raw.split('?');
  const segments = pathPart.split('/').filter(Boolean).map((segment) => {
    try { return decodeURIComponent(segment); } catch { return segment; }
  });
  const params = {};
  const search = new URLSearchParams(queryPart);
  for (const [key, value] of search.entries()) params[key] = value;
  const aliases = {
    busca: 'q', genero: 'genre', clima: 'mood', idioma: 'lang', decada: 'decade',
    qualidade: 'quality', ordem: 'sort', ordenar: 'sort', pagina: 'page',
  };
  for (const [alias, canonical] of Object.entries(aliases)) {
    if (params[alias] != null && params[canonical] == null) params[canonical] = params[alias];
  }
  if (!segments.length) return { name: 'home', params };
  if (segments[0] === 'explorar') return { name: 'explore', params };
  if (segments[0] === 'filme' && segments[1]) return { name: 'detail', id: segments[1], params };
  if (segments[0] === 'minha-lista') return { name: 'mylist', params };
  if (segments[0] === 'colecao' && segments[1]) return { name: 'collection', slug: segments[1], params };
  return { name: 'notfound', params };
}

function stampHistory() {
  const currentState = history.state;
  let depth;
  if (currentState && typeof currentState.poorflixDepth === 'number') depth = currentState.poorflixDepth;
  else depth = (state.lastDepth || 0) + 1;
  state.lastDepth = depth;
  try {
    history.replaceState({ ...(currentState || {}), poorflixDepth: depth }, '', location.href);
  } catch { /* ignora */ }
}

function renderRoute({ preserveScroll = false } = {}) {
  const route = parseHash();
  currentRoute = route;
  state.currentRoute = route;
  state.currentToken += 1;
  const token = state.currentToken;
  for (const cleanup of state.cleanups.splice(0)) {
    try { cleanup(); } catch { /* ignora */ }
  }
  stampHistory();
  document.title = BASE_TITLE;
  updateActiveNav(route);
  if (!preserveScroll) {
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch { /* ignora */ }
  }
  const params = route.params || {};
  if (route.name === 'home') renderHome(app, params, token);
  else if (route.name === 'explore') renderExplore(app, params, token);
  else if (route.name === 'detail') renderDetail(app, route.id, token);
  else if (route.name === 'mylist') renderMyList(app, params, token);
  else if (route.name === 'collection') renderCollection(app, route.slug, token);
  else renderNotFound(app);
}

/* ------------------------------------------------------------------ */
/* Eventos globais e inicialização                                     */
/* ------------------------------------------------------------------ */

function onGlobalKeydown(event) {
  if (state.searchOpen) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSearch();
      return;
    }
  }
  const mod = event.metaKey || event.ctrlKey;
  const isCmdK = mod && !event.altKey && event.key.toLowerCase() === 'k';
  const isSlash = event.key === '/' && !mod && !event.altKey;
  if (!isCmdK && !isSlash) return;
  const target = event.target;
  const tag = target?.tagName?.toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;
  if (typing && !isCmdK) return;
  if (document.body.classList.contains('has-modal')) return;
  if (player.mode === 'full') return;
  event.preventDefault();
  if (state.searchOpen) state.searchInput?.focus();
  else openSearch();
}

function bindGlobalEvents() {
  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onGlobalKeydown, true);

  window.addEventListener('hashchange', () => {
    closeSearch();
    if (player.mode === 'full') player.close();
    renderRoute();
  });

  window.addEventListener('online', () => updateOnlineStatus(true));
  window.addEventListener('offline', () => updateOnlineStatus(true));

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    state.installPrompt = event;
    if (state.settingsDialog) fillSettings(state.settingsDialog, state.settingsSection);
  });
  window.addEventListener('appinstalled', () => {
    state.installPrompt = null;
    toast(t('installDone'));
    if (state.settingsDialog) fillSettings(state.settingsDialog, state.settingsSection);
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const register = () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* offline fica opcional */ });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

function init() {
  const settings = store.getSettings();
  setLanguage(settings.lang);
  applyTheme(settings.theme);
  createSearchOverlay();
  buildShell();
  player.refreshLanguage();
  bindGlobalEvents();
  registerServiceWorker();
  updateOnlineStatus(false);
  renderRoute();
}

init();
