// Musculation : bibliothèque d'exercices, historique, records et suggestions de progression
import { getState, listWorkouts } from '../store.js';
import { addDays, dateStr } from '../ui.js';

export const MUSCLES = [
  ['pecs', 'pecs'], ['dos', 'dos'], ['epaules', 'épaules'], ['biceps', 'biceps'], ['triceps', 'triceps'],
  ['quadri', 'quadriceps'], ['ischios', 'ischios'], ['fessiers', 'fessiers'], ['mollets', 'mollets'], ['abdos', 'abdos'],
];
export const muscleLabel = (m) => (MUSCLES.find((x) => x[0] === m) || [0, 'autre'])[1];
export const EQUIP = { barre: 'barre', halteres: 'haltères', machine: 'machine', poulie: 'poulie', pdc: 'poids du corps' };

// [id, nom, muscle, matériel, polyarticulaire]
const BASE = [
  ['bench', 'Développé couché', 'pecs', 'barre', 1], ['bench-db', 'Développé couché haltères', 'pecs', 'halteres', 1],
  ['incline', 'Développé incliné barre', 'pecs', 'barre', 1], ['incline-db', 'Développé incliné haltères', 'pecs', 'halteres', 1],
  ['chest-press', 'Presse à pecs', 'pecs', 'machine', 1], ['fly', 'Écarté (poulie ou pec deck)', 'pecs', 'poulie', 0],
  ['pushup', 'Pompes', 'pecs', 'pdc', 1], ['dips', 'Dips', 'pecs', 'pdc', 1],
  ['pullup', 'Tractions', 'dos', 'pdc', 1], ['row', 'Rowing barre', 'dos', 'barre', 1], ['row-db', 'Rowing haltère', 'dos', 'halteres', 1],
  ['lat-pull', 'Tirage vertical', 'dos', 'poulie', 1], ['cable-row', 'Tirage horizontal', 'dos', 'poulie', 1],
  ['deadlift', 'Soulevé de terre', 'dos', 'barre', 1], ['pullover', 'Pull-over', 'dos', 'halteres', 0],
  ['ohp', 'Développé militaire', 'epaules', 'barre', 1], ['ohp-db', 'Développé épaules haltères', 'epaules', 'halteres', 1],
  ['lateral', 'Élévations latérales', 'epaules', 'halteres', 0], ['rear-delt', 'Oiseau / face pull', 'epaules', 'poulie', 0],
  ['curl', 'Curl barre', 'biceps', 'barre', 0], ['curl-db', 'Curl haltères', 'biceps', 'halteres', 0],
  ['hammer', 'Curl marteau', 'biceps', 'halteres', 0], ['curl-cable', 'Curl poulie', 'biceps', 'poulie', 0],
  ['skull', 'Barre au front', 'triceps', 'barre', 0], ['pushdown', 'Extension triceps poulie', 'triceps', 'poulie', 0],
  ['overhead-ext', 'Extension nuque haltère', 'triceps', 'halteres', 0], ['close-bench', 'Développé couché prise serrée', 'triceps', 'barre', 1],
  ['squat', 'Squat', 'quadri', 'barre', 1], ['front-squat', 'Front squat', 'quadri', 'barre', 1], ['leg-press', 'Presse à cuisses', 'quadri', 'machine', 1],
  ['hack', 'Hack squat', 'quadri', 'machine', 1], ['lunge', 'Fentes', 'quadri', 'halteres', 1], ['bulgarian', 'Squat bulgare', 'quadri', 'halteres', 1],
  ['leg-ext', 'Leg extension', 'quadri', 'machine', 0],
  ['rdl', 'Soulevé de terre roumain', 'ischios', 'barre', 1], ['leg-curl', 'Leg curl', 'ischios', 'machine', 0], ['good-morning', 'Good morning', 'ischios', 'barre', 1],
  ['hip-thrust', 'Hip thrust', 'fessiers', 'barre', 1], ['abductor', 'Abducteurs', 'fessiers', 'machine', 0],
  ['calf', 'Mollets debout', 'mollets', 'machine', 0], ['calf-seated', 'Mollets assis', 'mollets', 'machine', 0],
  ['crunch', 'Crunch', 'abdos', 'pdc', 0], ['leg-raise', 'Relevés de jambes', 'abdos', 'pdc', 0],
  ['ab-wheel', 'Roue abdominale', 'abdos', 'pdc', 0], ['cable-crunch', 'Crunch poulie', 'abdos', 'poulie', 0],
];
const BASE_MAP = Object.fromEntries(BASE.map(([id, name, muscle, equip, compound]) => [id, {
  id, name, muscle, equip, base: true,
  range: compound ? [6, 10] : [10, 15],
  inc: equip === 'halteres' ? 2 : equip === 'machine' && muscle === 'quadri' ? 5 : 2.5,
}]));

// Un exercice (de base, avec tes réglages éventuels, ou perso)
export function getExercise(id) {
  const own = getState().exercises?.[id];
  const base = BASE_MAP[id];
  if (base) return own && !own.deleted ? { ...base, ...own, name: base.name, base: true } : base;
  if (own && !own.deleted && own.name) return { range: [8, 12], inc: 2.5, equip: 'machine', ...own };
  return null;
}
export function allExercises() {
  const own = Object.values(getState().exercises || {}).filter((x) => !x.deleted && x.name && !BASE_MAP[x.id]).map((x) => getExercise(x.id));
  return [...Object.values(BASE_MAP).map((x) => getExercise(x.id)), ...own];
}
export const exName = (id) => getExercise(id)?.name || 'exercice supprimé';

// Retrouve un exercice à partir de ce que dit l'utilisateur (« dc », « tractions lestées », « curl haltère »…)
const ALIAS = {
  dc: 'bench', 'developpe couche': 'bench', bench: 'bench', 'bench press': 'bench', di: 'incline', 'developpe incline': 'incline',
  pompe: 'pushup', traction: 'pullup', 'pull up': 'pullup', sdt: 'deadlift', 'souleve de terre': 'deadlift', deadlift: 'deadlift',
  'developpe militaire': 'ohp', militaire: 'ohp', ohp: 'ohp', rowing: 'row', tirage: 'lat-pull', 'tirage poitrine': 'lat-pull',
  presse: 'leg-press', 'hip thrust': 'hip-thrust', dips: 'dips', 'elevation laterale': 'lateral', 'elevations laterales': 'lateral',
  rdl: 'rdl', 'souleve de terre roumain': 'rdl', curl: 'curl-db', 'leg curl': 'leg-curl', 'leg extension': 'leg-ext', mollet: 'calf',
  crunch: 'crunch', squat: 'squat', fente: 'lunge', 'squat bulgare': 'bulgarian', 'face pull': 'rear-delt', 'barre au front': 'skull',
};
const nrm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const stemW = (w) => (w.length > 3 ? w.replace(/(es|s|x)$/, '') : w);
const STOPW = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'au', 'a', 'en', 'avec', 'a la', 'leste', 'lestee', 'lestees', 'lestes']);
export function matchExercise(name) {
  const q = nrm(name);
  if (!q) return null;
  const all = allExercises();
  const exact = all.find((x) => nrm(x.name) === q);
  if (exact) return exact.id;
  const singular = q.split(' ').map(stemW).join(' ');
  for (const k of [q, singular]) if (ALIAS[k] && getExercise(ALIAS[k])) return ALIAS[k];
  const words = q.split(' ').filter((w) => !STOPW.has(w)).map(stemW);
  let best = null, score = 0;
  for (const x of all) {
    const xw = nrm(x.name).split(' ').map(stemW);
    const hit = words.filter((w) => xw.some((v) => v === w || (w.length > 3 && v.startsWith(w)))).length;
    const sc = hit / Math.max(words.length, 1) - xw.length * 0.01;
    if (hit && sc > score) { best = x; score = sc; }
  }
  if (best && score >= 0.6) return best.id;
  const alias = Object.keys(ALIAS).find((k) => q.includes(k));
  return alias && getExercise(ALIAS[alias]) ? ALIAS[alias] : null;
}

/* ---------- Calculs ---------- */
const bodyKg = () => getState().profile?.weight || 0;
// Charge réellement soulevée (au poids du corps on ajoute ton poids au lest)
export const load = (x, set) => (x?.equip === 'pdc' ? bodyKg() + (+set.kg || 0) : +set.kg || 0);
// 1RM estimé (formule d'Epley), fiable jusqu'à ~12 répétitions
export const e1rm = (kg, reps) => (!kg || !reps ? 0 : reps === 1 ? kg : kg * (1 + Math.min(reps, 15) / 30));
export const workSets = (lift) => (lift?.sets || []).filter((s) => !s.warm && +s.reps > 0);
export const kgf = (v) => String(Math.round((+v || 0) * 100) / 100).replace('.', ',');
export const setTxt = (x, s) => (x?.equip === 'pdc' ? (+s.kg ? `+${kgf(s.kg)} kg` : 'PDC') : `${kgf(s.kg)} kg`) + ` × ${s.reps}`;

// « 60 kg × 10, 10, 9 · 62,5 kg × 6 » : les séries regroupées par charge
export function setsTxt(x, sets) {
  const groups = [];
  for (const s of sets) {
    const g = groups[groups.length - 1];
    if (g && +g.kg === +s.kg) g.reps.push(s.reps); else groups.push({ kg: s.kg, reps: [s.reps] });
  }
  return groups.map((g) => setTxt(x, { kg: g.kg, reps: g.reps.join(', ') })).join(' · ');
}

// Résumé d'un exercice dans une séance
export function liftStats(x, lift) {
  const sets = workSets(lift);
  let best = 0, top = null, volume = 0, maxKg = 0, maxReps = 0;
  for (const s of sets) {
    const l = load(x, s);
    const r = e1rm(l, +s.reps);
    if (r > best) { best = r; top = s; }
    volume += (x?.equip === 'pdc' ? 0 : +s.kg || 0) * (+s.reps || 0);
    maxKg = Math.max(maxKg, +s.kg || 0);
    maxReps = Math.max(maxReps, +s.reps || 0);
  }
  return { sets: sets.length, e1rm: best, top, volume, maxKg, maxReps };
}

// Toutes les fois où tu as fait cet exercice, du plus ancien au plus récent
export function history(id, { before } = {}) {
  const x = getExercise(id);
  const out = [];
  for (const w of listWorkouts()) {
    if (before && (w.date > before.date || (w.date === before.date && w.id === before.id))) continue;
    for (const lift of w.lifts || []) {
      if (lift.ex !== id || !workSets(lift).length) continue;
      out.push({ date: w.date, workoutId: w.id, lift, ...liftStats(x, lift) });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// Records : meilleure valeur sur tout l'historique
export function records(id, hist = history(id)) {
  const r = { e1rm: null, maxKg: null, volume: null, maxReps: null };
  for (const h of hist) {
    if (!r.e1rm || h.e1rm > r.e1rm.e1rm) r.e1rm = h;
    if (!r.maxKg || h.maxKg > r.maxKg.maxKg) r.maxKg = h;
    if (!r.volume || h.volume > r.volume.volume) r.volume = h;
    if (!r.maxReps || h.maxReps > r.maxReps.maxReps) r.maxReps = h;
  }
  return r;
}

// Prochaine séance : double progression. Tant que toutes les séries n'atteignent pas le haut de
// la fourchette, on garde la charge et on vise +1 répétition ; quand c'est le cas, on monte la charge.
export function suggest(id, last) {
  const x = getExercise(id);
  if (!x || !last) return null;
  const sets = workSets(last.lift);
  if (!sets.length) return null;
  const [lo, hi] = x.range || [8, 12];
  const kgTop = Math.max(...sets.map((s) => +s.kg || 0));
  const atTop = sets.filter((s) => (+s.kg || 0) === kgTop);
  const allHit = atTop.every((s) => +s.reps >= hi);
  if (allHit) {
    const next = Math.round((kgTop + (x.inc || 2.5)) * 100) / 100;
    return { kg: next, reps: lo, sets: atTop.length, up: true, txt: `${x.equip === 'pdc' ? (next ? '+' + kgf(next) + ' kg' : 'PDC') : kgf(next) + ' kg'} × ${lo}` };
  }
  const minReps = Math.min(...atTop.map((s) => +s.reps || 0));
  const target = Math.min(hi, Math.max(lo, minReps + 1));
  return { kg: kgTop, reps: target, sets: atTop.length, up: false, txt: `${x.equip === 'pdc' ? (kgTop ? '+' + kgf(kgTop) + ' kg' : 'PDC') : kgf(kgTop) + ' kg'} × ${target}` };
}

// Séries effectives par muscle sur les `days` derniers jours
export function weeklySets(days = 7) {
  const from = addDays(dateStr(), -(days - 1));
  const out = {};
  for (const w of listWorkouts()) {
    if (w.date < from) continue;
    for (const lift of w.lifts || []) {
      const x = getExercise(lift.ex);
      if (!x) continue;
      out[x.muscle] = (out[x.muscle] || 0) + workSets(lift).length;
    }
  }
  return out;
}

// Exercices déjà faits, le plus récent d'abord
export function usedExercises() {
  const seen = new Map();
  for (const w of listWorkouts()) for (const lift of w.lifts || []) if (!seen.has(lift.ex) && getExercise(lift.ex)) seen.set(lift.ex, w.date);
  return [...seen.keys()];
}

// Résumé d'une séance de muscu
export function sessionStats(w) {
  let sets = 0, volume = 0;
  for (const lift of w.lifts || []) {
    const s = liftStats(getExercise(lift.ex), lift);
    sets += s.sets; volume += s.volume;
  }
  return { exercises: (w.lifts || []).length, sets, volume };
}

// Records battus pendant une séance (par rapport à tout ce qui précède)
export function sessionRecords(w) {
  const out = [];
  for (const lift of w.lifts || []) {
    const x = getExercise(lift.ex);
    const now = liftStats(x, lift);
    if (!now.sets) continue;
    const prev = records(lift.ex, history(lift.ex, { before: w }));
    if (!prev.e1rm) continue; // première fois : pas un record
    if (now.e1rm > prev.e1rm.e1rm + 0.01) out.push({ ex: lift.ex, kind: '1RM estimé', value: `${kgf(Math.round(now.e1rm * 10) / 10)} kg`, top: now.top });
    else if (now.maxKg > prev.maxKg.maxKg) out.push({ ex: lift.ex, kind: 'charge max', value: `${kgf(now.maxKg)} kg` });
  }
  return out;
}
