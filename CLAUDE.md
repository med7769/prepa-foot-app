# Prépa foot : appli de préparation et de suivi, saison 2026-2027

## Contexte
- Utilisateur : étudiant et footballeur (U20, parfois convoqué en seniors), avec cours,
  transports en commun et job étudiant. Code écrit par un étudiant en BTS SIO (SLAM).
- Objectif de l'appli : ouvrir l'appli dans le bus, voir sa journée en 5 secondes, cocher,
  saisir une douleur en moins de 20 secondes. Utilisée sur iPhone (PWA installée) et sur PC.
- Le dépôt est public : `data/defaults.json` ne contient que des données d'exemple.
  Les vrais réglages sont dans un export JSON personnel, jamais commité, importé dans l'appli.
  Ne jamais committer de nom, d'employeur, d'horaires réels ou de données de santé.

## Conventions
- Stack : HTML/CSS/JS sans framework, modules ES natifs, pas de build, pas de dépendance.
- Interface en français (traduite en anglais), code et commentaires en anglais. Tout texte affiché passe
  par `t('texte en français')` (`js/i18n.js`) ; son anglais va dans `js/lang-en.js`. Une phrase sans
  traduction reste en français. Les données sauvegardées (libellés, zones de douleur) restent en français.
- Code simple et lisible : expliquer les choix en 1-2 phrases, pas de sur-ingénierie.
- Mobile-first, mode sombre, gros boutons (au moins 52 px de haut), utilisable d'une main.
- Aucune valeur en dur : tout part de `data/defaults.json` et se modifie dans Réglages.
- Données locales (localStorage, une seule clé), export/import JSON. Comptes facultatifs (créés par
  l'admin dans Supabase, inscriptions fermées) avec synchro chiffrée de bout en bout : un seul mot de
  passe, PBKDF2(mot de passe, e-mail) donne le secret envoyé à Supabase et la clé AES-256-GCM, qui ne
  quitte pas l'appareil. Le serveur ne reçoit jamais de données ni de mot de passe en clair.
  Dans le dépôt : seulement l'adresse du projet et la clé publique (`server` dans `defaults.json`),
  publiques par conception, protégées par la RLS. Jamais la clé secrète/service_role ni la clé SMTP.
  Si le code va sur GitHub : uniquement des données d'exemple dedans.
- Aucun conseil médical : rester général, renvoyer vers l'ostéo ou le médecin.
- Pas de look « fait par l'IA » : voir les règles globales (pas de flèches décoratives,
  pas de `·`, pas de surtitres, pas de cartes partout, pas de bordure gauche colorée…).

## Architecture
- `index.html` : coquille (barre du haut, `<main id="view">`, barre d'onglets).
- `js/app.js` : routeur par hash (`#/jour`, `#/semaine?w=2026-12-07`, `#/seance/proprio?t=…`).
  Chaque vue est une fonction `render(el, { arg, query, refresh })`, qui peut renvoyer une
  fonction de nettoyage (minuteur, wake lock).
- `js/planner.js` : règles métier pures (semaine type + interrupteurs → tâches du jour,
  coucher, objectif d'eau, alertes). C'est ce qui est testé.
- `js/storage.js` : lecture/écriture de l'objet de données, export/import.
- `js/ui.js` : petits composants partagés (ligne de tâche, dialogues, toast).
- `js/views/*.js` : un fichier par écran. Réglages : liste de rubriques (`#/reglages`), une page par
  rubrique (`#/reglages/apparence`, `#/reglages/langue`...).
- `js/theme.js` : mode sombre/clair/auto et palettes (fond + couleur des boutons), `settings.theme`.
  `js/theme-boot.js` applique le dernier thème et la langue avant l'affichage.
- `sw.js` : cache hors ligne. **Tout nouveau fichier doit être ajouté à `FILES` et `VERSION`
  incrémentée**, sinon il ne marchera pas hors ligne.

## Modèle de données (localStorage, clé `foot-app-v1`)
- `settings`, `template` (semaine type), `circuits` (exercices) : copiés depuis `defaults.json`.
- `weeks["2026-12-07"]` (clé = lundi) : `toggles`, `status[taskId] = {state, reason, type, date}`,
  `transport[dayKey]`, `work[dayKey]`, `times[slot]`.
- `days["2026-12-07"]` : `waterMl`, `bedtime`, `wake`, `checks[itemId]`, `savedAt` (bouton
  « Enregistrer ma journée », ou `'23:59'`), `closedAt` (`'auto'` après minuit),
  `evening = {fatigue 1-10, soreness 0-3, mood 1-3, note, savedAt}` (bilan du soir).
- `updatedAt` (ms) : mis à jour par `store.update`, sert à la synchro pour savoir quel appareil a changé en dernier.
- Hors de `foot-app-v1`, jamais synchronisés ni exportés : `foot-app-sync` (session Supabase,
  propriétaire des données de l'appareil, dernier état synchronisé), `foot-app-backup` (version écartée lors d'un conflit), et la clé AES
  non extractible dans IndexedDB (`prepa-foot-keys`).
- `js/crypto.js` : chiffrement. `js/sync.js` : appels REST Supabase sans SDK, règle de décision
  `decide()` (testée), synchro après chaque changement, à l'ouverture et au retour du réseau.
  Table, règles d'accès et suppression de compte : `supabase/schema.sql`. Guide admin : `docs/synchro.md`.
- `js/views/login.js` (#/connexion : connexion, premier mot de passe, mot de passe oublié),
  `js/views/privacy.js` (#/confidentialite). Sans session ni choix « sans compte », toute route mène
  à #/connexion. Un autre utilisateur qui se connecte sur l'appareil repart de données vides.
- `js/prepa.js` : génère une prépa (réglages, semaine type, circuits) depuis les réponses du
  questionnaire `js/views/prepa-wizard.js` (#/creer-prepa, brouillon dans `foot-app-prepa-draft`).
  Règles pures et testées (`tests/prepa.test.js`) : séances hors jours de club, étalées, rien de lourd
  la veille d'un match, coucher et eau selon âge et poids. Exercices de salle et de course :
  `js/programmes.js`. Réponses gardées dans `settings.prepa` (`{skipped:true}` si reporté).
  `needsPrepa()` ouvre le questionnaire pour des données jamais utilisées ; une prépa existante est gardée.
  Interrupteurs de semaine : `settings.switches` (sinon ceux de la première version, `LEGACY_SWITCHES`).
  Jours : `leaveLabel`, `busy = [{kind:'cours'|'travail', start, end}]`. Types de séance perso : `gym`, `run`.
- `js/adapt.js` : le bilan du soir de la veille, la nuit et l'eau adaptent le jour suivant
  (journée allégée, coucher 30 min plus tôt, notes). `js/stats.js` : récap hebdo et séries.
- `logs` : `sessions` (fatigue), `weights`, `cardio`, `pains`.
- `work.shifts` : planning de travail importé d'un `.ics`, `{date, start, end}` en heure
  locale. Un créneau coche « Taff » (sauf si l'interrupteur de la semaine dit le contraire),
  choisit le transport marqué `"work": true` et déclenche une alerte s'il chevauche le foot.
  Le vrai planning n'est jamais commité (`*.ics` est dans `.gitignore`).

## Commandes
- `npm start` : serveur local sur http://localhost:8080 (sans dépendance).
- `npm test` : tests de `planner.js`, `prepa.js`, des règles de douleur et de la synchro avec `node --test`.
- Déploiement : push sur `main` du dépôt public `prepa-foot-app` (remote `origin`), GitHub Pages
  sert la racine. Commits signés avec l'adresse noreply GitHub, jamais l'e-mail perso ou de l'école.

## Plus tard (pas en V1)
Import automatique d'horaires externes, notifications push, import Apple Santé.
