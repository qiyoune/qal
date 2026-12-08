// qal ✦ — point d'entrée : navigation entre les écrans
import { $, dateStr, mealForNow, sparkles, splash, closeSheet, sheetOpen, toast } from './ui.js';
import { getState, subscribe, storageFull } from './store.js';
import { renderToday } from './views/today.js';
import { renderAdd, stopScanner } from './views/add.js';
import { renderProfile } from './views/profile.js';
import { renderMicros } from './views/micros.js';
import { renderRecipes, renderRecipeEditor } from './views/recipes.js';
import { renderChat } from './views/chat.js';
import { renderTraining } from './views/training.js';
import { renderSession } from './views/session.js';
import { renderExercise } from './views/exercise.js';
import { renderSettings } from './views/settings.js';
import { startOnboarding, renderOnboarding } from './views/onboarding.js';
import { openFoodSheet } from './sheets.js';
import { loadCiqual } from './foods.js';
import * as drive from './drive.js';
import { applyPeriod, bigStars, getThemePref, setThemePref } from './fx.js';
import { applyProvider } from './ai.js';

const root = $('#app');
const ui = {
  date: dateStr(),
  addMeal: mealForNow(),
  addTab: 'search',
  query: '',
  showMicros: false,
};

const route = () => (location.hash || '#/').split('?')[0];

const nav = {
  go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  },
  render,
  openAdd(meal, tab) {
    ui.addMeal = meal || (mealForNow());
    ui.addTab = tab || 'search';
    ui.query = '';
    nav.go('#/add');
  },
  editEntry(id) {
    const e = getState().entries[id];
    if (!e || e.deleted) return;
    openFoodSheet({ food: e, grams: e.grams, meal: e.meal, date: e.date, entryId: id, onDone: () => { ui.justAdded = !getState().entries[id]?.deleted; render(); } });
  },
};

function render() {
  const r = route();
  if (r !== '#/add') stopScanner();
  if (sheetOpen()) closeSheet({ silent: true });

  if (!getState().profile && r !== '#/onboarding') { location.replace('#/onboarding'); return; }
  if (r === '#/onboarding') {
    startOnboarding();
    renderOnboarding(root, (finished) => nav.go('#/'));
  } else if (r === '#/add') renderAdd(root, ui, nav);
  else if (r === '#/profile') renderProfile(root, ui, nav);
  else if (r === '#/micros') renderMicros(root, ui, nav);
  else if (r === '#/recipes') renderRecipes(root, ui, nav);
  else if (r === '#/recipe') renderRecipeEditor(root, ui, nav);
  else if (r === '#/chat') renderChat(root, ui, nav);
  else if (r === '#/training') renderTraining(root, ui, nav);
  else if (r === '#/session') renderSession(root, ui, nav);
  else if (r === '#/exercise') renderExercise(root, ui, nav);
  else if (r === '#/settings') renderSettings(root, ui, nav);
  else renderToday(root, ui, nav);
  renderTabbar(r);
}

/* ---------- Barre d'onglets ---------- */
const TABS = [
  { hash: '#/', label: 'journal', icon: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>' },
  { hash: '#/recipes', label: 'recettes', icon: '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M8 7c0-1.5 1-2 1-3M12 7c0-1.5 1-2 1-3M16 7c0-1.5 1-2 1-3"/>' },
  { hash: '#/chat', label: 'ia', center: true },
  { hash: '#/training', label: 'entraînement', icon: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>' },
  { hash: '#/profile', label: 'profil', icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>' },
];
function renderTabbar(r) {
  let bar = document.getElementById('tabbar');
  if (!bar) {
    bar = document.createElement('nav');
    bar.id = 'tabbar';
    bar.setAttribute('aria-label', 'Navigation');
    bar.innerHTML = TABS.map((t) => t.center
      ? `<a href="${t.hash}" class="tab-ai" aria-label="Parler à l'IA"><span class="tab-ai-star">✦</span></a>`
      : `<a href="${t.hash}" class="tab-item" data-hash="${t.hash}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${t.icon}</svg><span>${t.label}</span></a>`).join('');
    document.body.appendChild(bar);
  }
  const route = r === '' ? '#/' : r;
  bar.hidden = route === '#/onboarding'; // la barre est partout sauf pendant le questionnaire
  document.body.classList.toggle('has-tabbar', !bar.hidden);
  document.body.classList.toggle('page-chat', route === '#/chat');
  // les micros et les recettes ouvertes depuis la liste restent rattachées à leur onglet
  const tab = { '#/micros': '#/', '#/recipe': '#/recipes', '#/session': '#/training', '#/exercise': '#/training' }[route] || route;
  bar.querySelectorAll('.tab-item').forEach((a) => a.classList.toggle('on', a.dataset.hash === tab));
  bar.querySelector('.tab-ai')?.classList.toggle('on', route === '#/chat');
}

// Clavier ouvert (champ texte actif) : on cache la barre pour laisser la place
document.addEventListener('focusin', (e) => { if (e.target.matches('textarea, input[type="text"], input[type="search"], input:not([type])')) document.body.classList.add('typing'); });
document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement?.matches('textarea, input')) document.body.classList.remove('typing'); }, 50));

// Changement d'écran : instantané, sans animation
window.addEventListener('hashchange', () => {
  stopScanner();
  render();
  window.scrollTo(0, 0);
});

// Réglages choisis sur un autre appareil (thème, IA utilisée) : on les applique ici aussi
function applyPrefs() {
  const p = getState().prefs;
  if (!p) return;
  if (p.theme && p.theme !== getThemePref()) setThemePref(p.theme);
  if (p.aiProvider) applyProvider(p.aiProvider);
}

// Re-dessine l'écran quand la synchro apporte du nouveau ; envoie chaque modif locale sur le Drive
const LIVE = ['#/', '', '#/recipes', '#/micros', '#/training', '#/exercise']; // écrans sans saisie en cours : on peut les redessiner
let warnedFull = false;
subscribe(({ fromSync }) => {
  if (fromSync) {
    applyPrefs();
    if (LIVE.includes(route()) && !sheetOpen()) render();
  } else drive.scheduleSync();
  if (storageFull() && !warnedFull) { warnedFull = true; toast('stockage du téléphone plein : synchronise pour ne rien perdre'); }
});

drive.onAutoSync((err) => {
  if (!err?.auth) return;
  toast('synchro en pause : touche la pastille pour reconnecter Google');
  if ((route() === '#/' || route() === '') && !sheetOpen()) render(); // la pastille passe en « pause »
});

// Revenir sur l'appli : nouveau jour + synchro
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const today = dateStr();
    if (ui.lastSeenDay && ui.lastSeenDay !== today && ui.date === ui.lastSeenDay) { ui.date = today; if (route() === '#/') render(); }
    ui.lastSeenDay = today;
    applyPeriod();
    drive.pull();
  } else {
    stopScanner();
    drive.flush(); // on quitte l'appli : on envoie tout de suite ce qui attendait
  }
});
ui.lastSeenDay = dateStr();

/* ---------- Démarrage ---------- */
applyPeriod();
setInterval(applyPeriod, 60_000);
sparkles();
bigStars();
// rouvert sur le questionnaire alors que le profil est déjà fait : on va au journal
if (getState().profile && route() === '#/onboarding') location.replace('#/');
render();
splash();
loadCiqual().catch(() => {});
// demande au navigateur de ne pas vider nos données tout seul quand il manque de place
navigator.storage?.persist?.().catch(() => {});
drive.pull();
// Appli ouverte : on regarde chaque minute s'il y a du nouveau venant d'un autre appareil
setInterval(() => { if (document.visibilityState === 'visible') drive.pull(); }, 60_000);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // Nouvelle version en ligne → on recharge une fois pour l'afficher tout de suite
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  // Au démarrage, les fichiers viennent déjà du réseau (donc à jour) : pas besoin de recharger.
  // Si une version arrive pendant que l'appli est ouverte, on recharge en douce quand tu la quittes.
  const startedAt = performance.now();
  let pending = false;
  const doReload = () => { if (reloaded) return; reloaded = true; location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    if (performance.now() - startedAt < 20000) return;
    if (document.visibilityState === 'hidden') doReload(); else pending = true;
  });
  document.addEventListener('visibilitychange', () => { if (pending && document.visibilityState === 'hidden') doReload(); });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}
