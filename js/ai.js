// Chat IA : construit le contexte de l'utilisateur et l'envoie à l'IA choisie (Gemini, Claude ou ChatGPT).
// La clé de chaque personne reste sur son appareil (localStorage) et part directement chez le fournisseur.
import { AI_ENDPOINT } from './config.js';
import { getState, entriesFor, MEALS, weightsList, setPrefs, listWorkouts } from './store.js';
import { ACTIVITIES, estimateKcal } from './training/activities.js';
import { exName, getExercise, workSets, setsTxt } from './training/lifts.js';
import { goalsFor, cycleInfo, periodStats, protPerKg } from './goals.js';
import { totals, scale, fmt, computeTargets } from './nutrition.js';
import { dateStr, addDays } from './ui.js';
import { label as ansLabel } from './answers.js';

const KEY = 'qal:chat';

// La conversation est gardée tant que l'appli est ouverte (même en arrière-plan),
// et repart à zéro quand on ferme complètement l'appli (sessionStorage + mémoire).
let memChat = null;
try { localStorage.removeItem(KEY); } catch {} // ancienne version : historique permanent
export function loadChat() {
  if (memChat) return memChat;
  try { memChat = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { memChat = []; }
  return memChat;
}
export function saveChat(msgs) {
  memChat = msgs.slice(-60);
  try { sessionStorage.setItem(KEY, JSON.stringify(memChat)); } catch {}
}
export function clearChat() { memChat = []; try { sessionStorage.removeItem(KEY); } catch {} }

// Tout ce que l'IA doit savoir sur toi, en texte clair
export function buildContext(date = dateStr()) {
  const st = getState();
  const p = st.profile || {};
  const g = goalsFor(date);
  const cyc = cycleInfo(date);
  const entries = entriesFor(date);
  const { t } = totals(entries);
  const lines = [];
  const now = new Date();
  lines.push(`Nous sommes le ${date}, il est ${now.getHours()}h${String(now.getMinutes()).padStart(2, '0')}.`);
  lines.push(`Profil : ${p.name || 'utilisateur'}, ${p.sex === 'f' ? 'femme' : 'homme'}, ${p.age} ans, ${p.height} cm, ${p.weight} kg.`);
  lines.push(`Objectif : ${{ lose: 'perdre du gras', maintain: 'maintenir son poids', gain: 'prendre du muscle' }[p.goal] || '?'}.${(p.extraGoals || []).length ? ` Il aimerait aussi : ${ansLabel('extraGoals', p.extraGoals)}.` : ''}`);
  if ((p.habits || []).length) lines.push(`Ses habitudes : ${ansLabel('habits', p.habits)}.`);
  else if (p.appetite) lines.push(`Appétit : ${p.appetite}.`);
  const L = {
    daily: { assis: 'plutôt assis', debout: 'souvent debout', physique: 'boulot physique' },
    steps: { lt5: 'moins de 5 000', '5to8': '5 000 à 8 000', '8to12': '8 000 à 12 000', gt12: 'plus de 12 000', unknown: 'inconnu' },
    trainFreq: { 0: 'jamais', 1: '1-2 fois/semaine', 2: '3-4 fois/semaine', 3: '5+ fois/semaine' },
    diet: { omni: 'mange de tout', flexi: 'flexitarien', pesco: 'pescétarien', vege: 'végétarien', vegan: 'vegan' },
    restrictions: { none: 'aucune', halal: 'halal', noPork: 'sans porc', noLactose: 'sans lactose', noGluten: 'sans gluten', noNuts: 'allergie fruits à coque', other: 'autre (voir texte)' },
    cooking: { never: 'cuisine presque jamais', simple: 'cuisine des trucs simples (15 min max)', often: 'cuisine souvent avec plaisir' },
    pace: { slow: 'tranquille', fast: 'soutenu' },
  };
  if (p.targetWeight) lines.push(`Poids visé : ${p.targetWeight} kg${p.pace ? `, rythme ${L.pace[p.pace]}` : ''}.`);
  if (p.whyText) lines.push(`Sa motivation (écrit par lui) : « ${p.whyText} »`);
  lines.push(`Activité : journée ${L.daily[p.daily] || '?'}, pas par jour ${L.steps[p.steps] || '?'}, sport ${L.trainFreq[p.trainFreq] || '?'}${(p.training || []).length ? ' (' + p.training.join(', ') + ')' : ''}.`);
  if (p.dayText) lines.push(`Sa journée type (écrit par lui) : « ${p.dayText} »`);
  if (p.trainText) lines.push(`Son entraînement (écrit par lui) : « ${p.trainText} »`);
  lines.push(`Alimentation : ${L.diet[p.diet] || '?'} ; restrictions : ${(p.restrictions || []).map((r) => L.restrictions[r] || r).join(', ') || '?'} ; ${L.cooking[p.cooking] || ''}.`);
  if ((p.eatPlaces || []).length) lines.push(`Il mange souvent : ${ansLabel('eatPlaces', p.eatPlaces)}.`);
  lines.push(`Ses repas (cases de son journal, id=nom) : ${MEALS.map((m) => `${m.id}=${m.label} (dès ${m.hour ?? '?'}h)`).join(', ')}.`);
  if (p.foodText) lines.push(`Goûts (écrit par lui) : « ${p.foodText} »`);
  if (p.healthText) lines.push(`Santé (écrit par lui) : « ${p.healthText} » — en tenir compte, sans poser de diagnostic.`);
  const tg = p.weight ? computeTargets(p) : null;
  lines.push(`Objectifs du jour : ${g.kcal} kcal, P ${g.prot} g, G ${g.carb} g, L ${g.fat} g${g.custom ? ' (réglés à la main)' : ''}${g.adj ? (g.training ? ` (jour d'entraînement : +${g.adj} kcal en glucides)` : ` (jour de repos : ${g.adj} kcal)`) : ''}.${cyc.active ? ` Ses objectifs sont ajustés aux jours où il note une séance (+${cyc.bonus} / −${cyc.malus} kcal), même moyenne sur la semaine.` : ''}${st.profile?.weight && g.prot ? ` Protéines visées : ${(g.prot / st.profile.weight).toFixed(1)} g/kg.` : ''}${tg ? ` Dépense estimée : ${tg.tdee} kcal/jour.` : ''}${tg?.weeks && !g.custom ? ` Poids visé atteint dans environ ${tg.weeks} semaines.` : ''}`);
  lines.push(`Mangé aujourd'hui (${date}) : ${fmt(t.kcal)} kcal, P ${fmt(t.prot)} g, G ${fmt(t.carb)} g, L ${fmt(t.fat)} g, fibres ${fmt(t.fiber)} g.`);
  for (const m of MEALS) {
    const items = entries.filter((e) => e.meal === m.id);
    if (items.length) lines.push(`- ${m.label} (meal=${m.id}) : ${items.map((e) => `[id=${e.id}] ${e.name} ${fmt(e.grams)} g (${fmt(scale(e.per100, e.grams).kcal)} kcal)`).join(', ')}`);
  }
  // 7 derniers jours (jours notés uniquement) pour les bilans
  const week = [];
  for (let i = 1; i <= 7; i++) {
    const d = addDays(date, -i);
    const es = entriesFor(d);
    if (!es.length) continue;
    const tt = totals(es).t;
    week.push(`${d} : ${fmt(tt.kcal)} kcal, P ${fmt(tt.prot)} g, G ${fmt(tt.carb)} g, L ${fmt(tt.fat)} g, fibres ${fmt(tt.fiber)} g (${es.length} aliments)`);
  }
  lines.push(week.length ? `7 jours précédents (jours notés) :\n${week.join('\n')}` : '7 jours précédents : aucun repas noté.');
  const since = addDays(date, -13);
  const wk = listWorkouts().filter((w) => w.date >= since && w.date <= date);
  const act = (id) => ACTIVITIES.find((a) => a.id === id)?.label || id;
  lines.push(wk.length ? `Séances de sport notées (14 derniers jours) : ${wk.map((w) => `${w.date} ${act(w.activity)} ${w.minutes} min ${{ easy: 'tranquille', medium: 'modéré', hard: 'intense' }[w.level] || ''} (~${w.kcalManual ? w.kcal : estimateKcal(w)} kcal)${w.distance ? ` ${w.distance} km` : ''}${w.note ? ' « ' + w.note + ' »' : ''}${(w.lifts || []).length ? ` [${w.lifts.map((l) => `${exName(l.ex)} : ${setsTxt(getExercise(l.ex), workSets(l))}`).join(' | ')}]` : ''}`).join(' ; ')}.` : 'Séances de sport notées (14 derniers jours) : aucune.');
  const per = periodStats(date, 7);
  if (per.days) lines.push(`Moyennes des 7 jours précédents (${per.days} jours notés) : ${Math.round(per.kcal)} kcal/jour pour un objectif moyen de ${Math.round(per.goal)}, protéines ${Math.round(per.prot)} g/jour${protPerKg(per.prot) ? ` (${protPerKg(per.prot).toFixed(1)} g/kg)` : ''}, ${per.sessions} séance(s)${per.weightDiff != null ? `, poids ${per.weightDiff > 0 ? '+' : ''}${per.weightDiff.toFixed(1)} kg (tendance lissée)` : ''}.`);
  const ws = weightsList().slice(-10);
  if (ws.length) lines.push(`Pesées récentes : ${ws.map((w) => `${w.date} ${w.kg} kg`).join(', ')}.`);
  return lines.join('\n');
}

/* ---------- Clé Gemini de l'utilisateur (gratuite sur aistudio.google.com) ---------- */
// La clé reste sur CET appareil (localStorage) : elle n'est ni synchronisée ni envoyée ailleurs que chez Google.
const GKEY = 'qal:gemini-key';
const GMODEL = 'qal:gemini-model';
const PKEY = 'qal:ai-provider';
export const PROVIDERS = {
  gemini: { label: 'Gemini', storage: GKEY, free: true, help: 'https://aistudio.google.com/apikey', helpTxt: 'aistudio.google.com/apikey', who: 'Google' },
  claude: { label: 'Claude', storage: 'qal:claude-key', free: false, help: 'https://console.anthropic.com/settings/keys', helpTxt: 'console.anthropic.com', who: 'Anthropic' },
  openai: { label: 'ChatGPT', storage: 'qal:openai-key', free: false, help: 'https://platform.openai.com/api-keys', helpTxt: 'platform.openai.com/api-keys', who: 'OpenAI' },
};
const ls = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} } };
const cleanKey = (k) => (k || '').trim().replace(/^['"]|['"]$/g, '');
export const getKey = (prov) => ls.get(PROVIDERS[prov]?.storage);
export function setKey(prov, k) { ls.set(PROVIDERS[prov].storage, cleanKey(k)); if (cleanKey(k)) setProvider(prov); }
// Fournisseur actif : celui choisi, sinon le premier qui a une clé
export function getProvider() {
  const p = ls.get(PKEY);
  if (PROVIDERS[p] && getKey(p)) return p;
  return Object.keys(PROVIDERS).find((x) => getKey(x)) || (PROVIDERS[p] ? p : 'gemini');
}
export function setProvider(p) { if (PROVIDERS[p]) { ls.set(PKEY, p); setPrefs({ aiProvider: p }); } }
// Choix reçu d'un autre appareil par la synchro (les clés, elles, restent sur chaque appareil)
export function applyProvider(p) { if (PROVIDERS[p]) ls.set(PKEY, p); }
export const providerLabel = () => PROVIDERS[getProvider()].label;
export const getGeminiKey = () => getKey('gemini');
export function setGeminiKey(k) { setKey('gemini', k); }

const SYSTEM = `Tu es l'assistant nutrition de l'appli qal ✦. Tu parles français, tu tutoies, tu es direct, chaleureux et concret.
Tu t'appuies sur le profil et la journée de l'utilisateur fournis ci-dessous (ses réponses écrites sont précieuses : utilise-les).
Réponses courtes (3 à 6 phrases), avec des quantités précises en grammes quand tu proposes à manger. Pas de markdown.
Tu n'inventes pas ce qu'il a mangé : tu utilises le contexte. Respecte TOUJOURS son régime, ses restrictions et allergies dans tes idées de repas, et adapte la difficulté des recettes à sa façon de cuisiner.
Tu n'es pas médecin : en cas de question médicale ou de trouble alimentaire, oriente vers un professionnel.

Tu peux agir sur l'appli avec tes outils : ajouter des aliments au journal (add_foods), modifier ou supprimer une entrée existante (update_entry, delete_entry, avec son id du contexte), créer une recette (create_recipe), changer ses objectifs (update_goals), noter une séance de sport (log_workout). Pour create_recipe, donne toujours photo_query : l'appli trouve une photo du plat.
- Utilise-les quand l'utilisateur dit ce qu'il a mangé ou demande de modifier son journal ou de créer une recette. Il validera lui-même avant que ce soit appliqué.
- Pour chaque aliment, donne un nom générique en français façon table Ciqual, aliment principal en premier puis précisions (ex : "riz basmati cuit", "poulet poitrine cuit", "pomme crue", "huile olive", "pates alimentaires cuites"), et une quantité en grammes réaliste (1 oeuf ≈ 55 g, 1 c. à soupe d'huile ≈ 10 g). Un aliment = un ingrédient simple : décompose les plats faits maison (ex : burger maison → pain burger, steak haché, cheddar, sauce), sauf les plats standards de fast-food ou de la table (hamburger, kebab, pizza…). Donne aussi kcal, prot, carb, fat pour 100 g : l'appli prend les valeurs officielles de la table Ciqual et n'utilise les tiennes qu'en secours.
- Choisis le repas parmi SES repas (liste « Ses repas » du contexte, avec leur id) selon ce qu'il dit, sinon selon l'heure.
- Accompagne toujours l'action d'une phrase courte.

Objectifs : s'il veut aller plus vite, ralentir, changer de but, de poids visé ou de calories, utilise update_goals.
- D'abord le rythme (pace fast = environ -20 % en sèche, +12 % en prise). Ne donne kcal que s'il demande un chiffre ou veut encore plus rapide.
- Jamais plus de 25 % sous sa dépense, ni moins de 1200 kcal (femme) / 1400 kcal (homme) : l'appli bloque de toute façon. Si sa demande est trop agressive, dis-le franchement et propose le maximum raisonnable (0,5 à 1 % du poids par semaine).
- Ne touche pas aux protéines sauf demande : l'appli les garde.

Photos :
- Photo d'assiette ou de plat : identifie chaque aliment visible, estime les grammes honnêtement (huile, sauce, fromage : ne les oublie pas, et plutôt un peu au-dessus qu'en dessous), puis propose add_foods. Dis en une phrase ce que tu as vu et que l'utilisateur peut corriger les grammes.
- Photo d'étiquette ou de tableau nutritionnel : lis les valeurs POUR 100 g et utilise create_food (nom du produit, marque si visible, code-barres si visible).

Sport : quand il raconte une séance (« squat 3x8 à 80, puis 3x10 de presse », « 5 km en 28 min »), utilise log_workout.
- Musculation : activity "muscu" et la liste des exercices avec chaque série (kg = charge, reps). « 3x8 à 80 » = 3 séries de 8 à 80 kg. Au poids du corps, kg = lest (0 sans lest). Nom d'exercice en français, simple (« Développé couché », « Tractions », « Squat »), et son muscle principal.
- Autre sport : activity, minutes, intensité, distance en km si connue.
- Tu peux t'appuyer sur ses séances récentes du contexte (charges, progression) pour le conseiller : ce qu'il vise la prochaine fois, s'il stagne, son volume par semaine.

Bilan de la semaine : appuie-toi sur les 7 jours précédents et les pesées du contexte. Moyennes, régularité, protéines, une ou deux pistes concrètes. Ton encourageant, jamais culpabilisant.`;

const GAPI = 'https://generativelanguage.googleapis.com/v1beta';

const EST = (what) => ({ type: 'NUMBER', description: `${what} pour 100 g, ton estimation (utilisée seulement si l'aliment n'est pas dans la table)` });
const ITEMS = { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: { type: 'STRING', description: 'nom générique de l\'aliment' }, grams: { type: 'NUMBER' }, kcal: EST('kcal'), prot: EST('protéines en g'), carb: EST('glucides en g'), fat: EST('lipides en g') }, required: ['name', 'grams', 'kcal', 'prot', 'carb', 'fat'] } };
const MEAL = { type: 'STRING', description: 'id du repas, pris dans la liste « Ses repas » du contexte' };
const TOOLS = [{ functionDeclarations: [
  { name: 'add_foods', description: 'Ajoute des aliments au journal', parameters: { type: 'OBJECT', properties: { meal: MEAL, date: { type: 'STRING', description: 'YYYY-MM-DD, aujourd\'hui par défaut' }, items: ITEMS }, required: ['meal', 'items'] } },
  { name: 'update_entry', description: 'Modifie la quantité ou le repas d\'une entrée du journal', parameters: { type: 'OBJECT', properties: { id: { type: 'STRING' }, grams: { type: 'NUMBER' }, meal: MEAL }, required: ['id'] } },
  { name: 'delete_entry', description: 'Supprime une entrée du journal', parameters: { type: 'OBJECT', properties: { id: { type: 'STRING' } }, required: ['id'] } },
  { name: 'create_food', description: 'Crée un aliment perso à partir d\'une étiquette nutritionnelle (valeurs pour 100 g)', parameters: { type: 'OBJECT', properties: { name: { type: 'STRING' }, brand: { type: 'STRING' }, kcal: { type: 'NUMBER' }, prot: { type: 'NUMBER' }, carb: { type: 'NUMBER' }, fat: { type: 'NUMBER' }, sugar: { type: 'NUMBER' }, fiber: { type: 'NUMBER' }, salt: { type: 'NUMBER' }, serving_grams: { type: 'NUMBER' }, barcode: { type: 'STRING' } }, required: ['name', 'kcal', 'prot', 'carb', 'fat'] } },
  { name: 'update_goals', description: 'Change l\'objectif de l\'utilisateur : but (perdre/maintenir/prendre), rythme, poids visé, ou directement les calories / macros du jour. L\'appli recalcule le reste.', parameters: { type: 'OBJECT', properties: { goal: { type: 'STRING', enum: ['lose', 'maintain', 'gain'] }, pace: { type: 'STRING', enum: ['slow', 'fast'], description: 'slow = tranquille, fast = soutenu' }, target_weight: { type: 'NUMBER', description: 'kg' }, kcal: { type: 'NUMBER', description: 'calories/jour, seulement s\'il demande un chiffre précis ou si le rythme soutenu ne suffit pas' }, prot: { type: 'NUMBER' }, carb: { type: 'NUMBER' }, fat: { type: 'NUMBER' }, reason: { type: 'STRING', description: 'phrase courte qui explique le changement' } } } },
  { name: 'log_workout', description: 'Note une séance de sport. En musculation, avec le détail des séries (charge × répétitions).', parameters: { type: 'OBJECT', properties: {
    date: { type: 'STRING', description: 'YYYY-MM-DD, aujourd\'hui par défaut' },
    activity: { type: 'STRING', enum: ['muscu', 'run', 'walk', 'bike', 'swim', 'hiit', 'team', 'racket', 'combat', 'yoga', 'dance', 'other'] },
    minutes: { type: 'NUMBER', description: 'durée totale, si connue' },
    level: { type: 'STRING', enum: ['easy', 'medium', 'hard'], description: 'intensité ressentie' },
    distance_km: { type: 'NUMBER' },
    name: { type: 'STRING', description: 'nom court de la séance (push, jambes…), facultatif' },
    note: { type: 'STRING' },
    exercises: { type: 'ARRAY', description: 'musculation : les exercices dans l\'ordre', items: { type: 'OBJECT', properties: {
      name: { type: 'STRING' },
      muscle: { type: 'STRING', enum: ['pecs', 'dos', 'epaules', 'biceps', 'triceps', 'quadri', 'ischios', 'fessiers', 'mollets', 'abdos'] },
      sets: { type: 'ARRAY', items: { type: 'OBJECT', properties: { kg: { type: 'NUMBER' }, reps: { type: 'NUMBER' } }, required: ['reps'] } },
    }, required: ['name', 'sets'] } },
  }, required: ['activity'] } },
  { name: 'create_recipe', description: 'Crée une recette enregistrée', parameters: { type: 'OBJECT', properties: { name: { type: 'STRING' }, portions: { type: 'NUMBER' }, ingredients: ITEMS, preparation: { type: 'STRING', description: 'étapes de préparation' }, photo_query: { type: 'STRING', description: 'mots-clés EN ANGLAIS pour trouver une photo du plat, 2 à 4 mots (ex : "chicken rice bowl")' } }, required: ['name', 'portions', 'ingredients'] } },
] }];

// Les noms de modèles changent : on essaie dans l'ordre, et on retient celui qui marche
const CANDIDATES = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-lite-latest'];

async function listModels(key) {
  try {
    const r = await gfetch(key, `${GAPI}/models?pageSize=200`);
    if (!r.ok) return [];
    const d = await r.json();
    return (d.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => m.name.replace('models/', ''))
      .filter((n) => /flash/.test(n) && !/(image|tts|audio|live|embedding)/.test(n));
  } catch { return []; }
}

// Appel Google : clé dans l'en-tête, et si le navigateur bloque, clé dans l'adresse (?key=)
async function gfetch(key, url, opts = {}) {
  try {
    return await fetch(url, { ...opts, headers: { ...(opts.headers || {}), 'x-goog-api-key': key } });
  } catch (e) {
    const sep = url.includes('?') ? '&' : '?';
    return fetch(`${url}${sep}key=${encodeURIComponent(key)}`, opts);
  }
}

async function googleError(r) {
  let msg = '';
  try { msg = (await r.json())?.error?.message || ''; } catch {}
  const e = new Error(msg || 'gemini ' + r.status);
  e.status = r.status;
  e.detail = msg; e.who = 'Google';
  if (r.status === 429 || /quota|rate/i.test(msg)) e.quota = true;
  else if (r.status === 401 || r.status === 403 || /api key|API_KEY|permission|unauthenticated/i.test(msg)) e.badKey = true;
  return e;
}

async function askGemini(key, history, context) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: `${SYSTEM}\n\n--- Contexte utilisateur ---\n${context}` }] },
    contents: history.slice(-12).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.text || 'Photo' }, ...(m.image ? [{ inlineData: { mimeType: 'image/jpeg', data: m.image.split(',')[1] } }] : [])],
    })),
    tools: TOOLS,
    generationConfig: { temperature: 0.6, maxOutputTokens: 1200 },
  });
  let saved = null;
  try { saved = localStorage.getItem(GMODEL); } catch {}
  const tried = new Set();
  const queue = [...(saved ? [saved] : []), ...CANDIDATES];
  let lastErr = null, listed = false;
  while (queue.length) {
    const model = queue.shift();
    if (tried.has(model)) continue;
    tried.add(model);
    const r = await gfetch(key, `${GAPI}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
    });
    if (r.ok) {
      try { localStorage.setItem(GMODEL, model); } catch {}
      const d = await r.json();
      const parts = d.candidates?.[0]?.content?.parts || [];
      const text = parts.map((p) => p.text || '').join('').trim().replace(/\*\*(.+?)\*\*/g, '$1');
      const calls = parts.filter((p) => p.functionCall).map((p) => ({ name: p.functionCall.name, args: p.functionCall.args || {} }));
      return { text: text || (calls.length ? '' : '…'), calls };
    }
    lastErr = await googleError(r);
    if (lastErr.badKey || lastErr.quota) throw lastErr;
    // modèle introuvable : on demande la liste à Google une fois
    if (!listed && (r.status === 404 || r.status === 400)) { listed = true; queue.push(...(await listModels(key))); }
  }
  throw lastErr || new Error('gemini');
}

// Génère une photo du plat avec Gemini (si ta clé y a droit). Renvoie une data URL ou lance une erreur.
const IMAGE_MODELS = ['gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation'];
export async function generateDishImage(prompt) {
  const key = getGeminiKey();
  if (!key) throw new Error('pas de clé');
  let last;
  for (const m of IMAGE_MODELS) {
    try {
      const r = await gfetch(key, `${GAPI}/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }),
      });
      if (!r.ok) { last = new Error('image ' + r.status); continue; }
      const j = await r.json();
      const part = (j.candidates?.[0]?.content?.parts || []).find((x) => x.inlineData?.data);
      if (part) return `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`;
      last = new Error('pas d\'image');
    } catch (e) { last = e; }
  }
  throw last || new Error('image');
}

const ASKERS = { gemini: (k, h, c) => askGemini(k, h, c), claude: (k, h, c) => askClaude(k, h, c), openai: (k, h, c) => askOpenAI(k, h, c) };

export async function testKey(prov, key) {
  const reply = await ASKERS[prov](cleanKey(key), [{ role: 'user', text: 'Réponds juste : ok' }], '');
  return !!reply;
}
export const testGeminiKey = (key) => testKey('gemini', key);

export const isOnline = () => !!AI_ENDPOINT || Object.keys(PROVIDERS).some((p) => getKey(p));

// Lit une photo d'étiquette nutritionnelle : renvoie les arguments de create_food (valeurs pour 100 g)
export async function readLabel(image, code = '') {
  if (!Object.keys(PROVIDERS).some((p) => getKey(p))) { const e = new Error('nokey'); e.noKey = true; throw e; }
  const reply = await ask([{ role: 'user', image, text: `Voilà la photo de l'étiquette nutritionnelle d'un produit${code ? ` (code-barres ${code})` : ''}. Lis les valeurs POUR 100 g et utilise create_food. Si le tableau est illisible ou absent, dis-le en une phrase sans utiliser d'outil.` }]);
  const call = reply.calls?.find((c) => c.name === 'create_food');
  if (!call) { const e = new Error('unreadable'); e.unreadable = true; throw e; }
  return { barcode: code, ...call.args };
}

export async function ask(history) {
  const context = buildContext();
  const prov = getProvider();
  const key = getKey(prov);
  if (key) return ASKERS[prov](key, history, context);
  if (!AI_ENDPOINT) return { text: offlineReply(), calls: [] };
  const r = await fetch(AI_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ context, messages: history.map(({ role, text }) => ({ role, content: text })) }),
  });
  if (!r.ok) throw new Error('ia ' + r.status);
  const d = await r.json();
  return { text: d.reply || '…', calls: [] };
}

/* ---------- Claude et ChatGPT ---------- */
// Les outils sont écrits au format Gemini (types en majuscules) : on les traduit en JSON Schema standard
const toSchema = (x) => {
  if (Array.isArray(x)) return x.map(toSchema);
  if (!x || typeof x !== 'object') return x;
  const o = {};
  for (const [k, v] of Object.entries(x)) o[k] = k === 'type' && typeof v === 'string' ? v.toLowerCase() : toSchema(v);
  return o;
};
const FUNCS = () => TOOLS[0].functionDeclarations.map((f) => ({ name: f.name, description: f.description, parameters: toSchema(f.parameters || { type: 'OBJECT', properties: {} }) }));
const tidy = (t) => String(t || '').trim().replace(/\*\*(.+?)\*\*/g, '$1');
const sysText = (context) => context ? `${SYSTEM}\n\n--- Contexte utilisateur ---\n${context}` : SYSTEM;

async function apiError(r, who) {
  let msg = '';
  try { const j = await r.json(); msg = j?.error?.message || j?.message || ''; } catch {}
  const e = new Error(msg || `${who} ${r.status}`);
  e.status = r.status; e.detail = msg; e.who = who;
  if (r.status === 429 || /quota|rate.?limit|insufficient|credit balance|billing/i.test(msg)) e.quota = true;
  else if (r.status === 401 || r.status === 403 || /api.?key|auth/i.test(msg)) e.badKey = true;
  return e;
}

// Essaie une liste de modèles ; si aucun n'existe, demande la liste au fournisseur
async function tryModels(storeKey, candidates, call, list) {
  const saved = ls.get(storeKey);
  const queue = [...(saved ? [saved] : []), ...candidates];
  const tried = new Set();
  let last = null, listed = false;
  while (queue.length) {
    const m = queue.shift();
    if (tried.has(m)) continue;
    tried.add(m);
    const r = await call(m);
    if (r.ok) { ls.set(storeKey, m); return r; }
    last = r;
    if (r.status === 401 || r.status === 403 || r.status === 429) break;
    if (!listed && (r.status === 404 || r.status === 400)) { listed = true; try { queue.push(...(await list())); } catch {} }
  }
  return last;
}

// Anthropic accepte les appels depuis le navigateur avec cet en-tête
const CLAUDE_MODELS = ['claude-haiku-4-5', 'claude-sonnet-4-5', 'claude-3-5-haiku-latest'];
async function askClaude(key, history, context) {
  const headers = { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
  // Claude veut des tours user / assistant qui alternent, en commençant par user
  const messages = [];
  for (const m of history.slice(-12)) {
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    const content = [
      ...(m.image ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: m.image.split(',')[1] } }] : []),
      { type: 'text', text: m.text || 'Photo' },
    ];
    const prev = messages[messages.length - 1];
    if (prev && prev.role === role) prev.content.push(...content);
    else messages.push({ role, content });
  }
  while (messages[0]?.role === 'assistant') messages.shift();
  const tools = FUNCS().map((f) => ({ name: f.name, description: f.description, input_schema: f.parameters }));
  const r = await tryModels('qal:claude-model', CLAUDE_MODELS,
    (model) => fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify({ model, max_tokens: 1200, system: sysText(context), messages, tools }) }),
    async () => {
      const l = await fetch('https://api.anthropic.com/v1/models', { headers });
      const d = await l.json();
      return (d.data || []).map((x) => x.id).sort((a, b) => /haiku/.test(b) - /haiku/.test(a));
    });
  if (!r.ok) throw await apiError(r, 'Anthropic');
  const d = await r.json();
  const text = tidy((d.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''));
  const calls = (d.content || []).filter((b) => b.type === 'tool_use').map((b) => ({ name: b.name, args: b.input || {} }));
  return { text: text || (calls.length ? '' : '…'), calls };
}

const OPENAI_MODELS = ['gpt-4.1-mini', 'gpt-4o-mini', 'gpt-5-mini'];
async function askOpenAI(key, history, context) {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` };
  const messages = [{ role: 'system', content: sysText(context) }, ...history.slice(-12).map((m) => m.role === 'assistant'
    ? { role: 'assistant', content: m.text || '…' }
    : { role: 'user', content: [{ type: 'text', text: m.text || 'Photo' }, ...(m.image ? [{ type: 'image_url', image_url: { url: m.image } }] : [])] })];
  const tools = FUNCS().map((f) => ({ type: 'function', function: f }));
  const r = await tryModels('qal:openai-model', OPENAI_MODELS,
    (model) => fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers, body: JSON.stringify({ model, messages, tools, max_completion_tokens: 1500 }) }),
    async () => {
      const l = await fetch('https://api.openai.com/v1/models', { headers });
      const d = await l.json();
      return (d.data || []).map((x) => x.id).filter((id) => /^gpt-/.test(id) && /mini/.test(id) && !/(audio|realtime|search|transcribe|tts)/.test(id));
    });
  if (!r.ok) throw await apiError(r, 'OpenAI');
  const d = await r.json();
  const msg = d.choices?.[0]?.message || {};
  const calls = (msg.tool_calls || []).filter((c) => c.function).map((c) => { let args = {}; try { args = JSON.parse(c.function.arguments || '{}'); } catch {} return { name: c.function.name, args }; });
  const text = tidy(msg.content);
  return { text: text || (calls.length ? '' : '…'), calls };
}

// Sans IA branchée : un résumé utile de la journée
function offlineReply() {
  const st = getState();
  const g = goalsFor(dateStr());
  const { t } = totals(entriesFor(dateStr()));
  const left = Math.round(g.kcal - t.kcal);
  const pLeft = Math.round(g.prot - t.prot);
  return `L'IA n'est pas encore branchée : ajoute une clé IA (Gemini est gratuit) dans Options → IA ✦ En attendant, voilà ta journée : ${left >= 0 ? `il te reste ${fmt(left)} kcal` : `tu es ${fmt(-left)} kcal au-dessus`}, et ${pLeft > 0 ? `${fmt(pLeft)} g de protéines à aller chercher` : 'ton objectif de protéines est atteint'}.`;
}
