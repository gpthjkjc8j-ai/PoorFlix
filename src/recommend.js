// Recomendador local e explicável do PoorFlix.
// Cruza gêneros e climas do filme atual com o histórico, curtidas e lista salvos
// no aparelho. Nenhum dado sai do dispositivo.

import { CURATED, CURATED_BY_ID } from './data.js';
import { getHistory, getLikes, getList, getProgress } from './store.js';

function addWeight(map, keys, value) {
  if (!Array.isArray(keys)) return;
  for (const key of keys) {
    if (!key) continue;
    map[key] = (map[key] || 0) + value;
  }
}

function topKey(map, { positiveOnly = false } = {}) {
  let bestKey = '';
  let best = positiveOnly ? 0 : -Infinity;
  for (const [key, value] of Object.entries(map)) {
    if (positiveOnly && value <= 0) continue;
    if (value > best) { best = value; bestKey = key; }
  }
  return bestKey;
}

export function getRecommendations({ forItem = null, limit = 8, exclude = [] } = {}) {
  const excluded = new Set(exclude.filter(Boolean));
  if (forItem?.id) excluded.add(forItem.id);

  const genreWeights = {};
  const moodWeights = {};
  const history = getHistory();
  const progress = getProgress(forItem?.id || '');
  const saved = getList();
  const likes = getLikes();

  // Sinais do aparelho
  for (const entry of history) {
    const weight = entry.completed ? 0.55 : 0.35;
    addWeight(genreWeights, entry.genres, weight);
    addWeight(moodWeights, entry.moods, weight * 0.8);
  }
  for (const entry of saved) {
    addWeight(genreWeights, entry.stub?.genres, 1);
    addWeight(moodWeights, entry.stub?.moods, 0.8);
  }
  for (const like of likes) {
    const sign = like.value > 0 ? 3 : -2.2;
    addWeight(genreWeights, like.stub?.genres, sign);
    addWeight(moodWeights, like.stub?.moods, sign * 0.8);
  }
  if (progress?.stub) {
    addWeight(genreWeights, progress.stub.genres, 0.4);
  }

  // Se a recomendação é para um filme específico, ele vira o sinal principal.
  if (forItem) {
    addWeight(genreWeights, forItem.genres, 4);
    addWeight(moodWeights, forItem.moods, 3);
  }

  const hasSignals = Object.values(genreWeights).some((v) => v > 0) || Object.values(moodWeights).some((v) => v > 0);
  const currentGenres = new Set(forItem?.genres || []);
  const currentMoods = new Set(forItem?.moods || []);

  const scored = [];
  for (const item of CURATED) {
    if (excluded.has(item.id)) continue;
    let genreScore = 0;
    let moodScore = 0;
    let sharedGenre = '';
    let sharedMood = '';
    for (const genre of item.genres || []) {
      const weight = genreWeights[genre] || 0;
      if (weight > 0) {
        genreScore += weight;
        if (currentGenres.has(genre)) sharedGenre = sharedGenre || genre;
      } else if (weight < 0) {
        genreScore += weight * 0.6;
      }
      if (!sharedGenre && currentGenres.has(genre)) sharedGenre = genre;
    }
    for (const mood of item.moods || []) {
      const weight = moodWeights[mood] || 0;
      if (weight > 0) {
        moodScore += weight;
        if (currentMoods.has(mood)) sharedMood = sharedMood || mood;
      }
      if (!sharedMood && currentMoods.has(mood)) sharedMood = mood;
    }
    const base = (item.featured ? 0.45 : 0) + (item.collections?.includes('bobina') ? 0.3 : 0) + (item.collections?.includes('classicos') ? 0.15 : 0);
    const score = base + genreScore * 2 + moodScore * 1.35;
    scored.push({ item, score, sharedGenre, sharedMood });
  }

  scored.sort((a, b) => b.score - a.score || String(a.item.title).localeCompare(String(b.item.title)));

  let picks;
  if (!hasSignals) {
    // Cold start: seleção editorial (Bobina primeiro, depois clássicos e abertos).
    picks = scored.sort((a, b) => {
      const rank = (x) => (x.featured ? 0 : x.item.collections?.includes('bobina') ? 1 : x.item.collections?.includes('classicos') ? 2 : 3);
      return rank(a) - rank(b);
    });
  } else {
    picks = scored;
  }

  const positiveGenre = topKey(genreWeights, { positiveOnly: true });
  const positiveMood = topKey(moodWeights, { positiveOnly: true });
  const seen = new Set();

  return picks.slice(0, Math.max(limit * 2, limit)).map((entry) => {
    let reason = { type: 'curated' };
    if (forItem && entry.sharedGenre) reason = { type: 'genre', genre: entry.sharedGenre };
    else if (forItem && entry.sharedMood) reason = { type: 'mood', mood: entry.sharedMood };
    else if (hasSignals && positiveGenre) reason = { type: 'genre', genre: positiveGenre };
    else if (hasSignals && positiveMood) reason = { type: 'mood', mood: positiveMood };
    return { item: entry.item, reason };
  }).filter(({ item, reason }) => {
    const key = `${item.id}:${reason.type}:${reason.genre || reason.mood || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit);
}

export function curatedById(id) {
  return CURATED_BY_ID[id] || null;
}
