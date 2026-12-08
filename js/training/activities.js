// Sports et estimation des calories dépensées
import { getState } from '../store.js';

// MET (dépense par rapport au repos) pour tranquille / modéré / intense, d'après le Compendium des activités physiques
export const ACTIVITIES = [
  { id: 'muscu', label: 'musculation', em: '🏋️', met: [3.5, 5, 6] },
  { id: 'run', label: 'course', em: '🏃', met: [7, 9.8, 11.5], dist: true },
  { id: 'walk', label: 'marche', em: '🚶', met: [3, 3.8, 5], dist: true },
  { id: 'bike', label: 'vélo', em: '🚴', met: [4, 6.8, 10], dist: true },
  { id: 'swim', label: 'natation', em: '🏊', met: [5, 7, 9.8], dist: true },
  { id: 'hiit', label: 'hiit / cross', em: '🔥', met: [6, 8, 10] },
  { id: 'team', label: 'sport co', em: '⚽', met: [5, 7, 9] },
  { id: 'racket', label: 'raquette', em: '🎾', met: [5, 7, 8] },
  { id: 'combat', label: 'combat', em: '🥊', met: [6, 9, 12] },
  { id: 'yoga', label: 'yoga', em: '🧘', met: [2.5, 3, 4] },
  { id: 'dance', label: 'danse', em: '💃', met: [4.5, 6, 7.8] },
  { id: 'other', label: 'autre', em: '✦', met: [3.5, 5, 7] },
];
export const LEVELS = [['easy', 'tranquille'], ['medium', 'modéré'], ['hard', 'intense']];
export const activity = (id) => ACTIVITIES.find((a) => a.id === id) || ACTIVITIES[ACTIVITIES.length - 1];
export const levelLabel = (l) => (LEVELS.find((x) => x[0] === l) || LEVELS[1])[1];

// kcal ≈ MET × poids (kg) × durée (h)
export function estimateKcal({ activity: a, level, minutes }) {
  const kg = getState().profile?.weight || 70;
  const met = activity(a).met[Math.max(0, LEVELS.findIndex((x) => x[0] === level))];
  return Math.round((met * kg * (minutes || 0)) / 60);
}
export const kcalOf = (w) => (w.kcalManual ? w.kcal : estimateKcal(w));
