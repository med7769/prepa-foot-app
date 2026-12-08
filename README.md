# Prépa foot

Appli web (PWA) de préparation et de suivi foot pour la saison 2026-2027 : semaine adaptée
aux matchs et aux transports, séances guidées avec minuteur, checklist du jour, suivi du
poids, de la fatigue et du cardio, carnet de douleurs avec résumé pour l'ostéo.

Les données restent sur l'appareil (localStorage). En option, chaque joueur peut avoir un compte
pour retrouver son suivi sur tous ses appareils, chiffré de bout en bout : voir
[docs/synchro.md](docs/synchro.md).

## Installer
- **iPhone** : ouvrir l'adresse du site dans Safari, bouton Partager, « Sur l'écran d'accueil ».
- **PC** : ouvrir l'adresse dans Chrome ou Edge, icône « Installer l'application » dans la barre d'adresse.

L'appli fonctionne ensuite hors ligne.

## Passer ses données d'un appareil à l'autre
- Automatiquement : avec un compte (synchro chiffrée), voir [docs/synchro.md](docs/synchro.md).
- À la main : Réglages, « Exporter (JSON) » sur le premier appareil, puis « Importer » sur le second.
  L'import remplace les données de l'appareil qui le reçoit.

## Développement
```
npm start   # http://localhost:8080 (serveur sans dépendance)
npm test    # tests des règles métier (node --test)
```
Voir `CLAUDE.md` pour l'architecture et les conventions.
