// Petit outil d'assertion : affiche OK/FAIL et sort en erreur si un test échoue
let fails = 0;
export function ok(cond, msg) { console.log((cond ? '  OK   ' : '  FAIL ') + msg); if (!cond) { fails++; process.exitCode = 1; } }
export const failures = () => fails;
