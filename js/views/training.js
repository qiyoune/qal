// Onglet Entraînement : séances de muscu détaillées (suivi de charge) et autres sports
import { esc, icons, num, toast, dateStr, dayLabel, addDays, parseDate, openSheet, closeSheet, askConfirm, plain, $ } from '../ui.js';
import { getState, listWorkouts, saveWorkout, deleteWorkout, listRoutines, saveRoutine, deleteRoutine } from '../store.js';
import { fmt } from '../nutrition.js';
import { ACTIVITIES, LEVELS, activity, levelLabel, estimateKcal, kcalOf } from '../training/activities.js';
import { MUSCLES, getExercise, exName, history, records, sessionStats, weeklySets, usedExercises, kgf, setTxt } from '../training/lifts.js';
import { openExercisePicker } from '../training/picker.js';
import { getDraft, startSession, editSession } from './session.js';

export { ACTIVITIES, estimateKcal }; // utilisés par l'IA

const monday = (d) => addDays(d, -((parseDate(d).getDay() + 6) % 7));
// Repère courant : 10 à 20 séries effectives par muscle et par semaine pour progresser
const SETS_LO = 10, SETS_HI = 20;

export function renderTraining(root, ui, nav) {
  const all = listWorkouts();
  const today = dateStr();
  const mon = monday(today);
  const week = all.filter((w) => w.date >= mon && w.date <= today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
  const done = new Set(week.map((w) => w.date));
  const draft = getDraft();
  const routines = listRoutines();
  const vol = weeklySets(7);
  const hasLifts = all.some((w) => (w.lifts || []).length);
  const weekTonnage = week.reduce((s, w) => s + sessionStats(w).volume, 0);

  // semaines d'affilée avec au moins une séance
  let streak = 0;
  for (let m = done.size ? mon : addDays(mon, -7); ; m = addDays(m, -7)) {
    if (all.some((w) => w.date >= m && w.date <= addDays(m, 6))) streak++; else break;
    if (streak > 520) break;
  }

  // records des 30 derniers jours
  const since = addDays(today, -30);
  const recent = [];
  for (const id of usedExercises()) {
    const h = history(id);
    const r = records(id, h).e1rm;
    // un record compte s'il bat une séance précédente (pas la toute première fois)
    if (r && r.date >= since && r.date > h[0].date) recent.push({ id, r });
  }

  const lifts = usedExercises().slice(0, 8).map((id) => {
    const h = history(id);
    const last = h[h.length - 1];
    const prev = h[h.length - 2];
    const trend = prev ? last.e1rm - prev.e1rm : 0;
    return { id, last, trend };
  });

  const recentW = all.filter((w) => w.date >= addDays(today, -60));
  const byDay = [];
  for (const w of recentW) {
    const g = byDay[byDay.length - 1];
    if (g && g.date === w.date) g.items.push(w); else byDay.push({ date: w.date, items: [w] });
  }
  const freq = getState().profile?.trainFreq;

  root.innerHTML = `
    <header class="topbar">
      <span style="width:42px"></span>
      <div class="head" style="font-size:26px">${plain('entraînement')} <span class="star">✦</span></div>
      <button class="icon-btn" id="t-other" aria-label="Noter un autre sport">${icons.plus}</button>
    </header>

    ${draft && !draft.editing ? `<button class="card section t-live" id="t-resume">
      <span class="t-live-dot"></span><span class="grow"><b>séance en cours</b><span>${esc(draft.name || 'musculation')} · ${draft.lifts.length} exercice${draft.lifts.length > 1 ? 's' : ''} · depuis ${fmt(Math.round((Date.now() - draft.startedAt) / 60000))} min</span></span>${icons.next}</button>` : ''}

    <div class="card section t-week">
      <div class="t-week-head"><span class="w-label">cette semaine</span>${streak > 1 ? `<span class="t-streak">🔥 ${streak} semaines d'affilée</span>` : ''}</div>
      <div class="t-days">${days.map((d, i) => `<div class="t-day ${done.has(d) ? 'on' : ''} ${d === today ? 'today' : ''} ${d > today ? 'future' : ''}">
        <span class="t-dot">${done.has(d) ? '✦' : ''}</span><span>${'lmmjvsd'[i]}</span></div>`).join('')}</div>
      <div class="star-stats t-stats">
        <div><b>${week.length}</b><span>séance${week.length > 1 ? 's' : ''}</span></div>
        <div><b>${weekTonnage ? fmt(weekTonnage / 1000, 1) + ' t' : fmt(week.reduce((s, w) => s + (+w.minutes || 0), 0))}</b><span>${weekTonnage ? 'soulevées' : 'minutes'}</span></div>
        <div><b>${fmt(week.reduce((s, w) => s + kcalOf(w), 0))}</b><span>kcal dépensées</span></div>
      </div>
    </div>

    ${draft && !draft.editing ? '' : `<button class="btn btn-primary section" id="t-start" style="width:100%">🏋️ commencer une séance de muscu</button>`}
    <div class="chips section t-routines">
      ${routines.map((r) => `<button class="chip" data-routine="${r.id}">▶ ${esc(r.name)}</button>`).join('')}
      <button class="chip" id="t-new-routine">+ routine</button>
      ${routines.length ? '<button class="chip" id="t-manage">gérer</button>' : ''}
      <button class="chip" id="t-other2">autre sport</button>
    </div>

    ${hasLifts ? `
    <div class="list-title section"><span>volume par muscle · 7 jours</span><span>séries</span></div>
    <div class="card section t-vol">
      ${MUSCLES.map(([m, l]) => {
        const n = vol[m] || 0;
        const st = n >= SETS_LO && n <= SETS_HI ? 'ok' : n > SETS_HI ? 'high' : '';
        return `<div class="vrow ${st}"><span class="vname">${esc(l)}</span><div class="vbar"><i style="width:${Math.min(100, (n / 25) * 100)}%"></i><b style="left:${(SETS_LO / 25) * 100}%;width:${((SETS_HI - SETS_LO) / 25) * 100}%"></b></div><span class="vn">${n}</span></div>`;
      }).join('')}
      <p class="small muted" style="margin:10px 0 0">La bande claire : 10 à 20 séries par muscle et par semaine, la zone où la plupart des gens progressent le mieux. Les échauffements ne comptent pas.</p>
    </div>

    ${recent.length ? `<div class="list-title section">records du mois</div>
    <div class="card" style="padding:4px 16px">${recent.slice(0, 5).map(({ id, r }) => `
      <button class="item" data-ex="${esc(id)}"><span class="thumb">🏆</span><span class="grow"><div class="t">${esc(exName(id))}</div><div class="s">${esc(setTxt(getExercise(id), r.top))} · ${esc(dayLabel(r.date))}</div></span><span class="k">${kgf(Math.round(r.e1rm * 10) / 10)}<small class="muted"> 1RM</small></span></button>`).join('')}</div>` : ''}

    <div class="list-title section"><span>mes exercices</span><button class="t-link" id="t-all-ex">tous</button></div>
    <div class="card" style="padding:4px 16px">${lifts.map(({ id, last, trend }) => `
      <button class="item" data-ex="${esc(id)}"><span class="grow"><div class="t">${esc(exName(id))}</div><div class="s">dernière : ${esc(setTxt(getExercise(id), last.top))} · ${esc(dayLabel(last.date))}</div></span>
      <span class="k t-trend ${trend > 0.05 ? 'up' : trend < -0.05 ? 'down' : ''}">${trend > 0.05 ? '↑' : trend < -0.05 ? '↓' : '='} ${kgf(Math.round(last.e1rm * 10) / 10)}</span></button>`).join('')}</div>` : `
    <div class="card section t-intro">
      <b>Suivi de charge</b>
      <p class="small" style="margin:6px 0 0">Note chaque série (charge × répétitions) : l'appli retient ce que tu as fait la dernière fois, te propose quoi viser aujourd'hui (une répétition de plus, ou plus lourd quand tu as atteint le haut de ta fourchette), et trace ta progression et tes records par exercice.</p>
    </div>`}

    ${byDay.length ? `<div class="list-title section">historique</div>` + byDay.map((g) => `
      <div class="t-daytitle">${esc(dayLabel(g.date))}</div>
      <div class="card" style="padding:4px 16px">${g.items.map((w) => {
        const a = activity(w.activity);
        const ls = (w.lifts || []).length ? sessionStats(w) : null;
        const sub = ls
          ? `${ls.exercises} exercice${ls.exercises > 1 ? 's' : ''} · ${ls.sets} séries${ls.volume ? ` · ${fmt(ls.volume / 1000, 1)} t` : ''} · ${fmt(w.minutes)} min`
          : `${fmt(w.minutes)} min${w.distance ? ` · ${kgf(w.distance)} km` : ''} · ${levelLabel(w.level)}${w.note ? ' · ' + esc(w.note) : ''}`;
        return `<button class="item" data-w="${w.id}">
          <span class="thumb">${a.em}</span>
          <span class="grow"><div class="t">${esc(w.name || a.label)}</div><div class="s">${sub}</div></span>
          <span class="k">${w.kcalManual ? '' : '~'}${fmt(kcalOf(w))} kcal</span>
        </button>`;
      }).join('')}</div>`).join('') : ''}

    <p class="coverage section">Calories dépensées : estimation selon l'activité, l'intensité, la durée et ton poids, sauf si tu entres celles de ta montre. ${freq != null ? 'Tes objectifs du jour comptent déjà ton sport habituel : ces calories ne s\'ajoutent pas à ce que tu peux manger.' : ''}</p>
  `;

  const other = () => openWorkoutSheet(null, () => nav.render());
  $('#t-other', root).onclick = other;
  $('#t-other2', root).onclick = other;
  $('#t-start', root)?.addEventListener('click', () => startSession(nav));
  $('#t-resume', root)?.addEventListener('click', () => nav.go('#/session'));
  root.querySelectorAll('[data-routine]').forEach((b) => (b.onclick = () => {
    if (getDraft() && !getDraft().editing) return nav.go('#/session');
    startSession(nav, { routine: listRoutines().find((r) => r.id === b.dataset.routine) });
  }));
  $('#t-new-routine', root).onclick = () => openRoutineSheet(null, () => nav.render());
  $('#t-manage', root)?.addEventListener('click', () => manageRoutines(() => nav.render()));
  root.querySelectorAll('[data-ex]').forEach((b) => (b.onclick = () => { ui.exerciseId = b.dataset.ex; nav.go('#/exercise'); }));
  $('#t-all-ex', root)?.addEventListener('click', () => openExercisePicker({ title: 'voir un exercice', onPick: (id) => { ui.exerciseId = id; nav.go('#/exercise'); } }));
  root.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => {
    const w = getState().workouts[b.dataset.w];
    if ((w.lifts || []).length) editSession(nav, w); else openWorkoutSheet(w, () => nav.render());
  }));
}

/* ---------- Routines ---------- */
function openRoutineSheet(existing, onDone) {
  const r = existing ? { ...existing, items: [...existing.items] } : { name: '', items: [] };
  const paint = () => {
    const sheet = openSheet(`
      <h2 style="font-family:var(--font);font-weight:800;text-transform:none;font-size:22px;margin:4px 0 12px">${existing ? 'modifier la routine' : 'nouvelle routine'}</h2>
      <div class="field"><label for="r-name">Nom</label><input class="input" id="r-name" maxlength="30" value="${esc(r.name)}" placeholder="push, pull, jambes, haut du corps…" /></div>
      <div class="list-title section">exercices</div>
      <div class="card" style="padding:4px 16px">${r.items.length ? r.items.map((id, i) => `
        <div class="item"><span class="grow"><div class="t">${esc(exName(id))}</div></span>
        ${i > 0 ? `<button class="icon-btn" data-up="${i}" aria-label="Monter" style="width:34px;height:34px">↑</button>` : ''}
        <button class="icon-btn" data-rm="${i}" aria-label="Retirer" style="width:34px;height:34px">${icons.close}</button></div>`).join('') : '<p class="small muted" style="margin:14px 0">Aucun exercice pour l\'instant.</p>'}</div>
      <button class="btn btn-outline section" id="r-add" style="width:100%">${icons.plus.replace('<svg', '<svg width="18" height="18"')} ajouter un exercice</button>
      <button class="btn btn-primary section" id="r-save" style="width:100%">enregistrer</button>`);
    const nameIn = $('#r-name', sheet);
    nameIn.addEventListener('input', () => { r.name = nameIn.value; });
    sheet.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { r.items.splice(+b.dataset.rm, 1); paint(); }));
    sheet.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => { const i = +b.dataset.up; [r.items[i - 1], r.items[i]] = [r.items[i], r.items[i - 1]]; paint(); }));
    $('#r-add', sheet).onclick = () => openExercisePicker({ exclude: r.items, onPick: (id) => { if (!r.items.includes(id)) r.items.push(id); paint(); } });
    $('#r-save', sheet).onclick = () => {
      if (!r.name.trim()) return toast('donne un nom à ta routine');
      if (!r.items.length) return toast('ajoute au moins un exercice');
      saveRoutine({ ...r, name: r.name.trim() });
      closeSheet({ silent: true });
      toast('routine enregistrée ✦');
      onDone?.();
    };
  };
  paint();
}
function manageRoutines(onDone) {
  const sheet = openSheet(`
    <h2 style="font-family:var(--font);font-weight:800;text-transform:none;font-size:22px;margin:4px 0 12px">mes routines</h2>
    <div class="card" style="padding:4px 16px">${listRoutines().map((r) => `
      <div class="item"><span class="grow"><div class="t">${esc(r.name)}</div><div class="s">${r.items.map((id) => esc(exName(id))).join(', ')}</div></span>
      <button class="btn btn-ghost btn-sm" data-edit="${r.id}">modifier</button>
      <button class="icon-btn" data-del="${r.id}" aria-label="Supprimer" style="width:34px;height:34px">${icons.trash}</button></div>`).join('')}</div>`, { onClose: onDone });
  sheet.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => openRoutineSheet(listRoutines().find((r) => r.id === b.dataset.edit), onDone)));
  sheet.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    const r = listRoutines().find((x) => x.id === b.dataset.del);
    if (!(await askConfirm(`Supprimer la routine « ${r.name} » ?`))) return onDone?.();
    deleteRoutine(r.id);
    toast('routine supprimée');
    onDone?.();
  }));
}

/* ---------- Autres sports : feuille « noter une séance » ---------- */
export function openWorkoutSheet(existing, onDone) {
  const today = dateStr();
  const last = listWorkouts().find((w) => !(w.lifts || []).length && w.activity !== 'muscu');
  const w = existing
    ? { ...existing }
    : { date: today, activity: last?.activity || 'run', level: last?.level || 'medium', minutes: last?.minutes || 45, note: '' };
  const dates = [...new Set([today, addDays(today, -1), addDays(today, -2), w.date])].sort().reverse();
  const sheet = openSheet(`
    <h2 style="font-family:var(--font);font-weight:800;text-transform:none;font-size:22px;margin:4px 0 14px">${existing ? 'modifier la séance' : 'autre sport'}</h2>
    <div class="chips meal-grid t-acts">${ACTIVITIES.map((a) => `<button class="chip" data-a="${a.id}">${a.em} ${esc(a.label)}</button>`).join('')}</div>
    <div class="qty">
      <button class="step" data-step="-5">−</button>
      <label class="qty-input"><input id="t-min" type="text" inputmode="numeric" value="${w.minutes}" aria-label="Durée en minutes" /><span>min</span></label>
      <button class="step" data-step="5">+</button>
    </div>
    <div class="segmented section" role="radiogroup" aria-label="Intensité">${LEVELS.map(([v, l]) => `<button role="radio" data-l="${v}">${l}</button>`).join('')}</div>
    <div class="chips section t-dates">${dates.map((d) => `<button class="chip" data-d="${d}">${esc(dayLabel(d))}</button>`).join('')}</div>
    <div class="grid2 section">
      <div class="field" id="t-dist-f"><label for="t-dist">Distance (km)</label><input class="input" id="t-dist" inputmode="decimal" value="${w.distance ? kgf(w.distance) : ''}" /></div>
      <div class="field"><label for="t-kcal">Calories (montre)</label><input class="input" id="t-kcal" inputmode="numeric" value="${w.kcalManual ? w.kcal : ''}" /></div>
    </div>
    <div class="field section"><label for="t-note">Note</label><input class="input" id="t-note" maxlength="60" value="${esc(w.note || '')}" placeholder="fractionné, match, sortie longue…" /></div>
    <p class="per100" id="t-est"></p>
    <button class="btn btn-primary section" id="t-save" style="width:100%">enregistrer</button>
    ${existing ? '<button class="btn btn-ghost" id="t-del" style="width:100%;margin-top:8px">supprimer</button>' : ''}`);

  const minIn = $('#t-min', sheet), kcalIn = $('#t-kcal', sheet), distIn = $('#t-dist', sheet);
  const draw = () => {
    sheet.querySelectorAll('[data-a]').forEach((b) => b.classList.toggle('on', b.dataset.a === w.activity));
    sheet.querySelectorAll('[data-l]').forEach((b) => { b.classList.toggle('on', b.dataset.l === w.level); b.setAttribute('aria-checked', b.dataset.l === w.level); });
    sheet.querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('on', b.dataset.d === w.date));
    $('#t-dist-f', sheet).style.visibility = activity(w.activity).dist ? '' : 'hidden';
    const est = estimateKcal(w);
    kcalIn.placeholder = `~${est}`;
    const km = num(distIn.value);
    const pace = activity(w.activity).dist && km > 0 && w.minutes > 0
      ? (w.activity === 'bike' ? ` · ${fmt((km / w.minutes) * 60, 1)} km/h` : ` · ${Math.floor(w.minutes / km)}'${String(Math.round(((w.minutes / km) % 1) * 60)).padStart(2, '0')}" /km`) : '';
    $('#t-est', sheet).textContent = (num(kcalIn.value) > 0 ? `${fmt(num(kcalIn.value))} kcal (ta montre)` : `environ ${fmt(est)} kcal dépensées`) + pace;
  };
  sheet.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { w.activity = b.dataset.a; draw(); }));
  sheet.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { w.level = b.dataset.l; draw(); }));
  sheet.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { w.date = b.dataset.d; draw(); }));
  sheet.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => { w.minutes = Math.max(5, Math.round((w.minutes || 0) + +b.dataset.step)); minIn.value = w.minutes; draw(); }));
  minIn.addEventListener('input', () => { w.minutes = Math.max(0, Math.round(num(minIn.value) || 0)); draw(); });
  minIn.addEventListener('focus', () => minIn.select());
  kcalIn.addEventListener('input', draw);
  distIn.addEventListener('input', draw);
  $('#t-save', sheet).onclick = () => {
    if (!(w.minutes > 0)) return toast('indique la durée');
    const manual = num(kcalIn.value);
    const km = activity(w.activity).dist ? num(distIn.value) : null;
    const note = $('#t-note', sheet).value.trim().slice(0, 60);
    saveWorkout({ ...w, note, distance: km > 0 ? Math.round(km * 100) / 100 : null, kcalManual: manual > 0, kcal: manual > 0 ? Math.round(manual) : estimateKcal(w) });
    closeSheet({ silent: true });
    toast(existing ? 'séance modifiée ✦' : 'séance notée ✦');
    onDone?.();
  };
  $('#t-del', sheet)?.addEventListener('click', async () => {
    if (!(await askConfirm('Supprimer cette séance ?'))) return onDone?.();
    deleteWorkout(existing.id);
    toast('séance supprimée');
    onDone?.();
  });
  draw();
}
