// Données de l'appli : en mémoire, enregistrées sur l'appareil, + fusion (pour la synchro entre appareils)
const KEY = 'qal:v1';
const listeners = new Set();

// Repas par défaut (id, nom, heure à partir de laquelle on le propose)
export const DEFAULT_MEALS = [
  { id: 'breakfast', label: 'petit-déj', hour: 5 },
  { id: 'lunch', label: 'déjeuner', hour: 11 },
  { id: 'snack', label: 'collation', hour: 15 },
  { id: 'dinner', label: 'dîner', hour: 18 },
];
// Repas suggérés dans le questionnaire et les options
export const MEAL_PRESETS = [
  { id: 'breakfast', label: 'petit-déj', hour: 5 },
  { id: 'brunch', label: 'brunch', hour: 10 },
  { id: 'lunch', label: 'déjeuner', hour: 11 },
  { id: 'snack', label: 'collation', hour: 15 },
  { id: 'preworkout', label: 'avant le sport', hour: 16 },
  { id: 'postworkout', label: 'après le sport', hour: 17 },
  { id: 'dinner', label: 'dîner', hour: 18 },
  { id: 'night', label: 'collation du soir', hour: 21 },
];
// Liste vivante : modifiée sur place pour que tout le code qui l'importe reste à jour
export const MEALS = DEFAULT_MEALS.map((m) => ({ ...m }));
function syncMeals() {
  const list = (state.mealSlots?.list || []).filter((m) => m && m.id && m.label);
  MEALS.splice(0, MEALS.length, ...(list.length ? list : DEFAULT_MEALS).map((m) => ({ ...m })).sort((a, b) => (a.hour ?? 0) - (b.hour ?? 0)));
}
export function setMealSlots(list) {
  state.mealSlots = { list: list.map(({ id, label, hour }) => ({ id, label: String(label).trim().slice(0, 24), hour: Math.max(0, Math.min(23, Math.round(+hour || 0))) })), updatedAt: Date.now() };
  syncMeals();
  persist();
}
// Repas proposé selon l'heure : le dernier dont l'heure est passée
export function mealForHour(h = new Date().getHours()) {
  let pick = MEALS[0];
  for (const m of MEALS) if ((m.hour ?? 0) <= h) pick = m;
  if (h < (MEALS[0]?.hour ?? 0)) pick = MEALS[MEALS.length - 1];
  return pick?.id || 'lunch';
}
export const mealLabel = (id) => MEALS.find((m) => m.id === id)?.label || DEFAULT_MEALS.find((m) => m.id === id)?.label || MEAL_PRESETS.find((m) => m.id === id)?.label || 'autre';
// "ajouter au déjeuner", "ajouter à la collation", "ajouter : brunch"
export function addToLabel(id) {
  const l = mealLabel(id);
  const preset = MEAL_PRESETS.find((m) => m.id === id);
  if (preset && preset.label === l) {
    if (['snack', 'night'].includes(id)) return `ajouter à la ${l}`;
    if (['breakfast', 'brunch', 'lunch', 'dinner'].includes(id)) return `ajouter au ${l}`;
  }
  return `ajouter · ${l}`;
}

const empty = () => ({
  v: 1,
  profile: null,   // { ..., updatedAt }
  goals: null,     // { kcal, prot, carb, fat, fiber, custom, updatedAt }
  entries: {},     // id -> { id, date, meal, name, brand, grams, per100, source, code, img, updatedAt, deleted }
  foods: {},       // key -> { key, name, brand, per100, source, code, img, serving, count, usedAt, custom, updatedAt, deleted }
  weights: {},     // date -> { date, kg, updatedAt, deleted }
  recipes: {},     // id -> { id, name, portions, ingredients: [{ name, brand, grams, per100, source, code }], updatedAt, deleted }
  workouts: {},    // id -> { id, date, activity, minutes, level, kcal, kcalManual, note, distance, lifts: [{ ex, sets: [{ kg, reps, warm }] }], createdAt, updatedAt, deleted }
  exercises: {},   // id -> exercice perso { id, name, muscle, equip, range, inc } ou réglages d'un exercice de base { id, range, inc }
  routines: {},    // id -> { id, name, items: [idExercice], updatedAt, deleted }
  mealSlots: null, // { list: [{ id, label, hour }], updatedAt }
  prefs: null,     // { theme, aiProvider, updatedAt } : les réglages choisis, synchronisés eux aussi
  meta: { deviceId: uid(), createdAt: Date.now() },
});

/* ---------- Stockage sur l'appareil ---------- */
// IndexedDB : pas de limite à 5 Mo comme localStorage (un an de journal + des photos de recettes
// la dépasse). localStorage ne sert plus que de secours si IndexedDB est indisponible.
let db = null;
function openDb() {
  return new Promise((resolve) => {
    let done = false;
    const end = (v) => { if (!done) { done = true; resolve(v); } };
    setTimeout(() => end(null), 4000); // certains navigateurs ne répondent jamais : on n'attend pas indéfiniment
    try {
      const req = indexedDB.open('qal', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => { if (done) req.result.close(); else end(req.result); };
      req.onerror = req.onblocked = () => end(null);
    } catch { end(null); }
  });
}
function dbGet(key) {
  return new Promise((resolve, reject) => {
    try {
      const r = db.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => resolve(r.result ?? null);
      r.onerror = () => reject(r.error);
    } catch (e) { reject(e); }
  });
}
// La copie des données est prise au moment de l'appel : les modifs suivantes ne s'y mélangent pas
function dbPut(key, value) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    } catch { resolve(false); }
  });
}
function readLocal() {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

async function load() {
  const old = readLocal(); // données d'avant IndexedDB, ou écrites en secours
  let s = old;
  db = typeof indexedDB !== 'undefined' ? await openDb() : null;
  if (db) {
    try {
      const saved = await dbGet('state');
      // les deux existent (une session en secours a écrit dans localStorage) : on ne perd rien, le plus récent gagne
      s = saved && old ? { ...merge(saved, old), meta: { ...saved.meta, ...(old.meta || {}), dirty: true } } : saved || old;
      if (old) {
        // on déménage vers IndexedDB ; localStorage n'est vidé qu'une fois la copie bien écrite
        if (await dbPut('state', s)) { try { localStorage.removeItem(KEY); } catch {} }
        else { db = null; s = old; }
      }
    } catch (e) { console.warn('indexeddb', e); db = null; s = old; }
  }
  if (!s) return empty();
  return { ...empty(), ...s, meta: { ...empty().meta, ...(s.meta || {}) } };
}

let state = await load();
syncMeals();

let changes = 0;      // compte les modifs locales (pour repérer celles faites pendant une synchro)
let saveFailed = false;
function save() {
  if (db) { dbPut('state', state).then((ok) => { saveFailed = !ok; if (!ok) console.warn('save failed'); }); return; }
  try { localStorage.setItem(KEY, JSON.stringify(state)); saveFailed = false; }
  catch (e) { console.warn('save failed', e); saveFailed = true; }
}
function persist(fromSync = false) {
  // dirty : il reste des modifs locales à envoyer sur le Drive
  if (!fromSync) { changes++; state.meta = { ...state.meta, dirty: true }; }
  save();
  listeners.forEach((fn) => fn({ fromSync }));
}
export const changeCount = () => changes;
// true si le téléphone n'a pas pu enregistrer (stockage plein) : les données ne survivraient pas à une fermeture
export const storageFull = () => saveFailed;

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function getState() { return state; }

/* ---------- Profil / objectifs ---------- */
export function setProfile(profile) {
  state.profile = { ...profile, updatedAt: Date.now() };
  persist();
}
export function setGoals(goals) {
  state.goals = { ...goals, updatedAt: Date.now() };
  persist();
}

/* ---------- Réglages choisis (thème, IA utilisée) ---------- */
export function setPrefs(patch) {
  const prev = state.prefs || {};
  if (Object.entries(patch).every(([k, v]) => prev[k] === v)) return;
  state.prefs = { ...prev, ...patch, updatedAt: Date.now() };
  persist();
}

/* ---------- Journal ---------- */
export function entriesFor(date) {
  return Object.values(state.entries)
    .filter((e) => e.date === date && !e.deleted)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export function addEntry({ date, meal, food, grams }) {
  const id = uid();
  const now = Date.now();
  state.entries[id] = {
    id, date, meal, grams,
    name: food.name, brand: food.brand || '', per100: food.per100,
    source: food.source, code: food.code || '', img: food.img || '',
    serving: food.serving || null,
    createdAt: now, updatedAt: now,
  };
  rememberFood(food, grams);
  persist();
  return id;
}

export function updateEntry(id, patch) {
  const e = state.entries[id];
  if (!e) return;
  state.entries[id] = { ...e, ...patch, updatedAt: Date.now() };
  persist();
}

export function deleteEntry(id) {
  const e = state.entries[id];
  if (!e) return;
  // On garde une "pierre tombale" pour que la suppression se propage aux autres appareils
  state.entries[id] = { id, date: e.date, deleted: true, updatedAt: Date.now() };
  persist();
}

/* ---------- Aliments récents / perso ---------- */
export function foodKey(food) {
  if (food.code) return 'code:' + food.code;
  if (food.source === 'ciqual') return 'ciqual:' + food.name;
  return (food.source || 'x') + ':' + food.name + '|' + (food.brand || '');
}

function rememberFood(food, grams) {
  const { _n, lastGrams, count, usedAt, ...clean } = food;
  const key = foodKey(clean);
  const prev = state.foods[key] || {};
  state.foods[key] = {
    ...prev, ...clean, key,
    lastGrams: grams,
    count: (prev.count || 0) + 1,
    usedAt: Date.now(),
    updatedAt: Date.now(),
    deleted: false,
  };
}

export function saveCustomFood(food) {
  const f = { ...food, source: 'perso', custom: true };
  const key = foodKey(f);
  state.foods[key] = { ...(state.foods[key] || {}), ...f, key, updatedAt: Date.now(), usedAt: Date.now(), deleted: false };
  persist();
  return state.foods[key];
}

export function deleteFood(key) {
  if (!state.foods[key]) return;
  state.foods[key] = { key, deleted: true, updatedAt: Date.now() };
  persist();
}

export function recentFoods(limit = 40) {
  return Object.values(state.foods)
    .filter((f) => !f.deleted && f.name)
    .sort((a, b) => (b.usedAt || 0) - (a.usedAt || 0))
    .slice(0, limit);
}

export function customFoods() {
  return Object.values(state.foods).filter((f) => !f.deleted && f.custom).sort((a, b) => a.name.localeCompare(b.name));
}

export function findFoodByCode(code) {
  const f = state.foods['code:' + code];
  return f && !f.deleted ? f : null;
}

/* ---------- Poids ---------- */
export function setWeight(date, kg) {
  state.weights = state.weights || {};
  state.weights[date] = { date, kg: Math.round(kg * 10) / 10, updatedAt: Date.now() };
  // le profil suit le dernier poids (pour les calculs)
  const last = weightsList().slice(-1)[0];
  if (last && state.profile) state.profile = { ...state.profile, weight: last.kg, updatedAt: Date.now() };
  persist();
}
export function deleteWeight(date) {
  if (!state.weights?.[date]) return;
  state.weights[date] = { date, deleted: true, updatedAt: Date.now() };
  persist();
}
export function weightsList() {
  return Object.values(state.weights || {}).filter((w) => !w.deleted && w.kg).sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- Favoris ---------- */
export function isFav(food) {
  const f = state.foods[foodKey(food)];
  return !!(f && !f.deleted && f.fav);
}
export function toggleFav(food) {
  const { _n, lastGrams, count, usedAt, ...clean } = food;
  const key = foodKey(clean);
  const prev = state.foods[key] || {};
  const fav = !(prev.fav && !prev.deleted);
  state.foods[key] = { ...prev, ...clean, key, fav, deleted: false, usedAt: prev.usedAt || Date.now(), updatedAt: Date.now() };
  persist();
  return fav;
}
export function favFoods() {
  return Object.values(state.foods).filter((f) => !f.deleted && f.fav && f.name).sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------- Recettes ---------- */
export function listRecipes() {
  return Object.values(state.recipes || {}).filter((r) => !r.deleted && r.name).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
export function getRecipe(id) {
  const r = state.recipes?.[id];
  return r && !r.deleted ? r : null;
}
export function saveRecipe(recipe) {
  const id = recipe.id || uid();
  const now = Date.now();
  state.recipes = state.recipes || {};
  state.recipes[id] = { ...recipe, id, createdAt: recipe.createdAt || now, updatedAt: now, deleted: false };
  persist();
  return state.recipes[id];
}
export function deleteRecipe(id) {
  if (!state.recipes?.[id]) return;
  state.recipes[id] = { id, deleted: true, updatedAt: Date.now() };
  persist();
}
// Une recette devient un "aliment" : valeurs pour 100 g + une portion
export function recipeAsFood(r) {
  const totalG = r.ingredients.reduce((s, i) => s + (+i.grams || 0), 0) || 1;
  const keys = new Set(r.ingredients.flatMap((i) => Object.keys(i.per100 || {})));
  const per100 = {};
  for (const k of keys) {
    let sum = 0, known = false;
    for (const i of r.ingredients) { const v = i.per100?.[k]; if (v != null) { sum += (v * i.grams) / 100; known = true; } }
    per100[k] = known ? (sum * 100) / totalG : null;
  }
  const portions = Math.max(1, +r.portions || 1);
  return { name: r.name, brand: '', per100, source: 'recette', recipeId: r.id, serving: { grams: Math.round(totalG / portions), label: 'portion' }, totalGrams: totalG };
}

/* ---------- Entraînement ---------- */
export function listWorkouts() {
  return Object.values(state.workouts || {}).filter((w) => !w.deleted && w.date).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}
export function saveWorkout(w) {
  const id = w.id || uid();
  const now = Date.now();
  state.workouts = state.workouts || {};
  state.workouts[id] = { ...w, id, createdAt: w.createdAt || now, updatedAt: now, deleted: false };
  persist();
  return state.workouts[id];
}
export function deleteWorkout(id) {
  if (!state.workouts?.[id]) return;
  state.workouts[id] = { id, deleted: true, updatedAt: Date.now() };
  persist();
}

// Exercices perso et réglages (fourchette de répétitions, palier de charge)
export function saveExercise(x) {
  state.exercises = state.exercises || {};
  const prev = state.exercises[x.id] || {};
  state.exercises[x.id] = { ...prev, ...x, updatedAt: Date.now(), deleted: false };
  persist();
  return state.exercises[x.id];
}
export function deleteExercise(id) {
  if (!state.exercises?.[id]) return;
  state.exercises[id] = { id, deleted: true, updatedAt: Date.now() };
  persist();
}
// Routines : listes d'exercices à relancer en un tap
export function listRoutines() {
  return Object.values(state.routines || {}).filter((r) => !r.deleted && r.name).sort((a, b) => (b.usedAt || b.updatedAt || 0) - (a.usedAt || a.updatedAt || 0));
}
export function saveRoutine(r) {
  const id = r.id || uid();
  state.routines = state.routines || {};
  state.routines[id] = { ...(state.routines[id] || {}), ...r, id, updatedAt: Date.now(), deleted: false };
  persist();
  return state.routines[id];
}
export function deleteRoutine(id) {
  if (!state.routines?.[id]) return;
  state.routines[id] = { id, deleted: true, updatedAt: Date.now() };
  persist();
}

/* ---------- Sync helpers ---------- */
export function setMeta(patch) {
  state.meta = { ...state.meta, ...patch };
  save();
}

export function exportData() {
  return JSON.parse(JSON.stringify(state));
}

// Fusion : pour chaque élément, la version la plus récente gagne.
export function merge(a, b) {
  if (!b) return a;
  if (!a) return b;
  const pick = (x, y) => (!x ? y : !y ? x : (y.updatedAt || 0) > (x.updatedAt || 0) ? y : x);
  const mergeMap = (m1 = {}, m2 = {}) => {
    const out = { ...m1 };
    for (const [k, v] of Object.entries(m2)) out[k] = pick(out[k], v);
    return out;
  };
  return {
    v: 1,
    profile: pick(a.profile, b.profile),
    goals: pick(a.goals, b.goals),
    entries: prune(mergeMap(a.entries, b.entries)),
    foods: prune(mergeMap(a.foods, b.foods)),
    recipes: prune(mergeMap(a.recipes, b.recipes)),
    weights: prune(mergeMap(a.weights, b.weights)),
    workouts: prune(mergeMap(a.workouts, b.workouts)),
    exercises: prune(mergeMap(a.exercises, b.exercises)),
    routines: prune(mergeMap(a.routines, b.routines)),
    mealSlots: pick(a.mealSlots, b.mealSlots),
    prefs: pick(a.prefs, b.prefs),
    meta: a.meta,
  };
}

// Les parties synchronisées (tout sauf `meta`, propre à l'appareil)
const SINGLES = ['profile', 'goals', 'mealSlots', 'prefs'];
const MAPS = ['entries', 'foods', 'recipes', 'weights', 'workouts', 'exercises', 'routines'];
// true si deux jeux de données contiennent exactement les mêmes versions de chaque élément
export function sameData(a, b) {
  if (!a || !b) return false;
  const stamp = (x) => (x ? `${x.updatedAt || 0}:${x.deleted ? 1 : 0}` : '');
  for (const k of SINGLES) if (stamp(a[k]) !== stamp(b[k])) return false;
  for (const k of MAPS) {
    const m1 = a[k] || {}, m2 = b[k] || {};
    const keys = Object.keys(m1);
    if (keys.length !== Object.keys(m2).length) return false;
    for (const id of keys) if (stamp(m1[id]) !== stamp(m2[id])) return false;
  }
  return true;
}

// Supprime les pierres tombales de plus de 90 jours
function prune(map) {
  const limit = Date.now() - 90 * 864e5;
  for (const [k, v] of Object.entries(map)) if (v.deleted && (v.updatedAt || 0) < limit) delete map[k];
  return map;
}

export function replaceState(next, { fromSync = true } = {}) {
  state = { ...empty(), ...next, meta: { ...state.meta, ...(next.meta || {}), deviceId: state.meta.deviceId } };
  syncMeals();
  persist(fromSync);
}

export function importData(data) {
  replaceState(merge(state, data), { fromSync: false });
}

export function resetAll() {
  state = empty();
  syncMeals();
  persist();
}
