import { t, getLanguage, genreLabel } from '../i18n.js';
import { icon, esc, toast, confirmDialog } from '../ui.js';
import { formatDate, formatRelative, formatTime, formatTotalHours, formatInteger } from '../utils.js';
import {
  getList, getContinueList, getHistory, getStats,
  removeFromList, clearList, removeHistory, clearHistory,
} from '../store.js';
import { posterHTML } from '../poster.js';
import { cardHTML, resumeCardsHTML, emptyStateHTML, normalizeCardItem } from '../components.js';

const TABS = ['list', 'continue', 'history', 'stats'];
const TAB_ICONS = { list: 'bookmark', continue: 'play', history: 'clock', stats: 'spark' };

function listTabContent(app, lang) {
  const entries = getList();
  if (!entries.length) {
    return emptyStateHTML({
      iconName: 'popcorn',
      title: t('emptyListTitle'),
      text: t('emptyListText'),
      actionHref: '#/explorar',
      actionLabel: t('emptyListCta'),
    });
  }
  const cards = entries.map(({ stub }) => {
    const resolved = app.resolveItem(stub.id) || stub;
    const item = normalizeCardItem({ ...resolved, ...stub, art: resolved.art ?? stub.art, palette: resolved.palette ?? stub.palette, curated: resolved.curated ?? stub.curated });
    return `<div class="saved-card">
      ${cardHTML(item)}
      <button class="saved-card__remove" type="button" data-remove-list="${esc(item.id)}" aria-label="${esc(`${t('removeFromList')}: ${item.title}`)}">${icon('x', { size: 16 })}</button>
    </div>`;
  }).join('');
  return `<div class="mylist__toolbar">
      <p class="mylist__count">${esc(t('catalogStatCurated', { count: entries.length }))}</p>
      <button class="text-btn text-btn--danger" type="button" data-clear-list>${icon('trash', { size: 15 })}<span>${esc(t('clearList'))}</span></button>
    </div>
    <div class="grid grid--saved">${cards}</div>`;
}

function continueTabContent(lang) {
  const entries = getContinueList();
  if (!entries.length) {
    return emptyStateHTML({ iconName: 'clock', title: t('emptyContinueTitle'), text: t('emptyContinueText') });
  }
  return `<div class="resume-grid">${resumeCardsHTML(entries)}</div>`;
}

function historyTabContent(app, lang) {
  const entries = getHistory();
  if (!entries.length) {
    return emptyStateHTML({ iconName: 'clock', title: t('emptyHistoryTitle'), text: t('emptyHistoryText'), actionHref: '#/explorar', actionLabel: t('emptyListCta') });
  }
  const rows = entries.map((entry) => {
    const stub = normalizeCardItem(entry);
    if (!stub?.id) return '';
    const pct = entry.d > 0 ? Math.max(0, Math.min(100, Math.round((entry.t / entry.d) * 100))) : 0;
    const progressLabel = entry.completed
      ? t('watchedLabel')
      : (pct > 0 ? t('watchedPercent', { percent: pct }) : '');
    const playLabel = entry.completed
      ? t('replay')
      : (entry.t > 5 && entry.d > 0 && entry.t < entry.d - 8
        ? t('resumeWatching', { time: formatTime(entry.t, { forceHours: entry.t >= 3600 }) })
        : t('watchNow'));
    return `<article class="history-row">
      <a class="history-row__poster" href="#/filme/${encodeURIComponent(stub.id)}" aria-hidden="true" tabindex="-1">${posterHTML(stub, { variant: 'mini' })}</a>
      <div class="history-row__body">
        <a class="history-row__title" href="#/filme/${encodeURIComponent(stub.id)}">${esc(stub.title)}</a>
        <p class="history-row__meta">${esc([progressLabel, formatRelative(entry.at, lang, t)].filter(Boolean).join(' · '))}</p>
        ${!entry.completed && pct > 0 ? `<span class="history-row__progress"><span style="width:${pct}%"></span></span>` : ''}
      </div>
      <div class="history-row__actions">
        <button class="btn btn--small btn--primary" type="button" data-play="${esc(stub.id)}">${icon(entry.completed ? 'replay' : 'play', { size: 15 })}<span>${esc(playLabel)}</span></button>
        <button class="icon-btn history-row__remove" type="button" data-remove-history="${esc(stub.id)}" aria-label="${esc(t('removeFromHistory'))}">${icon('x', { size: 18 })}</button>
      </div>
    </article>`;
  }).join('');
  return `<div class="mylist__toolbar">
      <p class="mylist__count">${esc(`${formatInteger(entries.length, lang)} · ${t('tabHistory')}`)}</p>
      <button class="text-btn text-btn--danger" type="button" data-clear-history>${icon('trash', { size: 15 })}<span>${esc(t('clearHistory'))}</span></button>
    </div>
    <div class="history-list">${rows}</div>`;
}

function statsTabContent(lang) {
  const stats = getStats();
  const favorite = stats.favorite ? genreLabel(stats.favorite, lang) : t('statNone');
  const tiles = [
    { icon: 'check', value: formatInteger(stats.completed, lang), label: t('statCompleted'), accent: 'sun' },
    { icon: 'clock', value: formatTotalHours(stats.seconds, lang), label: t('statTime'), accent: 'mint' },
    { icon: 'film', value: formatInteger(stats.started, lang), label: t('statStarted'), accent: 'sky' },
    { icon: 'heart', value: favorite, label: t('statFavorite'), accent: 'rose', isText: true },
  ];
  return `<div class="stat-grid">
      ${tiles.map((tile) => `<div class="stat-tile stat-tile--${tile.accent}">
        <span class="stat-tile__icon">${icon(tile.icon, { size: 20 })}</span>
        <strong class="stat-tile__value ${tile.isText ? 'is-text' : ''}">${esc(tile.value)}</strong>
        <span class="stat-tile__label">${esc(tile.label)}</span>
      </div>`).join('')}
    </div>
    <div class="stats-note">
      ${icon('sparkles', { size: 18 })}
      <p>${esc(t('personalizationEmpty'))}</p>
      <a class="btn btn--primary" href="#/explorar">${esc(t('emptyListCta'))}</a>
    </div>`;
}

export function renderMyList(app, params, token) {
  const lang = getLanguage();
  let activeTab = TABS.includes(params?.tab) ? params.tab : 'list';

  function counts() {
    return { list: getList().length, continue: getContinueList().length, history: getHistory().length };
  }

  function tabLabel(tab) {
    if (tab === 'list') return t('tabList');
    if (tab === 'continue') return t('tabContinue');
    if (tab === 'history') return t('tabHistory');
    return t('tabStats');
  }

  function renderView(focusTab = '') {
    const cnt = counts();
    const tabsHTML = TABS.map((tab) => {
      const active = tab === activeTab;
      const badge = tab in cnt ? `<span class="mylist__tab-count">${esc(formatInteger(cnt[tab], lang))}</span>` : '';
      return `<button class="mylist__tab ${active ? 'is-active' : ''}" type="button" role="tab" id="mytab-${tab}" aria-selected="${active ? 'true' : 'false'}" aria-controls="mylist-panel" tabindex="${active ? '0' : '-1'}" data-tab="${tab}">
        ${icon(TAB_ICONS[tab], { size: 18 })}<span>${esc(tabLabel(tab))}</span>${badge}
      </button>`;
    }).join('');

    let content = '';
    if (activeTab === 'list') content = listTabContent(app, lang);
    else if (activeTab === 'continue') content = continueTabContent(lang);
    else if (activeTab === 'history') content = historyTabContent(app, lang);
    else content = statsTabContent(lang);

    app.main.innerHTML = `<div class="mylist">
      <header class="page-head mylist__head">
        <p class="page-eyebrow">${icon('bookmark', { size: 15 })}<span>${esc(t('navMyList'))}</span></p>
        <h1 class="page-title">${esc(t('myListTitle'))}</h1>
        <p class="page-sub">${esc(t('myListSub'))}</p>
      </header>

      <div class="mylist__tabs" role="tablist" aria-label="${esc(t('myListTitle'))}">${tabsHTML}</div>
      <section class="mylist__panel" id="mylist-panel" role="tabpanel" aria-labelledby="mytab-${activeTab}" tabindex="0">
        ${content}
      </section>
    </div>`;

    // Eventos locais (a view é recriada a cada mudança)
    app.main.querySelectorAll('.mylist__tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
      btn.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        const index = TABS.indexOf(activeTab);
        const next = TABS[(index + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        switchTab(next);
      });
    });

    app.main.querySelectorAll('[data-remove-list]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeFromList(btn.dataset.removeList);
        toast(t('removedFromList'), { duration: 2000 });
        renderView();
      });
    });

    app.main.querySelectorAll('[data-clear-list]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: t('clearList'),
          message: t('clearListConfirm'),
          confirmLabel: t('clearList'),
          cancelLabel: t('cancel'),
          danger: true,
          iconName: 'trash',
        });
        if (!ok) return;
        clearList();
        toast(t('listCleared'));
        renderView();
      });
    });

    app.main.querySelectorAll('[data-clear-history]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: t('clearHistory'),
          message: t('clearHistoryConfirm'),
          confirmLabel: t('clearHistory'),
          cancelLabel: t('cancel'),
          danger: true,
          iconName: 'trash',
        });
        if (!ok) return;
        clearHistory();
        toast(t('historyCleared'));
        renderView();
      });
    });

    app.main.querySelectorAll('[data-remove-history]').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeHistory(btn.dataset.removeHistory);
        renderView();
      });
    });

    if (focusTab) {
      const tabBtn = app.main.querySelector(`.mylist__tab[data-tab="${focusTab}"]`);
      if (tabBtn) tabBtn.focus({ preventScroll: true });
    }
  }

  function switchTab(tab) {
    if (!TABS.includes(tab) || tab === activeTab) return;
    activeTab = tab;
    try { history.replaceState(history.state, '', `#/minha-lista?tab=${tab}`); } catch { /* ignora */ }
    renderView(tab);
  }

  renderView();
}
