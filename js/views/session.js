// Séance de musculation : exercices, séries (charge × répétitions), repos, suggestions de progression
import { esc, icons, num, toast, dateStr, dayLabel, parseDate, openSheet, closeSheet, askConfirm, $ } from '../ui.js';
import { getState, saveWorkout, deleteWorkout, saveRoutine, uid } from '../store.js';
import { getExercise, exName, muscleLabel, history, suggest, records, liftStats, workSets, sessionRecords, sessionStats, setTxt, setsTxt, kgf } from '../training/lifts.js';
import { LEVELS, estimateKcal } from '../training/activities.js';
import { openExercisePicker } from '../training/picker.js';
import { startRest, stopRest, restDefault } from '../training/rest.js';
import { fmt } from '../nutrition.js';

/* ---------- Brouillon de la séance en cours (gardé sur l'appareil, même si l'appli se ferme) ---------- */
const KEY = 'qal:session';
let draft = null;
export function getDraft() {
  if (draft) return draft;
  try { draft = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { draft = null; }
  return draft;
}
function keep() { try { draft ? localStorage.setItem(KEY, JSON.stringify(draft)) : localStorage.removeItem(KEY); } catch {} }
function clear() { draft = null; keep(); stopRest(); }

// Ce que la dernière séance de cet exercice propose pour aujourd'hui
function plan(exId, before) {
  const hist = history(exId, { before });
  const last = hist[hist.length - 1] || null;
  return { last, sug: suggest(exId, last) };
}
function newLift(exId) {
  const { last, sug } = plan(exId);
  const n = last ? Math.max(1, Math.min(8, workSets(last.lift).length)) : 3;
  return { ex: exId, sets: Array.from({ length: n }, () => ({ kg: '', reps: '', done: false })) };
}

export function startSession(nav, { routine } = {}) {
  if (getDraft() && !getDraft().editing) return nav.go('#/session');
  draft = { date: dateStr(), startedAt: Date.now(), name: routine?.name || '', routineId: routine?.id || null, lifts: (routine?.items || []).filter(getExercise).map(newLift) };
  if (routine) saveRoutine({ ...routine, usedAt: Date.now() });
  keep();
  nav.go('#/session');
}
export function editSession(nav, w) {
  draft = {
    id: w.id, editing: true, date: w.date, minutes: w.minutes, level: w.level, note: w.note || '', name: w.name || '', routineId: w.routineId || null,
    createdAt: w.createdAt, kcalManual: w.kcalManual, kcal: w.kcal,
    lifts: (w.lifts || []).map((l) => ({ ex: l.ex, sets: l.sets.map((s) => ({ ...s, done: true })) })),
  };
  keep();
  nav.go('#/session');
}

/* ---------- Écran ---------- */
let clock = null, wake = null;
const elapsed = (d) => Math.max(0, Math.floor((Date.now() - d.startedAt) / 1000));
const hms = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`) ;

function leave() {
  clearInterval(clock); clock = null;
  wake?.release?.().catch(() => {}); wake = null;
}
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/session')) leave(); });

export function renderSession(root, ui, nav) {
  const d = getDraft();
  if (!d) return nav.go('#/training');
  leave();
  // l'écran reste allumé pendant la séance (le téléphone posé sur le banc)
  if (!d.editing) navigator.wakeLock?.request?.('screen').then((w) => { wake = w; }).catch(() => {});

  const draw = () => {
    const before = d.editing ? { date: d.date, id: d.id } : null;
    root.innerHTML = `
      <header class="topbar">
        <button class="icon-btn" id="s-back" aria-label="Retour">${icons.back}</button>
        <div class="head s-head">${d.editing ? esc(dayLabel(d.date)) : `<span id="s-clock">${hms(elapsed(d))}</span>`}</div>
        <button class="btn btn-primary btn-sm" id="s-finish">${d.editing ? 'enregistrer' : 'terminer'}</button>
      </header>
      <input class="input s-name section" id="s-name" maxlength="40" placeholder="nom de la séance (push, jambes…)" value="${esc(d.name || '')}" />

      ${d.lifts.map((l, li) => liftCard(l, li, before)).join('')}

      <button class="btn btn-outline section" id="s-add" style="width:100%">${icons.plus.replace('<svg', '<svg width="18" height="18"')} ajouter un exercice</button>
      ${d.editing ? '' : `<p class="small muted center section">Coche une série pour lancer le repos (${fmt(restDefault())} s, réglable avec −15 / +15).</p>`}
      <button class="btn btn-ghost section" id="s-cancel" style="width:100%">${d.editing ? 'supprimer la séance' : 'abandonner la séance'}</button>`;
    bind(before);
  };

  const liftCard = (l, li, before) => {
    const x = getExercise(l.ex);
    const { last, sug } = plan(l.ex, before);
    const prevSets = last ? workSets(last.lift) : [];
    const pdc = x?.equip === 'pdc';
    const ph = (s, i) => {
      if (s.warm) return { kg: '', reps: '' };
      const p = prevSets[i] || prevSets[prevSets.length - 1];
      if (sug) return { kg: kgf(sug.kg), reps: sug.reps };
      return p ? { kg: kgf(p.kg), reps: p.reps } : { kg: pdc ? '0' : '', reps: x?.range?.[0] || '' };
    };
    let n = 0;
    return `<div class="card section lift" data-li="${li}">
      <div class="lift-head">
        <button class="lift-name" data-hist="${li}"><span class="t">${esc(exName(l.ex))}</span><span class="s">${esc(muscleLabel(x?.muscle))} · ${x?.range ? x.range.join('–') + ' reps' : ''}</span></button>
        <button class="icon-btn lift-menu" data-menu="${li}" aria-label="Options de l'exercice">⋯</button>
      </div>
      ${last ? `<p class="lift-last">dernière fois · ${esc(dayLabel(last.date))} : ${esc(setsTxt(x, prevSets))}</p>` : '<p class="lift-last">première fois : trouve une charge où tu fais ' + (x?.range ? x.range.join(' à ') : '8 à 12') + ' répétitions propres</p>'}
      ${sug ? `<p class="lift-goal ${sug.up ? 'up' : ''}">${sug.up ? '↑ monte la charge' : 'objectif'} : ${esc(sug.txt)}</p>` : ''}
      <div class="sets">
        <div class="set-row set-labels"><span>série</span><span>${pdc ? 'lest' : 'kg'}</span><span>reps</span><span></span></div>
        ${l.sets.map((s, si) => {
          const p = ph(s, si);
          const label = s.warm ? 'É' : String(++n);
          return `<div class="set-row ${s.done ? 'done' : ''} ${s.warm ? 'warm' : ''}" data-set="${li}:${si}">
            <button class="set-n" data-warm="${li}:${si}" aria-label="${s.warm ? 'Échauffement : toucher pour en faire une série de travail' : 'Toucher pour marquer en échauffement'}">${label}</button>
            <input class="input set-in" data-kg="${li}:${si}" inputmode="decimal" value="${esc(s.kg === '' ? '' : kgf(s.kg))}" placeholder="${esc(p.kg)}" aria-label="Charge" />
            <input class="input set-in" data-reps="${li}:${si}" inputmode="numeric" value="${esc(s.reps)}" placeholder="${esc(p.reps)}" aria-label="Répétitions" />
            <button class="set-ok" data-ok="${li}:${si}" aria-label="Série faite">${icons.check}</button>
          </div>`;
        }).join('')}
      </div>
      <div class="row lift-actions">
        <button class="btn btn-ghost btn-sm" data-delset="${li}" ${l.sets.length <= 1 ? 'disabled' : ''}>− série</button>
        <button class="btn btn-outline btn-sm" data-addset="${li}">+ série</button>
      </div>
    </div>`;
  };

  const sync = (el) => {
    const [li, si] = (el.dataset.kg || el.dataset.reps).split(':').map(Number);
    const s = d.lifts[li].sets[si];
    if (el.dataset.kg != null) s.kg = el.value.trim() === '' ? '' : num(el.value) ?? '';
    else s.reps = el.value.trim() === '' ? '' : Math.max(0, Math.round(num(el.value) || 0));
    keep();
  };

  const bind = (before) => {
    if (!d.editing) {
      clearInterval(clock);
      clock = setInterval(() => { const c = document.getElementById('s-clock'); if (c) c.textContent = hms(elapsed(d)); }, 1000);
    }
    $('#s-back', root).onclick = () => nav.go('#/training');
    const nameIn = $('#s-name', root);
    nameIn.addEventListener('input', () => { d.name = nameIn.value; keep(); });
    root.querySelectorAll('[data-kg],[data-reps]').forEach((el) => {
      el.addEventListener('input', () => sync(el));
      el.addEventListener('focus', () => el.select());
    });
    root.querySelectorAll('[data-ok]').forEach((b) => (b.onclick = () => {
      const [li, si] = b.dataset.ok.split(':').map(Number);
      const s = d.lifts[li].sets[si];
      const rowEl = b.closest('.set-row');
      if (!s.done) {
        // vide = l'objectif proposé
        const kIn = rowEl.querySelector('[data-kg]'), rIn = rowEl.querySelector('[data-reps]');
        if (s.kg === '' && kIn.placeholder !== '') { s.kg = num(kIn.placeholder) ?? 0; kIn.value = kIn.placeholder; }
        if (s.reps === '' && rIn.placeholder !== '') { s.reps = Math.round(num(rIn.placeholder) || 0); rIn.value = rIn.placeholder; }
        if (!(+s.reps > 0)) { toast('indique les répétitions'); rIn.focus(); return; }
        if (s.kg === '') s.kg = 0;
        s.done = true;
        if (!d.editing && !s.warm) startRest();
        navigator.vibrate?.(15);
      } else s.done = false;
      rowEl.classList.toggle('done', s.done);
      keep();
    }));
    root.querySelectorAll('[data-warm]').forEach((b) => (b.onclick = () => {
      const [li, si] = b.dataset.warm.split(':').map(Number);
      const s = d.lifts[li].sets[si];
      s.warm = !s.warm; keep(); draw();
    }));
    root.querySelectorAll('[data-addset]').forEach((b) => (b.onclick = () => {
      const l = d.lifts[+b.dataset.addset];
      const lastSet = [...l.sets].reverse().find((s) => s.kg !== '' || s.reps !== '');
      l.sets.push({ kg: lastSet ? lastSet.kg : '', reps: '', done: false });
      keep(); draw();
    }));
    root.querySelectorAll('[data-delset]').forEach((b) => (b.onclick = () => {
      const l = d.lifts[+b.dataset.delset];
      if (l.sets.length > 1) { l.sets.pop(); keep(); draw(); }
    }));
    root.querySelectorAll('[data-hist]').forEach((b) => (b.onclick = () => openLiftHistory(d.lifts[+b.dataset.hist].ex, before)));
    root.querySelectorAll('[data-menu]').forEach((b) => (b.onclick = () => liftMenu(+b.dataset.menu)));
    $('#s-add', root).onclick = () => openExercisePicker({
      exclude: d.lifts.map((l) => l.ex),
      onPick: (id) => { d.lifts.push(newLift(id)); keep(); draw(); setTimeout(() => root.querySelector(`[data-li="${d.lifts.length - 1}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); },
    });
    $('#s-finish', root).onclick = finish;
    $('#s-cancel', root).onclick = async () => {
      if (d.editing) {
        if (!(await askConfirm('Supprimer cette séance ?'))) return;
        deleteWorkout(d.id); clear(); toast('séance supprimée'); return nav.go('#/training');
      }
      const any = d.lifts.some((l) => l.sets.some((s) => s.done));
      if (any && !(await askConfirm('Abandonner la séance ? Les séries notées seront perdues.', { ok: 'abandonner' }))) return;
      clear(); nav.go('#/training');
    };
  };

  const liftMenu = (li) => {
    const sheet = openSheet(`
      <h2 style="font-family:var(--font);font-weight:800;text-transform:none;font-size:20px;margin:4px 0 14px">${esc(exName(d.lifts[li].ex))}</h2>
      <div class="stack">
        ${li > 0 ? '<button class="btn btn-ghost" id="lm-up">monter</button>' : ''}
        ${li < d.lifts.length - 1 ? '<button class="btn btn-ghost" id="lm-down">descendre</button>' : ''}
        <button class="btn btn-ghost" id="lm-swap">remplacer par un autre exercice</button>
        <button class="btn btn-ghost" id="lm-info">progression et records</button>
        <button class="btn btn-danger" id="lm-del">retirer de la séance</button>
      </div>`);
    const move = (k) => { const [x] = d.lifts.splice(li, 1); d.lifts.splice(li + k, 0, x); keep(); closeSheet({ silent: true }); draw(); };
    $('#lm-up', sheet)?.addEventListener('click', () => move(-1));
    $('#lm-down', sheet)?.addEventListener('click', () => move(1));
    $('#lm-swap', sheet).onclick = () => openExercisePicker({ title: 'remplacer par', exclude: d.lifts.map((l) => l.ex), onPick: (id) => { d.lifts[li] = newLift(id); keep(); draw(); } });
    $('#lm-info', sheet).onclick = () => { closeSheet({ silent: true }); ui.exerciseId = d.lifts[li].ex; nav.go('#/exercise'); };
    $('#lm-del', sheet).onclick = () => { d.lifts.splice(li, 1); keep(); closeSheet({ silent: true }); draw(); };
  };

  // Fin de séance : durée, intensité, routine, puis bilan avec les records
  const finish = () => {
    const kept = d.lifts.map((l) => ({ ex: l.ex, sets: l.sets.filter((s) => +s.reps > 0 && (d.editing || s.done)).map(({ kg, reps, warm }) => ({ kg: +kg || 0, reps: +reps, ...(warm ? { warm: true } : {}) })) })).filter((l) => l.sets.length);
    if (!kept.length) return toast(d.editing ? 'aucune série dans cette séance' : 'coche au moins une série faite');
    const minutes0 = d.editing ? d.minutes : Math.max(1, Math.round(elapsed(d) / 60));
    let level = d.level || 'medium', minutes = minutes0;
    const sheet = openSheet(`
      <h2 style="font-family:var(--font);font-weight:800;text-transform:none;font-size:22px;margin:4px 0 12px">${d.editing ? 'enregistrer les changements' : 'terminer la séance'}</h2>
      <div class="qty">
        <button class="step" data-step="-5">−</button>
        <label class="qty-input"><input id="f-min" type="text" inputmode="numeric" value="${minutes}" aria-label="Durée en minutes" /><span>min</span></label>
        <button class="step" data-step="5">+</button>
      </div>
      <div class="segmented section" role="radiogroup" aria-label="Intensité">${LEVELS.map(([v, l]) => `<button role="radio" data-l="${v}">${l}</button>`).join('')}</div>
      <div class="field section"><label for="f-note">Note</label><input class="input" id="f-note" maxlength="80" value="${esc(d.note || '')}" placeholder="bonne forme, épaule un peu raide…" /></div>
      ${!d.routineId && !d.editing ? `<label class="check-row section"><input type="checkbox" id="f-routine" /> <span>enregistrer comme routine${d.name ? ` « ${esc(d.name)} »` : ''}</span></label>` : ''}
      <p class="per100" id="f-kcal"></p>
      <button class="btn btn-primary section" id="f-save" style="width:100%">enregistrer</button>`);
    const minIn = $('#f-min', sheet);
    const paint = () => {
      sheet.querySelectorAll('[data-l]').forEach((b) => { b.classList.toggle('on', b.dataset.l === level); b.setAttribute('aria-checked', b.dataset.l === level); });
      $('#f-kcal', sheet).textContent = `environ ${fmt(estimateKcal({ activity: 'muscu', level, minutes }))} kcal dépensées`;
    };
    sheet.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { level = b.dataset.l; paint(); }));
    sheet.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => { minutes = Math.max(1, minutes + +b.dataset.step); minIn.value = minutes; paint(); }));
    minIn.addEventListener('input', () => { minutes = Math.max(1, Math.round(num(minIn.value) || 1)); paint(); });
    $('#f-save', sheet).onclick = () => {
      const note = $('#f-note', sheet).value.trim().slice(0, 80);
      const name = (d.name || '').trim().slice(0, 40);
      const kcal = d.kcalManual ? d.kcal : estimateKcal({ activity: 'muscu', level, minutes });
      const w = saveWorkout({ id: d.id, createdAt: d.createdAt, date: d.date, activity: 'muscu', minutes, level, kcal, kcalManual: !!d.kcalManual, note, name, routineId: d.routineId, lifts: kept });
      if ($('#f-routine', sheet)?.checked) saveRoutine({ name: name || `séance du ${parseDate(d.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`, items: kept.map((l) => l.ex), usedAt: Date.now() });
      const editing = d.editing;
      clear();
      closeSheet({ silent: true });
      if (editing) { toast('séance modifiée ✦'); return nav.go('#/training'); }
      showSummary(w, nav);
    };
    paint();
  };

  draw();
}

// Bilan affiché après la séance
function showSummary(w, nav) {
  nav.go('#/training');
  const st = sessionStats(w);
  const prs = sessionRecords(w);
  setTimeout(() => {
    const sheet = openSheet(`
      <div class="center"><div class="chat-big">✦</div><h2 style="font-family:var(--font);font-weight:800;text-transform:none;font-size:24px;margin:4px 0 4px">séance terminée</h2>
      <p class="small muted" style="margin:0">${fmt(w.minutes)} min · ${st.exercises} exercice${st.exercises > 1 ? 's' : ''} · ${st.sets} séries${st.volume ? ` · ${fmt(st.volume / 1000, 1)} t soulevées` : ''}</p></div>
      ${prs.length ? `<div class="list-title section">nouveaux records</div><div class="card" style="padding:4px 16px">${prs.map((p) => `
        <div class="item"><span class="thumb">🏆</span><span class="grow"><div class="t">${esc(exName(p.ex))}</div><div class="s">${esc(p.kind)}${p.top ? ' · ' + esc(setTxt(getExercise(p.ex), p.top)) : ''}</div></span><span class="k">${esc(p.value)}</span></div>`).join('')}</div>`
        : '<p class="small muted center section">Pas de nouveau record cette fois : la régularité fait le travail.</p>'}
      <button class="btn btn-primary section" id="sum-ok" style="width:100%">super</button>`);
    $('#sum-ok', sheet).onclick = () => closeSheet();
  }, 150);
}

// Feuille « historique » d'un exercice, sans quitter la séance
function openLiftHistory(exId, before) {
  const x = getExercise(exId);
  const hist = history(exId, { before });
  const rec = records(exId, hist);
  const sheet = openSheet(`
    <h2 style="font-family:var(--font);font-weight:800;text-transform:none;font-size:20px;margin:4px 0 4px">${esc(exName(exId))}</h2>
    ${rec.e1rm ? `<p class="small muted" style="margin:0 0 6px">Record : ${esc(setTxt(x, rec.e1rm.top))} · 1RM estimé ${kgf(Math.round(rec.e1rm.e1rm * 10) / 10)} kg</p>` : '<p class="small muted">Jamais fait pour l\'instant.</p>'}
    ${hist.length ? `<div class="card" style="padding:4px 16px">${hist.slice(-6).reverse().map((h) => `
      <div class="item"><span class="grow"><div class="t">${esc(dayLabel(h.date))}</div><div class="s">${esc(setsTxt(x, workSets(h.lift)))}</div></span></div>`).join('')}</div>` : ''}
    <button class="btn btn-ghost section" id="lh-ok" style="width:100%">fermer</button>`);
  $('#lh-ok', sheet).onclick = () => closeSheet();
}
