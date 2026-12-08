// Écran principal : le journal du jour
import { esc, icons, dayLabel, addDays, dateStr, plain, toast, $ } from '../ui.js';
import * as drive from '../drive.js';
import { MEALS, mealLabel, entriesFor, getState } from '../store.js';
import { goalsFor, periodStats, protPerKg, protTarget } from '../goals.js';
import { openWeekSheet } from '../week.js';
import { totals, scale, fmt } from '../nutrition.js';
import { starPath, burst } from '../fx.js';

const STAR = starPath(1, 0.4);
const HALO = starPath(1, 0.3);

export function renderToday(root, ui, nav) {
  const st = getState();
  const g = goalsFor(ui.date);
  const entries = entriesFor(ui.date);
  const { t, known, count } = totals(entries);
  const left = Math.round(g.kcal - t.kcal);
  const pct = Math.min(1, t.kcal / g.kcal);
  const over = left < 0;
  const isToday = ui.date === dateStr();
  const maxDay = addDays(dateStr(), 60); // on peut prévoir ses repas jusqu'à 2 mois à l'avance

  const macro = (k, cls, label) => {
    const p = g[k] ? t[k] / g[k] : 0;
    return `<div class="macro"><div class="name">${label}</div><div class="val">${fmt(t[k])}<small> / ${fmt(g[k])} g</small></div><div class="bar-track"><div class="bar-fill ${cls} ${p > 1.08 ? 'over' : ''}" style="width:${Math.min(100, p * 100)}%"></div></div></div>`;
  };

  // repas supprimés des options mais qui ont encore des aliments ce jour-là
  const orphans = [...new Set(entries.filter((e) => !MEALS.some((m) => m.id === e.meal)).map((e) => e.meal))];
  const slots = [...MEALS, ...orphans.map((id) => ({ id, label: mealLabel(id), orphan: true }))];
  const meals = slots.map((m) => {
    const items = entries.filter((e) => e.meal === m.id);
    const kcal = items.reduce((s, e) => s + (scale(e.per100, e.grams).kcal || 0), 0);
    return `
      <div class="card meal section">
        <div class="meal-head">
          <div><div class="meal-title">${plain(m.label)}</div>${items.length ? `<div class="meal-kcal">${fmt(kcal)} kcal</div>` : ''}</div>
          ${m.orphan ? '' : `<button class="add-pill" data-add="${m.id}">${icons.plus.replace('<svg', '<svg width="14" height="14"')} ajouter</button>`}
        </div>
        ${items.length ? items.map((e) => {
          const v = scale(e.per100, e.grams);
          return `<button class="item" data-entry="${e.id}">
            ${e.img ? `<img class="thumb" src="${esc(e.img)}" alt="" loading="lazy" />` : `<span class="thumb">✦</span>`}
            <span class="grow"><div class="t">${esc(e.name)}</div><div class="s">${fmt(e.grams)} g${e.brand ? ' · ' + esc(e.brand) : ''} · P ${fmt(v.prot)} · G ${fmt(v.carb)} · L ${fmt(v.fat)}</div></span>
            <span class="k">${fmt(v.kcal)}</span>
          </button>`;
        }).join('') : `<div class="empty-meal">Rien pour l'instant.</div>`}
      </div>`;
  }).join('');

  root.innerHTML = `
    <header class="topbar">
      <div class="logo">qal ${'<span class="star">✦</span>'}</div>
      <div class="daynav">
        <button id="d-prev" aria-label="Jour précédent">${icons.back}</button>
        <button class="label" id="d-label" ${isToday ? '' : 'title="revenir à aujourd\'hui"'}>${dayLabel(ui.date)}${ui.date > dateStr() ? ' <small class="future">prévu</small>' : ''}</button>
        <button id="d-next" aria-label="Jour suivant" ${ui.date >= maxDay ? 'disabled' : ''}>${icons.next}</button>
      </div>
      <button class="icon-btn" id="go-settings" aria-label="Options">${icons.gear}</button>
    </header>

    ${syncPill()}

    <section class="hero-star section ${over ? 'over' : ''}" aria-label="${fmt(Math.abs(left))} kcal ${over ? 'au-dessus de ton objectif' : 'restantes'}">
      <div class="star-wrap">
        <svg class="halo" viewBox="-1 -1 2 2" aria-hidden="true"><path d="${HALO}"/></svg>
        <svg class="star" viewBox="-1.02 -1.02 2.04 2.04" aria-hidden="true">
          <defs>
            <clipPath id="star-clip"><path d="${STAR}"/></clipPath>
            <clipPath id="fill-clip"><path class="fill-mask" d="${STAR}" transform="scale(0)"/></clipPath>
          </defs>
          <path class="star-track" d="${STAR}"/>
          <path class="star-fill" d="${STAR}" transform="scale(0)"/>

        </svg>
      </div>
      <div class="star-big">${fmt(Math.abs(left))}</div>
      <div class="star-label">${over ? 'kcal au-dessus de ton objectif' : 'kcal restantes'}</div>
      <div class="star-stats">
        <div><b>${fmt(t.kcal)}</b><span>mangées</span></div>
        <div><b>${fmt(g.kcal)}</b><span>${g.adj ? (g.training ? `objectif · séance +${fmt(g.adj)}` : `objectif · repos ${fmt(g.adj)}`) : 'objectif'}</span></div>
        <div><b>${fmt(t.fiber)}<small> / ${fmt(g.fiber || 30)} g</small></b><span>fibres</span></div>
      </div>
    </section>

    <div class="macros">
      ${macro('prot', '', 'protéines')}
      ${macro('carb', 'carb', 'glucides')}
      ${macro('fat', 'fat', 'lipides')}
    </div>

    ${weekCard()}

    <button class="micros-link" id="go-micros"><span>vitamines et minéraux</span>${icons.next.replace('<svg', '<svg width="16" height="16"')}</button>

    ${meals}

`;

  animateFill(root, ui, pct, over);

  $('#d-prev', root).onclick = () => { ui.date = addDays(ui.date, -1); nav.render(); };
  $('#d-next', root).onclick = () => { if (ui.date < maxDay) { ui.date = addDays(ui.date, 1); nav.render(); } };
  $('#d-label', root).onclick = () => { if (!isToday) { ui.date = dateStr(); nav.render(); } };
  $('#go-settings', root).onclick = () => nav.go('#/settings');
  $('#go-micros', root).onclick = () => nav.go('#/micros');
  $('#go-week', root)?.addEventListener('click', () => openWeekSheet(nav));
  $('#sync-now', root)?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (b.disabled) return;
    b.disabled = true; b.classList.add('busy'); b.querySelector('span').textContent = 'synchronisation…';
    try { await drive.syncNow(); toast('synchronisé ✦'); }
    catch (err) { console.warn(err); toast(err.auth || /popup|access_denied/.test(err.message) ? 'connexion Google annulée' : 'synchro impossible (connexion ?)'); }
    nav.render();
  });
  root.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => nav.openAdd(b.dataset.add, 'search')));
  root.querySelectorAll('[data-entry]').forEach((b) => (b.onclick = () => nav.editEntry(b.dataset.entry)));
}

// Les 7 derniers jours (sans aujourd'hui, pas encore fini) : de quoi voir si ça avance
function weekCard() {
  const s = periodStats(dateStr(), 7);
  if (!s.days && !s.sessions) return '';
  const pk = s.prot != null ? protPerKg(s.prot) : null;
  const [lo] = protTarget();
  const diff = s.kcal != null && s.goal ? s.kcal - s.goal : null;
  return `<button class="card week-card" id="go-week">
    <div class="wk-head"><span>7 derniers jours</span>${icons.next.replace('<svg', '<svg width="16" height="16"')}</div>
    <div class="wk-grid">
      <div><b>${s.kcal != null ? fmt(s.kcal) : '–'}</b><span>kcal / jour${diff != null ? ` · <i class="${Math.abs(diff) <= s.goal * 0.05 ? 'ok' : ''}">${diff > 0 ? '+' : ''}${fmt(diff)}</i>` : ''}</span></div>
      <div><b>${s.prot != null ? fmt(s.prot) + ' g' : '–'}</b><span>protéines${pk ? ` · <i class="${pk >= lo ? 'ok' : ''}">${fmt(pk, 1)} g/kg</i>` : ''}</span></div>
      <div><b>${s.sessions}</b><span>séance${s.sessions > 1 ? 's' : ''}</span></div>
      <div><b>${s.weightDiff != null ? (s.weightDiff > 0 ? '+' : '') + fmt(s.weightDiff, 1) + ' kg' : s.weight ? fmt(s.weight, 1) + ' kg' : '–'}</b><span>${s.weightDiff != null ? 'poids (tendance)' : 'poids'}</span></div>
    </div>
    <div class="wk-foot">${s.days} jour${s.days > 1 ? 's' : ''} noté${s.days > 1 ? 's' : ''} sur 7</div>
  </button>`;
}

// Pastille de synchro Google Drive : l'état, et un tap pour synchroniser maintenant.
// Le jeton Google ne dure qu'1 h : passé ce délai la synchro auto s'arrête jusqu'au prochain tap.
function syncPill() {
  if (!drive.isConnected()) return '';
  const paused = !drive.hasValidToken();
  const last = getState().meta.lastSync;
  const when = last ? (dateStr(new Date(last)) === dateStr() ? '' : dayLabel(dateStr(new Date(last))) + ' ') + new Date(last).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
  const txt = paused ? 'synchro en pause · synchroniser maintenant' : `synchronisé${when ? ' · ' + when : ''}`;
  return `<div class="sync-row"><button class="sync-pill ${paused ? 'paused' : ''}" id="sync-now" aria-label="Synchroniser maintenant avec Google Drive">${icons.cloud.replace('<svg', '<svg width="15" height="15"')}<span>${txt}</span></button></div>`;
}

// L'étoile se remplit depuis son niveau précédent ; gerbe d'étoiles après un ajout
function animateFill(root, ui, pct, over) {
  const rects = root.querySelectorAll('.star-fill, .fill-mask');
  const key = ui.date;
  const from = ui.fillFrom?.date === key ? ui.fillFrom.pct : 0;
  ui.fillFrom = { date: key, pct };
  // l'étoile rouge grandit depuis le centre (surface proportionnelle aux calories)
  const set = (p) => rects.forEach((r) => r.setAttribute('transform', `scale(${Math.sqrt(Math.max(0, p)).toFixed(4)})`));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || Math.abs(pct - from) < 0.001) { set(pct); return; }
  set(from);
  const t0 = performance.now(), D = from === 0 ? 1100 : 900;
  const ease = (x) => 1 - Math.pow(1 - x, 4);
  const step = (now) => {
    const k = Math.min(1, (now - t0) / D);
    set(from + (pct - from) * ease(k));
    if (k < 1) requestAnimationFrame(step);
    else if (ui.justAdded) {
      ui.justAdded = false;
      const b = root.querySelector('.star-wrap')?.getBoundingClientRect();
      if (b && !over) burst(b.left + b.width / 2, b.top + b.height / 2, 10);
    }
  };
  requestAnimationFrame(step);
}
