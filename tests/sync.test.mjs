// Synchro Google Drive entre deux appareils, avec un faux Drive : rien ne doit se perdre
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { ok } from './check.mjs';
const tmp = fs.mkdtempSync(os.tmpdir() + '/qal-sync-');
const drive = tmp + '/drive'; fs.mkdirSync(drive);
const dev = new URL('./device.mjs', import.meta.url).pathname;
let tick = 0;
const run = (who, action = 'none', arg = '') => JSON.parse(execFileSync(process.execPath, ['--no-warnings', dev, action, arg], { env: { ...process.env, QAL_LS: `${tmp}/${who}.json`, QAL_DRIVE: drive, QAL_TICK: String((tick += 100)) } }).toString().trim().split('\n').pop());
try {
  run('phone', 'profile', 'Lou');
  run('phone', 'food', 'Granola maison');
  run('phone', 'entry', 'Pâtes');
  let pc = run('pc');
  ok(pc.name === 'Lou' && pc.foods.includes('Granola maison') && pc.entries.includes('Pâtes'), 'le 2e appareil récupère profil, aliments perso et journal');
  run('pc', 'recipe', 'Dahl');
  run('pc', 'workout', '100');
  run('phone', 'entry', 'Yaourt');
  let ph = run('phone');
  pc = run('pc');
  ok(ph.recipes.includes('Dahl') && ph.workouts.includes(100) && ph.entries.length === 2, 'modifs des deux côtés : tout arrive sur le téléphone');
  ok(JSON.stringify({ ...ph, driveFiles: 0 }) === JSON.stringify({ ...pc, driveFiles: 0 }), 'les deux appareils ont exactement les mêmes données');
  run('pc', 'delentry', 'Pâtes');
  ph = run('phone');
  ok(!ph.entries.includes('Pâtes') && ph.entries.includes('Yaourt'), 'une suppression se propage sans effacer le reste');
  run('phone', 'goals', '2100');
  pc = run('pc');
  ok(pc.kcal === 2100, 'objectifs changés sur un appareil → appliqués sur l\'autre');
  // Deux appareils qui créent chacun un fichier (connexion simultanée) : fusion puis un seul fichier
  fs.rmSync(drive, { recursive: true }); fs.mkdirSync(drive);
  fs.rmSync(`${tmp}/phone.json`); fs.rmSync(`${tmp}/pc.json`);
  run('phone', 'food', 'A');
  const lone = fs.readdirSync(drive)[0];
  fs.renameSync(`${drive}/${lone}`, `${tmp}/keep.json`);
  run('pc', 'food', 'B');
  fs.renameSync(`${tmp}/keep.json`, `${drive}/${lone}`);
  ph = run('phone');
  ok(ph.foods.join() === 'A,B' && ph.driveFiles === 1, 'fichiers en double sur le Drive : fusionnés, un seul gardé');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
