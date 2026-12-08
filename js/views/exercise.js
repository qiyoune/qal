// Fiche d'un exercice : courbe de progression, records, réglages de progression, historique
import { esc, icons, toast, dayLabel, parseDate, addDays, askConfirm, $ } from '../ui.js';
import { saveExercise, deleteExercise } from '../store.js';
import { getExercise, muscleLabel, EQUIP, history, records, workSets, setTxt, setsTxt, kgf } from '../training/lifts.js';
import { fmt } from '../nutrition.js';

const METRICS = [
  ['e1rm', '1RM estimé', (h) => h.e1rm, 'kg'],
  ['maxKg', 'charge max', (h) => h.maxKg, 'kg'],
  ['volume', 'volume', (h) => h.volume, 'kg'],
  ['maxReps', 'reps max', (h) => h.maxReps, ''],
];

function chart(hist, get, unit) {
  const pts = hist.map((h) => ({ date: h.date, v: get(h) })).filter((p) => p.v > 0);
  if (pts.length < 2) return '<p class="small muted center" style="margin:18px 0">La courbe apparaît à partir de 2 séances.</p>';
  const W = 320, H = 150, P = 30, B = 20;
  const t0 = parseDate(pts[0].date).getTime(), t1 = parseDate(pts[pts.length - 1].date).getTime() || t0 + 1;
  const vs = pts.map((p) => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi - lo < 1) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const x = (d) => P + ((parseDate(d).getTime() - t0) / (t1 - t0 || 1)) * (W - P - 10);
  const y = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 8 - B);
  const grid = [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15].map((v) => `<line x1="${P}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${P - 4}" y="${y(v) + 3}" class="axis" text-anchor="end">${fmt(v)}</text>`).join('');
  const line = pts.map((p) => `${x(p.date)},${y(p.v)}`).join(' ');
  const best = pts.reduce((a, b) => (b.v > a.v ? b : a));
  const fd = (d) => parseDate(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `<svg viewBox="0 0 ${W} ${H}" class="w-chart" role="img" aria-label="Progression">
    ${grid}
    <polyline points="${line}" class="avg"/>
    ${pts.map((p) => `<circle cx="${x(p.date)}" cy="${y(p.v)}" r="${p === best ? 4.5 : 3}" class="${p === best ? 'pr' : 'pt'}"/>`).join('')}
    <text x="${P}" y="${H - 4}" class="axis">${fd(pts[0].date)}</text>
    <text x="${W - 8}" y="${H - 4}" class="axis" text-anchor="end">${fd(pts[pts.length - 1].date)}</text>
  </svg>
  <div class="w-legend"><span><i class="line"></i>${unit ? 'meilleure valeur par séance (' + unit + ')' : 'meilleure valeur par séance'}</span><span>● record</span></div>`;
}

export function renderExercise(root, ui, nav) {
  const id = ui.exerciseId;
  const x = getExercise(id);
  if (!x) return nav.go('#/training');
  const hist = history(id);
  const rec = records(id, hist);
  const metric = METRICS.find((m) => m[0] === ui.exMetric) || METRICS[0];
  const [lo, hi] = x.range || [8, 12];
  const last = hist[hist.length - 1];
  const first30 = hist.find((h) => h.date >= (last ? addDays(last.date, -30) : ''));
  const gain = last && first30 && first30 !== last ? last.e1rm - first30.e1rm : null;

  root.innerHTML = `
    <header class="topbar">
      <button class="icon-btn" id="x-back" aria-label="Retour">${icons.back}</button>
      <div class="head x-head">${esc(x.name)}</div>
      <span style="width:42px"></span>
    </header>
    <p class="small muted center" style="margin:4px 0 0">${esc(muscleLabel(x.muscle))} · ${esc(EQUIP[x.equip] || '')}${hist.length ? ` · ${hist.length} séance${hist.length > 1 ? 's' : ''}` : ''}</p>

    ${hist.length ? `
    <div class="pr-grid section">
      <div class="pr-card"><span>1RM estimé</span><b>${kgf(Math.round(rec.e1rm.e1rm * 10) / 10)} kg</b><small>${esc(setTxt(x, rec.e1rm.top))}</small></div>
      <div class="pr-card"><span>${x.equip === 'pdc' ? 'lest max' : 'charge max'}</span><b>${kgf(rec.maxKg.maxKg)} kg</b><small>${esc(dayLabel(rec.maxKg.date))}</small></div>
      <div class="pr-card"><span>reps max</span><b>${rec.maxReps.maxReps}</b><small>${esc(dayLabel(rec.maxReps.date))}</small></div>
      <div class="pr-card"><span>sur 30 jours</span><b>${gain == null ? '–' : (gain >= 0 ? '+' : '') + kgf(Math.round(gain * 10) / 10) + ' kg'}</b><small>1RM estimé</small></div>
    </div>

    <div class="card section">
      <div class="chips" style="margin-bottom:10px">${METRICS.map(([k, l]) => `<button class="chip ${k === metric[0] ? 'on' : ''}" data-metric="${k}">${l}</button>`).join('')}</div>
      ${chart(hist, metric[2], metric[3])}
    </div>` : '<div class="card section center"><p class="muted" style="margin:0">Pas encore fait. Ajoute-le à une séance : ta progression s\'affichera ici.</p></div>'}

    <div class="list-title section">progression</div>
    <div class="card section x-settings">
      <div class="x-set"><span>Fourchette de répétitions</span>
        <div class="mini-step"><button data-lo="-1" aria-label="Moins">−</button><b>${lo}</b><button data-lo="1" aria-label="Plus">+</button></div>
        <span class="muted">à</span>
        <div class="mini-step"><button data-hi="-1" aria-label="Moins">−</button><b>${hi}</b><button data-hi="1" aria-label="Plus">+</button></div></div>
      <div class="x-set"><span>Palier de charge</span>
        <div class="mini-step"><button data-inc="-0.5" aria-label="Moins">−</button><b>${kgf(x.inc || 2.5)} kg</b><button data-inc="0.5" aria-label="Plus">+</button></div></div>
      <p class="small muted" style="margin:10px 0 0">Quand toutes tes séries atteignent ${hi} répétitions, l'appli te propose ${kgf(x.inc || 2.5)} kg de plus et de repartir à ${lo}. Sinon, elle vise une répétition de plus.</p>
    </div>

    ${hist.length ? `<div class="list-title section">historique</div>
    <div class="card" style="padding:4px 16px">${hist.slice().reverse().slice(0, 30).map((h) => `
      <div class="item"><span class="grow"><div class="t">${esc(dayLabel(h.date))}</div><div class="s">${esc(setsTxt(x, workSets(h.lift)))}</div></span>
      <span class="k">${kgf(Math.round(h.e1rm * 10) / 10)}<small class="muted"> 1RM</small></span></div>`).join('')}</div>` : ''}

    ${x.base ? '' : '<button class="btn btn-ghost section" id="x-del" style="width:100%">supprimer cet exercice</button>'}
    <p class="coverage section">1RM estimé : la charge que tu pourrais soulever une seule fois, calculée à partir de tes séries (formule d'Epley). ${x.equip === 'pdc' ? 'Au poids du corps, ton poids est ajouté au lest.' : ''}</p>
  `;

  $('#x-back', root).onclick = () => (window.history.length > 1 ? window.history.back() : nav.go('#/training'));
  root.querySelectorAll('[data-metric]').forEach((b) => (b.onclick = () => { ui.exMetric = b.dataset.metric; nav.render(); }));
  const set = (patch) => { saveExercise({ id, ...patch }); nav.render(); };
  root.querySelectorAll('[data-lo]').forEach((b) => (b.onclick = () => set({ range: [Math.max(1, Math.min(hi, lo + +b.dataset.lo)), hi] })));
  root.querySelectorAll('[data-hi]').forEach((b) => (b.onclick = () => set({ range: [lo, Math.max(lo, Math.min(50, hi + +b.dataset.hi))] })));
  root.querySelectorAll('[data-inc]').forEach((b) => (b.onclick = () => set({ inc: Math.max(0.5, Math.min(20, (x.inc || 2.5) + +b.dataset.inc)) })));
  $('#x-del', root)?.addEventListener('click', async () => {
    if (!(await askConfirm(`Supprimer « ${x.name} » ? Les séances passées le garderont sous « exercice supprimé ».`))) return;
    deleteExercise(id);
    toast('exercice supprimé');
    nav.go('#/training');
  });
}
