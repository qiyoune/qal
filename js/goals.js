// Objectifs du jour selon l'entraînement, et bilans sur plusieurs jours
import { getState, listWorkouts, entriesFor, weightsList } from './store.js';
import { totals, movingAvg } from './nutrition.js';
import { addDays, dateStr } from './ui.js';
import { sessionStats } from './training/lifts.js';
import { kcalOf } from './training/activities.js';

export const DEFAULT_GOALS = { kcal: 2000, prot: 120, carb: 220, fat: 70, fiber: 30 };
// Jours d'entraînement par semaine déclarés dans le questionnaire
const PER_WEEK = { 0: 0, 1: 1.5, 2: 3.5, 3: 5 };
const BONUS = 0.10; // +10 % les jours d'entraînement, compensé les jours de repos

// Ajustement actif ? Il faut l'avoir laissé allumé, s'entraîner, et noter ses séances
// (sinon tous les jours passeraient pour des jours de repos).
export function cycleInfo(date = dateStr()) {
  const st = getState();
  const g = st.goals;
  const per = PER_WEEK[st.profile?.trainFreq] ?? 3;
  const on = st.prefs?.cycle !== false;
  const logging = listWorkouts().some((w) => w.date <= date && w.date >= addDays(date, -14));
  const active = !!(on && g?.kcal && per > 0 && per < 7 && logging);
  const bonus = g?.kcal ? Math.round((g.kcal * BONUS) / 10) * 10 : 0;
  const malus = per > 0 && per < 7 ? Math.round((bonus * per) / (7 - per) / 10) * 10 : 0;
  return { on, active, logging, per, bonus, malus, trains: per > 0 };
}

// Les objectifs d'un jour : +10 % (en glucides) le jour d'une séance, un peu moins les jours de repos,
// pour que la moyenne de la semaine reste ton objectif.
export function goalsFor(date = dateStr()) {
  const g = { ...DEFAULT_GOALS, ...(getState().goals || {}) };
  const c = cycleInfo(date);
  if (!c.active) return { ...g, adj: 0, training: false };
  const training = listWorkouts().some((w) => w.date === date);
  const adj = training ? c.bonus : -c.malus;
  return { ...g, kcal: g.kcal + adj, carb: Math.max(0, Math.round(g.carb + adj / 4)), adj, training };
}

// Protéines en g par kg de poids
export const protPerKg = (prot) => { const kg = getState().profile?.weight; return kg ? prot / kg : null; };
// Repère : 1,6 à 2,2 g/kg pour qui fait de la musculation, 1,2 g/kg sinon
export function protTarget() {
  const lifts = listWorkouts().some((w) => (w.lifts || []).length && w.date >= addDays(dateStr(), -30));
  const goal = getState().profile?.goal;
  return lifts || goal === 'gain' ? [1.6, 2.2] : goal === 'lose' ? [1.6, 2.2] : [1.2, 1.6];
}

// Bilan de `days` jours finissant la veille de `end` (le jour en cours n'est pas fini)
export function periodStats(end = dateStr(), days = 7) {
  const from = addDays(end, -days), to = addDays(end, -1);
  let n = 0, kcal = 0, prot = 0, carb = 0, fat = 0, goal = 0;
  for (let i = 1; i <= days; i++) {
    const d = addDays(end, -i);
    const es = entriesFor(d);
    if (!es.length) continue;
    const t = totals(es).t;
    n++; kcal += t.kcal; prot += t.prot; carb += t.carb; fat += t.fat; goal += goalsFor(d).kcal;
  }
  const ws = listWorkouts().filter((w) => w.date >= from && w.date <= to);
  const tonnage = ws.reduce((s, w) => s + sessionStats(w).volume, 0);
  const burned = ws.reduce((s, w) => s + kcalOf(w), 0);
  // poids : moyenne lissée au début et à la fin de la période
  const list = weightsList();
  const ma = list.length ? movingAvg(list) : [];
  const at = (d) => [...ma].reverse().find((m) => m.date <= d);
  const wEnd = at(to), wStart = at(from);
  return {
    from, to, days: n,
    kcal: n ? kcal / n : null, prot: n ? prot / n : null, carb: n ? carb / n : null, fat: n ? fat / n : null, goal: n ? goal / n : null,
    sessions: ws.length, tonnage, burned,
    weight: wEnd?.avg ?? null, weightDiff: wEnd && wStart && wEnd !== wStart ? wEnd.avg - wStart.avg : null,
  };
}
