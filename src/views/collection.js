import { t, getLanguage } from '../i18n.js';
import { icon, esc } from '../ui.js';
import { getSection, getSectionItems, sectionTitle, sectionSubtitle } from '../collections.js';
import { cardHTML } from '../components.js';

export function renderCollection(app, slug) {
  const section = getSection(slug);
  if (!section) {
    renderNotFound(app);
    return;
  }
  const lang = getLanguage();
  const items = getSectionItems(slug);
  document.title = `${sectionTitle(section, lang)} — PoorFlix`;
  app.main.innerHTML = `<div class="collection">
    <div class="collection__top">
      <button class="back-link" type="button" data-back>${icon('arrowLeft', { size: 17 })}<span>${esc(t('back'))}</span></button>
    </div>
    <header class="page-head collection__head">
      <p class="page-eyebrow">${icon('reel', { size: 15 })}<span>${esc(t('curatedBadge'))}</span></p>
      <h1 class="page-title page-title--display">${esc(sectionTitle(section, lang))}</h1>
      <p class="page-sub">${esc(sectionSubtitle(section, lang))}</p>
      <p class="collection__count">${esc(t('catalogStatCurated', { count: items.length }))}</p>
    </header>
    <div class="grid grid--collection">${items.map((item) => cardHTML(item)).join('')}</div>
    <div class="collection__foot">
      <a class="btn btn--ghost-light" href="#/explorar">${icon('compass', { size: 18 })}<span>${esc(t('exploreTitle'))}</span></a>
      <a class="btn btn--primary" href="#/">${icon('home', { size: 18 })}<span>${esc(t('navHome'))}</span></a>
    </div>
  </div>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
}

export function renderNotFound(app) {
  const lang = getLanguage();
  document.title = `404 — PoorFlix`;
  app.main.innerHTML = `<div class="notfound">
    <span class="notfound__code" aria-hidden="true">404</span>
    <h1 class="notfound__title">${esc(lang === 'pt' ? 'Essa bobina sumiu.' : 'That reel is missing.')}</h1>
    <p class="notfound__text">${esc(lang === 'pt' ? 'O endereço não existe ou o filme saiu do ar. Volte ao início ou explore o acervo.' : 'This address does not exist or the film left the air. Head home or explore the archive.')}</p>
    <div class="notfound__actions">
      <a class="btn btn--primary" href="#/">${icon('home', { size: 18 })}<span>${esc(t('navHome'))}</span></a>
      <a class="btn btn--ghost-light" href="#/explorar">${icon('compass', { size: 18 })}<span>${esc(t('navExplore'))}</span></a>
    </div>
  </div>`;
}
