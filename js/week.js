// Feuille « bilan » : les 4 dernières semaines côte à côte
import { esc, openSheet, closeSheet, dayLabel, addDays, dateStr, parseDate, $ } from './ui.js';
import { periodStats, protPerKg, protTarget, cycleInfo } from './goals.js';
import { fmt } from './nutrition.js';

const short = (d) => parseDate(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

export function openWeekSheet(nav) {
  const today = dateStr();
  const weeks = [0, 1, 2, 3].map((i) => periodStats(addDays(today, -7 * i), 7));
  const [lo, hi] = protTarget();
  const cur = weeks[0];
  const prev = weeks.find((w, i) => i > 0 && w.days);
  const c = cycleInfo();
  const delta = (a, b, unit, d = 0) => (a == null || b == null ? '' : `<small class="muted">${a - b >= 0 ? '+' : ''}${fmt(a - b, d)}${unit}</small>`);

  // quelques constats simples, pour savoir quoi changer
  const notes = [];
  if (cur.days < 4) notes.push(`Seulement ${cur.days} jour${cur.days > 1 ? 's' : ''} noté${cur.days > 1 ? 's' : ''} sur 7 : note au moins 5 jours pour que les moyennes veuillent dire quelque chose.`);
  if (cur.kcal != null && cur.goal) {
    const r = cur.kcal / cur.goal;
    if (r > 1.08) notes.push(`Tu manges en moyenne ${fmt(cur.kcal - cur.goal)} kcal au-dessus de ton objectif.`);
    else if (r < 0.85) notes.push(`Tu manges en moyenne ${fmt(cur.goal - cur.kcal)} kcal sous ton objectif : attention à l'énergie et à la récup.`);
    else notes.push('Calories dans le bon couloir ✓');
  }
  const pk = cur.prot != null ? protPerKg(cur.prot) : null;
  if (pk != null) notes.push(pk < lo ? `Protéines : ${fmt(pk, 1)} g/kg. Vise ${fmt(lo, 1)} à ${fmt(hi, 1)} g/kg${lo >= 1.6 ? ' pour garder et construire du muscle' : ''}.` : `Protéines : ${fmt(pk, 1)} g/kg, dans le repère ✓`);
  if (c.trains && !c.logging) notes.push('Note tes séances dans l\'onglet entraînement : tes objectifs s\'ajusteront aux jours où tu t\'entraînes.');

  const row = (w, i) => `<tr><th>${i === 0 ? '7 derniers j.' : `${short(w.from)}–${short(w.to)}`}</th>
    <td>${w.kcal != null ? fmt(w.kcal) : '–'}</td><td>${w.prot != null ? fmt(w.prot) : '–'}</td><td>${w.sessions}</td><td>${w.weight != null ? fmt(w.weight, 1) : '–'}</td></tr>`;

  const sheet = openSheet(`
    <h2>ta semaine</h2>
    <div class="wk-big">
      <div><span>kcal / jour</span><b>${cur.kcal != null ? fmt(cur.kcal) : '–'}</b>${delta(cur.kcal, prev?.kcal, '')}<small class="muted">objectif ${cur.goal ? fmt(cur.goal) : '–'}</small></div>
      <div><span>protéines / jour</span><b>${cur.prot != null ? fmt(cur.prot) + ' g' : '–'}</b>${delta(cur.prot, prev?.prot, ' g')}<small class="muted">${pk ? fmt(pk, 1) + ' g/kg' : ''}</small></div>
      <div><span>entraînement</span><b>${cur.sessions} séance${cur.sessions > 1 ? 's' : ''}</b><small class="muted">${cur.tonnage ? fmt(cur.tonnage / 1000, 1) + ' t · ' : ''}${fmt(cur.burned)} kcal dépensées</small></div>
      <div><span>poids</span><b>${cur.weight != null ? fmt(cur.weight, 1) + ' kg' : '–'}</b>${cur.weightDiff != null ? `<small class="${cur.weightDiff <= 0 ? 'down' : 'up'}">${cur.weightDiff > 0 ? '+' : ''}${fmt(cur.weightDiff, 1)} kg sur 7 j</small>` : '<small class="muted">pèse-toi pour voir la tendance</small>'}</div>
    </div>
    ${notes.length ? `<ul class="wk-notes section">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <div class="list-title section">4 dernières semaines</div>
    <div class="card" style="padding:8px 12px;overflow-x:auto"><table class="wk-table">
      <thead><tr><th></th><th>kcal</th><th>prot.</th><th>séances</th><th>poids</th></tr></thead>
      <tbody>${weeks.map(row).join('')}</tbody></table></div>
    <p class="coverage">Moyennes sur les jours où tu as noté tes repas. Aujourd'hui n'est pas compté : la journée n'est pas finie.${c.active ? ` Objectif ajusté à l'entraînement : +${fmt(c.bonus)} kcal les jours de séance, −${fmt(c.malus)} les jours de repos.` : ''}</p>
    <button class="btn btn-ghost section" id="wk-ok" style="width:100%">fermer</button>`);
  $('#wk-ok', sheet).onclick = () => closeSheet();
}
