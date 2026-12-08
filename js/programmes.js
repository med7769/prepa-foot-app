// Exercise library used by the prépa generator (js/prepa.js), on top of the
// circuits of data/defaults.json (bodyweight strength, prevention, stretching, cardio).
// General programmes for healthy people: no medical advice here.
// Texts are in French (they are saved in the data); js/lang-en.js translates them.

const WARM_UP = { name: 'Échauffement (vélo, rameur ou marche rapide)', sets: 1, reps: '5', unit: 'min' };

// Gym: the sets, reps and rest are filled in by the generator, from the goal and the level.
const lift = (name, extra = {}) => ({ name, lift: true, ...extra });

export const GYM_CIRCUITS = [
  { id: 'salle-full-a', group: 'Salle', name: 'Corps entier A', exercises: [
    WARM_UP,
    lift('Squat (barre ou haltères)', { note: 'Dos droit, genoux dans l\'axe des pieds.' }),
    lift('Développé couché (barre ou haltères)'),
    lift('Rowing haltère', { perSide: true }),
    lift('Fentes marchées', { perSide: true }),
    { name: 'Planche', sets: 3, reps: '30', unit: 's' },
  ] },
  { id: 'salle-full-b', group: 'Salle', name: 'Corps entier B', exercises: [
    WARM_UP,
    lift('Soulevé de terre jambes tendues (haltères)', { note: 'Charge légère au début : le dos reste plat.' }),
    lift('Développé militaire (haltères)'),
    lift('Tirage vertical à la poulie'),
    lift('Presse à cuisses'),
    { name: 'Relevés de jambes allongé', sets: 3, reps: '12', unit: 'reps' },
  ] },
  { id: 'salle-haut-a', group: 'Salle', name: 'Haut du corps A', exercises: [
    WARM_UP,
    lift('Développé couché (barre ou haltères)'),
    lift('Rowing barre'),
    lift('Développé militaire (haltères)'),
    lift('Tirage vertical à la poulie'),
    lift('Curl biceps'),
    lift('Extension triceps à la poulie'),
  ] },
  { id: 'salle-bas-a', group: 'Salle', name: 'Bas du corps A', exercises: [
    WARM_UP,
    lift('Squat (barre ou haltères)', { note: 'Dos droit, genoux dans l\'axe des pieds.' }),
    lift('Soulevé de terre jambes tendues (haltères)'),
    lift('Fentes bulgares', { perSide: true }),
    lift('Leg curl'),
    lift('Mollets debout'),
    { name: 'Planche', sets: 3, reps: '30', unit: 's' },
  ] },
  { id: 'salle-haut-b', group: 'Salle', name: 'Haut du corps B', exercises: [
    WARM_UP,
    lift('Développé incliné (haltères)'),
    lift('Tractions (ou tractions assistées)'),
    lift('Élévations latérales'),
    lift('Rowing assis à la poulie'),
    lift('Curl marteau'),
    lift('Dips (ou dips assistés)'),
  ] },
  { id: 'salle-bas-b', group: 'Salle', name: 'Bas du corps B', exercises: [
    WARM_UP,
    lift('Presse à cuisses'),
    lift('Hip thrust (barre)'),
    lift('Leg extension'),
    lift('Fentes marchées', { perSide: true }),
    lift('Mollets assis'),
    { name: 'Relevés de jambes allongé', sets: 3, reps: '12', unit: 'reps' },
  ] },
];

// Sets, reps and rest (seconds) for each gym goal, at the intermediate level.
export const GYM_SCHEMES = {
  muscle: { sets: 3, reps: '8-12', rest: 90 },
  force: { sets: 4, reps: '4-6', rest: 150 },
  poids: { sets: 3, reps: '12-15', rest: 60 },
  forme: { sets: 3, reps: '10-12', rest: 60 },
};

// Team sports: speed and power, without equipment.
export const SPEED_CIRCUIT = { id: 'vitesse', group: 'Vitesse', name: 'Vitesse et explosivité', rest: 60, exercises: [
  { name: 'Footing d\'échauffement', sets: 1, reps: '10', unit: 'min' },
  { name: 'Montées de genoux sur place', sets: 2, reps: '20', unit: 's' },
  { name: 'Sprints', sets: 6, reps: '20', unit: 'm', note: 'Retour en marchant. Arrête la série si tu sens une douleur.' },
  { name: 'Squats sautés', sets: 3, reps: '8', unit: 'reps' },
  { name: 'Bonds latéraux', sets: 3, reps: '8', unit: 'reps', perSide: true },
] };

// Running.
export const RUN_CIRCUITS = {
  walkRun: { id: 'course-marche', group: 'Course', name: 'Course et marche', rest: 0, exercises: [
    { name: 'Marche rapide', sets: 1, reps: '5', unit: 'min' },
    { name: '1 min de course lente, 2 min de marche', sets: 8, reps: '3', unit: 'min',
      progression: 'Chaque semaine : 30 s de course en plus, 30 s de marche en moins.' },
    { name: 'Marche de retour au calme', sets: 1, reps: '5', unit: 'min' },
  ] },
  easy: (minutes) => ({ id: 'footing-facile', group: 'Course', name: 'Footing facile', rest: 0, exercises: [
    { name: 'Course en aisance : tu peux parler en courant', sets: 1, reps: String(minutes), unit: 'min' },
  ] }),
  intervals: (reps) => ({ id: 'fractionne-course', group: 'Course', name: 'Fractionné', rest: 90, exercises: [
    { name: 'Footing d\'échauffement', sets: 1, reps: '15', unit: 'min' },
    { name: 'Fraction rapide (difficile mais régulier)', sets: reps, reps: '400', unit: 'm', note: '90 s de marche ou trot entre deux.' },
    { name: 'Footing de retour au calme', sets: 1, reps: '10', unit: 'min' },
  ] }),
  long: (minutes) => ({ id: 'sortie-longue', group: 'Course', name: 'Sortie longue', rest: 0, exercises: [
    { name: 'Course lente et régulière', sets: 1, reps: String(minutes), unit: 'min',
      progression: '+5 min par semaine, puis une semaine plus légère toutes les 4 semaines.' },
  ] }),
  strength: { id: 'renfo-coureur', group: 'Course', name: 'Renforcement du coureur', rest: 45, exercises: [
    { name: 'Squats', sets: 3, reps: '15', unit: 'reps' },
    { name: 'Fentes avant', sets: 3, reps: '10', unit: 'reps', perSide: true },
    { name: 'Montées de mollets', sets: 3, reps: '20', unit: 'reps' },
    { name: 'Pont fessier', sets: 3, reps: '15', unit: 'reps' },
    { name: 'Planche', sets: 3, reps: '30', unit: 's' },
    { name: 'Gainage latéral', sets: 2, reps: '20', unit: 's', perSide: true },
  ] },
};
