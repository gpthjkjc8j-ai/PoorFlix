import { CURATED } from './data.js';
import { pickLocalized } from './i18n.js';

// Coleções editoriais do PoorFlix. Cada uma vira uma prateleira na home
// e uma página própria em #/colecao/<slug>.
export const CURATED_SECTIONS = [
  {
    slug: 'bobina',
    title: { pt: 'A Bobina', en: 'The Reel' },
    subtitle: { pt: 'A seleção da casa para a sua próxima sessão.', en: 'The house selection for your next screening.' },
    match: (item) => item.collections?.includes('bobina'),
  },
  {
    slug: 'classicos',
    title: { pt: 'Clássicos que todo mundo deveria ver', en: 'Classics everyone should see' },
    subtitle: { pt: 'O cânone do cinema livre, do jeito que ele nasceu.', en: 'The free-cinema canon, exactly as it was born.' },
    match: (item) => item.collections?.includes('classicos'),
  },
  {
    slug: 'noir',
    title: { pt: 'Noir para a meia-noite', en: 'Noir after midnight' },
    subtitle: { pt: 'Sombra, desejo e gente que fez a escolha errada.', en: 'Shadow, desire and people who made the wrong choice.' },
    match: (item) => item.collections?.includes('noir'),
  },
  {
    slug: 'medo',
    title: { pt: 'Medo, ficção e coisas estranhas', en: 'Fear, sci-fi and strange things' },
    subtitle: { pt: 'Monstros, planetas improváveis e pesadelos de estimação.', en: 'Monsters, improbable planets and pet nightmares.' },
    match: (item) => item.collections?.includes('medo') || item.collections?.includes('ficcao'),
  },
  {
    slug: 'rir',
    title: { pt: 'Para rir sem pagar nada', en: 'Laughs for zero dollars' },
    subtitle: { pt: 'Comédias afiadas, físicas e absurdas em partes iguais.', en: 'Sharp, physical and absurd comedies in equal parts.' },
    match: (item) => item.collections?.includes('rir'),
  },
  {
    slug: 'abertos',
    title: { pt: 'Cinema aberto, em alta definição', en: 'Open cinema in high definition' },
    subtitle: { pt: 'Obras com licença Creative Commons feitas para serem livres.', en: 'Creative Commons works made to be free.' },
    match: (item) => item.collections?.includes('abertos'),
  },
  {
    slug: 'silenciosos',
    title: { pt: 'O cinema antes da voz', en: 'Cinema before sound' },
    subtitle: { pt: 'Quando uma imagem valia mais do que mil palavras — e continuou valendo.', en: 'When an image was worth a thousand words — and still is.' },
    match: (item) => item.collections?.includes('silenciosos'),
  },
  {
    slug: 'curtas',
    title: { pt: 'Curtas para uma pausa', en: 'Shorts for a quick break' },
    subtitle: { pt: 'Grandes histórias em poucos minutos.', en: 'Big stories in just a few minutes.' },
    match: (item) => item.collections?.includes('curtas'),
  },
  {
    slug: 'aventura',
    title: { pt: 'Aventura e ação de outro tempo', en: 'Adventure and action from another time' },
    subtitle: { pt: 'Trens, tempestades, oceanos e other worlds.', en: 'Trains, storms, oceans and other worlds.' },
    match: (item) => item.collections?.includes('aventura'),
  },
  {
    slug: 'amar',
    title: { pt: 'Histórias de amor e suas complicações', en: 'Love stories and their complications' },
    subtitle: { pt: 'Romances que acabam bem, mal e de um jeito inesquecível.', en: 'Romances that end well, badly and unforgettably.' },
    match: (item) => item.collections?.includes('amar'),
  },
  {
    slug: 'musical',
    title: { pt: 'Música, dança e riso', en: 'Music, dance and laughter' },
    subtitle: { pt: 'Para quando a única resposta possível é uma canção.', en: 'For when the only possible answer is a song.' },
    match: (item) => item.collections?.includes('musical'),
  },
  {
    slug: 'drama',
    title: { pt: 'Histórias que ficam', en: 'Stories that stay' },
    subtitle: { pt: 'Dramas para assistir com calma e pensar depois.', en: 'Dramas to watch slowly and think about afterwards.' },
    match: (item) => item.genres?.includes('drama'),
  },
];

export function getSection(slug) {
  return CURATED_SECTIONS.find((section) => section.slug === slug) || null;
}

export function getSectionItems(slug) {
  const section = getSection(slug);
  if (!section) return [];
  return CURATED.filter(section.match);
}

export function sectionTitle(section, lang) {
  return pickLocalized(section.title, lang);
}

export function sectionSubtitle(section, lang) {
  return pickLocalized(section.subtitle, lang);
}
