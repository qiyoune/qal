// Objectifs ajustés à l'entraînement, bilan de la semaine, séances notées par l'IA
import './env.mjs';
import { ok } from './check.mjs';
const S = await import('../js/store.js');
const { dateStr, addDays } = await import('../js/ui.js');
const G = await import('../js/goals.js');
const A = await import('../js/aiactions.js');
const L = await import('../js/training/lifts.js');
const today = dateStr();
S.setProfile({ name: 'Test', weight: 80, trainFreq: 2, goal: 'gain' });
S.setGoals({ kcal: 2500, prot: 160, carb: 300, fat: 70 });

ok(G.goalsFor(today).kcal === 2500 && !G.cycleInfo().active, 'pas de séance notée : objectif fixe');
S.saveWorkout({ date: addDays(today, -2), activity: 'muscu', minutes: 60, level: 'medium', lifts: [{ ex: 'squat', sets: [{ kg: 100, reps: 5 }] }] });
const c = G.cycleInfo();
const train = G.goalsFor(addDays(today, -2)), rest = G.goalsFor(addDays(today, -1));
ok(c.active && train.kcal === 2500 + c.bonus && rest.kcal === 2500 - c.malus, `jour de séance +${c.bonus}, jour de repos −${c.malus}`);
ok(Math.abs(c.bonus * c.per - c.malus * (7 - c.per)) < 8, 'même total sur la semaine');
ok(train.carb > 300 && train.prot === 160, 'le surplus des jours de séance va dans les glucides');
S.setPrefs({ cycle: false });
ok(G.goalsFor(addDays(today, -2)).kcal === 2500, 'réglage désactivé : objectif fixe');
S.setPrefs({ cycle: true });

ok(G.protTarget()[0] === 1.6 && Math.abs(G.protPerKg(160) - 2) < 1e-9, 'repère protéines en g/kg (muscu → 1,6–2,2)');
S.addEntry({ date: addDays(today, -1), meal: 'lunch', food: { name: 'Riz', per100: { kcal: 130, prot: 2.7, carb: 28, fat: 0.3 } }, grams: 1000 });
S.addEntry({ date: today, meal: 'lunch', food: { name: 'Pas compté', per100: { kcal: 100 } }, grams: 100 });
const w = G.periodStats(today, 7);
ok(w.days === 1 && w.kcal === 1300 && w.sessions === 1 && w.tonnage === 500, `moyenne 7 j sans aujourd'hui (${w.kcal} kcal, ${w.sessions} séance)`);

ok(L.matchExercise('développé couché') === 'bench' && L.matchExercise('DC') === 'bench' && L.matchExercise('tractions lestées') === 'pullup' && L.matchExercise('squat') === 'squat', 'noms d\'exercices reconnus (dc, tractions lestées…)');
ok(L.matchExercise('machine bizarre du club') === null, 'exercice inconnu → pas de faux rapprochement');

const [p] = await A.resolveCalls([{ name: 'log_workout', args: { activity: 'muscu', exercises: [
  { name: 'Squat', muscle: 'quadri', sets: [{ kg: 80, reps: 8 }, { kg: 80, reps: 8 }, { kg: 80, reps: 8 }] },
  { name: 'Pendulum', muscle: 'quadri', sets: [{ kg: 60, reps: 10 }, { kg: 0, reps: 0 }] },
] } }]);
ok(p?.type === 'workout' && p.lifts.length === 2 && p.lifts[0].ex === 'squat' && !p.lifts[1].ex && p.lifts[1].sets.length === 1, 'séance racontée à l\'IA : exercices reconnus, séries vides retirées');
ok(A.canApply(p) && /noter une séance/.test(A.proposalHtml(p)), 'carte de validation affichée');
A.applyProposal(p);
const mine = S.listWorkouts().filter((x) => x.date === today);
ok(mine.length === 1 && mine[0].lifts.length === 2 && L.allExercises().some((x) => x.name === 'Pendulum'), 'séance enregistrée, nouvel exercice créé');
const [p2] = await A.resolveCalls([{ name: 'log_workout', args: { activity: 'muscu', exercises: [{ name: 'squat', sets: [{ kg: 85, reps: 5 }] }, { name: 'pendulum', sets: [{ kg: 70, reps: 8 }] }] } }]);
A.applyProposal(p2);
const after = S.listWorkouts().filter((x) => x.date === today);
const sq = after[0].lifts.find((l) => l.ex === 'squat');
ok(after.length === 1 && sq.sets.length === 4 && after[0].lifts.length === 2 && L.allExercises().filter((x) => x.name === 'Pendulum').length === 1, 'même jour : séries ajoutées à la séance, pas de doublon');
const [run] = await A.resolveCalls([{ name: 'log_workout', args: { activity: 'run', minutes: 28, distance_km: 5, level: 'medium' } }]);
A.applyProposal(run);
const r = S.listWorkouts().find((x) => x.activity === 'run');
ok(r && r.minutes === 28 && r.distance === 5 && r.kcal > 0, `course notée (5 km, 28 min, ~${r?.kcal} kcal)`);
ok(/séance run/.test(A.proposalSummary({ ...run, status: 'applied' })), 'résumé de l\'action pour la suite de la conversation');
