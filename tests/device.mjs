// Un « appareil » : son propre localStorage (QAL_LS) + un faux Google Drive partagé (QAL_DRIVE, un dossier).
// Usage : node tests/device.mjs <action> [arg]  → fait l'action, synchronise, affiche l'état en JSON.
import './env.mjs';
import fs from 'node:fs';
const D = process.env.QAL_DRIVE;
const files = () => fs.readdirSync(D).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(`${D}/${f}`, 'utf8')));
const write = (f) => fs.writeFileSync(`${D}/${f.id}.json`, JSON.stringify(f));
const res = (body, status = 200) => ({ ok: status < 300, status, json: async () => JSON.parse(body), text: async () => body });
let tick = +(process.env.QAL_TICK || 0);
const stamp = () => new Date(Date.UTC(2026, 0, 1) + ++tick * 1000 + Math.random() * 999).toISOString();
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url), m = opts.method || 'GET';
  if (m === 'GET' && u.pathname === '/drive/v3/files') return res(JSON.stringify({ files: files().map(({ data, ...f }) => f) }));
  let id = u.pathname.match(/files\/([^/]+)$/)?.[1];
  if (m === 'GET' && id) return res(files().find((f) => f.id === id)?.data ?? '');
  if (m === 'PATCH') { const f = files().find((x) => x.id === id); write({ ...f, data: opts.body, modifiedTime: stamp() }); return res(JSON.stringify({ id, modifiedTime: stamp() })); }
  if (m === 'POST') {
    id = 'f' + Math.random().toString(36).slice(2, 8);
    const body = opts.body.split('\r\n\r\n')[2].split('\r\n--')[0];
    const t = stamp();
    write({ id, createdTime: t, modifiedTime: t, data: body });
    return res(JSON.stringify({ id, modifiedTime: t }));
  }
  if (m === 'DELETE') { fs.rmSync(`${D}/${id}.json`); return res('{}'); }
  return res('', 404);
};
localStorage.setItem('qal:gtoken', JSON.stringify({ token: 'test', exp: Date.now() + 3600e3 }));
const S = await import('../js/store.js');
const drive = await import('../js/drive.js');
S.setMeta({ driveConnected: true });
const [action, arg] = process.argv.slice(2);
if (action === 'profile') S.setProfile({ name: arg, weight: 70 });
if (action === 'goals') S.setGoals({ kcal: +arg, prot: 120, carb: 250, fat: 70 });
if (action === 'food') S.saveCustomFood({ name: arg, kcal: 100, prot: 5, carb: 10, fat: 3 });
if (action === 'entry') S.addEntry({ date: '2026-12-08', meal: 'lunch', food: { name: arg, kcal: 200, prot: 10, carb: 20, fat: 8 }, grams: 100 });
if (action === 'delentry') { const e = Object.values(S.getState().entries).find((x) => x.food?.name === arg || x.name === arg); S.deleteEntry(e.id); }
if (action === 'workout') S.saveWorkout({ date: '2026-12-08', activity: 'muscu', minutes: 45, lifts: [{ ex: 'squat', sets: [{ kg: +arg, reps: 5 }] }] });
if (action === 'recipe') S.saveRecipe({ name: arg, portions: 2, ingredients: [] });
await drive.sync();
const st = S.getState();
const live = (k) => Object.values(st[k] || {}).filter((x) => !x.deleted);
console.log(JSON.stringify({
  name: st.profile?.name, kcal: st.goals?.kcal,
  foods: live('foods').map((f) => f.name).sort(), entries: live('entries').map((e) => e.food?.name || e.name).sort(),
  workouts: live('workouts').map((w) => w.lifts?.[0]?.sets?.[0]?.kg).sort(), recipes: live('recipes').map((r) => r.name).sort(),
  driveFiles: fs.readdirSync(D).length,
}));
