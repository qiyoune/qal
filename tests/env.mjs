// Environnement « navigateur » minimal pour faire tourner les modules de l'appli dans Node.
// QAL_LS=<fichier> : le localStorage de l'appareil est gardé dans ce fichier (un appareil = un fichier).
import fs from 'node:fs';
const file = process.env.QAL_LS;
const mem = new Map(Object.entries(file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}));
const persist = () => file && fs.writeFileSync(file, JSON.stringify(Object.fromEntries(mem)));
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); persist(); },
  removeItem: (k) => { mem.delete(k); persist(); },
};
globalThis.window ??= globalThis;
