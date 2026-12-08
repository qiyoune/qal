// Feuille « choisir un exercice » : recherche, filtre par muscle, création d'un exercice perso
import { esc, icons, openSheet, closeSheet, toast, $ } from '../ui.js';
import { saveExercise, uid } from '../store.js';
import { MUSCLES, EQUIP, allExercises, usedExercises, getExercise, muscleLabel } from './lifts.js';
import { norm } from '../foods.js';

export function openExercisePicker({ onPick, exclude = [], title = 'ajouter un exercice' }) {
  let muscle = '';
  const sheet = openSheet(`
    <h2>${esc(title)}</h2>
    <form class="search section" id="xp-form" autocomplete="off">${icons.search}<input id="xp-in" type="search" enterkeyhint="search" placeholder="squat, curl, tirage…" /></form>
    <div class="chips section" id="xp-m">${[['', 'tous'], ...MUSCLES].map(([v, l]) => `<button class="chip" data-m="${v}">${esc(l)}</button>`).join('')}</div>
    <div id="xp-res" class="section"></div>`);
  const input = $('#xp-in', sheet), res = $('#xp-res', sheet);
  const row = (x) => `<button class="result" data-x="${esc(x.id)}"><span class="grow"><div class="t">${esc(x.name)}</div><div class="s">${esc(muscleLabel(x.muscle))} · ${esc(EQUIP[x.equip] || '')}${x.base ? '' : ' · perso'}</div></span>${exclude.includes(x.id) ? '<span class="k muted">déjà là</span>' : ''}</button>`;
  const draw = () => {
    const q = norm(input.value);
    const all = allExercises().filter((x) => (!muscle || x.muscle === muscle) && (!q || q.split(' ').every((w) => norm(x.name + ' ' + muscleLabel(x.muscle)).includes(w))));
    const used = q ? [] : usedExercises().map(getExercise).filter((x) => x && (!muscle || x.muscle === muscle)).slice(0, 6);
    const rest = all.filter((x) => !used.includes(x)).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    sheet.querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === muscle));
    res.innerHTML = `
      ${used.length ? `<div class="list-title">récents</div><div class="card" style="padding:4px 16px">${used.map(row).join('')}</div>` : ''}
      ${rest.length ? `${used.length ? '<div class="list-title">tous</div>' : ''}<div class="card" style="padding:4px 16px">${rest.map(row).join('')}</div>` : ''}
      ${input.value.trim() ? `<button class="btn btn-outline section" id="xp-new" style="width:100%">${icons.plus.replace('<svg', '<svg width="18" height="18"')} créer « ${esc(input.value.trim().slice(0, 40))} »</button>` : (!all.length ? '<p class="small muted center">Rien trouvé.</p>' : '')}`;
    res.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => { closeSheet({ silent: true }); onPick(b.dataset.x); }));
    $('#xp-new', res)?.addEventListener('click', () => createForm(input.value.trim().slice(0, 40)));
  };
  // Nouvel exercice perso : son muscle et son matériel
  const createForm = (name) => {
    const x = { name: name.charAt(0).toUpperCase() + name.slice(1), muscle: muscle || 'pecs', equip: 'machine' };
    const paint = () => {
      sheet.innerHTML = `
        <h2>nouvel exercice</h2>
        <div class="field section"><label for="xn-name">Nom</label><input class="input" id="xn-name" maxlength="40" value="${esc(x.name)}" /></div>
        <div class="about-label section">Muscle travaillé</div>
        <div class="chips wrap">${MUSCLES.map(([v, l]) => `<button class="chip ${x.muscle === v ? 'on' : ''}" data-xm="${v}">${esc(l)}</button>`).join('')}</div>
        <div class="about-label section">Matériel</div>
        <div class="chips wrap">${Object.entries(EQUIP).map(([v, l]) => `<button class="chip ${x.equip === v ? 'on' : ''}" data-xe="${v}">${esc(l)}</button>`).join('')}</div>
        <button class="btn btn-primary section" id="xn-save" style="width:100%">créer l'exercice</button>`;
      const n = $('#xn-name', sheet);
      n.addEventListener('input', () => { x.name = n.value; });
      sheet.querySelectorAll('[data-xm]').forEach((b) => (b.onclick = () => { x.muscle = b.dataset.xm; paint(); }));
      sheet.querySelectorAll('[data-xe]').forEach((b) => (b.onclick = () => { x.equip = b.dataset.xe; paint(); }));
      $('#xn-save', sheet).onclick = () => {
        if (!x.name.trim()) return toast('donne-lui un nom');
        const saved = saveExercise({ id: 'c' + uid(), name: x.name.trim(), muscle: x.muscle, equip: x.equip, range: [8, 12], inc: x.equip === 'halteres' ? 2 : 2.5 });
        closeSheet({ silent: true });
        toast('exercice créé ✦');
        onPick(saved.id);
      };
    };
    paint();
  };
  sheet.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { muscle = b.dataset.m; draw(); }));
  input.addEventListener('input', draw);
  $('#xp-form', sheet).onsubmit = (e) => { e.preventDefault(); input.blur(); };
  draw();
}
