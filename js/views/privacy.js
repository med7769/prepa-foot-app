// "Confidentialité" page: what is stored, where, who can read it, how to delete it.
// Plain text, readable before creating a password (linked from the sign-in page).

import { t } from '../i18n.js';

const POINTS = [
  ['Ce qui est stocké :', 'ton adresse e-mail (pour te connecter) et une copie chiffrée de tes données de suivi : programme, séances, eau, sommeil, fatigue, poids, douleurs, notes.'],
  ['Qui peut les lire :', "toi seul. Elles sont chiffrées sur ton appareil (AES-256) avec une clé tirée de ton mot de passe, avant d'être envoyées. Ni Supabase ni la personne qui gère l'appli ne peuvent les lire : ils ne voient que ton e-mail, la date de la dernière mise à jour et un bloc illisible."],
  ['Ton mot de passe', "n'est jamais envoyé tel quel : le serveur reçoit seulement une empreinte calculée à partir de lui."],
  ['Pourquoi :', 'uniquement pour te permettre de retrouver ton suivi sur tes appareils, avec ton accord (case cochée au moment de choisir ton mot de passe). Aucune publicité, aucun traceur, aucune revente.'],
  ['Combien de temps :', 'tant que ton compte existe.'],
  ['Tes droits :', "dans Réglages, tu peux exporter tes données et supprimer ton compte : la copie en ligne est alors effacée tout de suite. Pour toute question, adresse-toi à la personne qui t'a créé ton compte."],
  ['Moins de 15 ans :', "il faut l'accord d'un parent pour utiliser un compte."],
];

export function renderPrivacy(el) {
  el.innerHTML = `
    <h1>${t('Tes données')}</h1>

    <h2>${t('Sans compte')}</h2>
    <p>${t("Tout reste dans le navigateur de ton appareil. Rien n'est envoyé nulle part, sauf si tu exportes un fichier toi-même.")}</p>

    <h2>${t('Avec un compte')}</h2>
    <p>${t('Pour retrouver ton suivi sur plusieurs appareils, une copie de tes données est gardée en ligne, chez Supabase, sur des serveurs situés en Irlande (Union européenne).')}</p>
    <ul>
      ${POINTS.map(([title, text]) => `<li><strong>${t(title)}</strong> ${t(text)}</li>`).join('')}
    </ul>

    <h2>${t('Conseils')}</h2>
    <p>${t("Verrouille ton téléphone (code et Face ID) : sur l'appareil, les données sont lisibles par qui l'a en main. Sur un ordinateur partagé, déconnecte-toi en effaçant les données de l'appareil.")}</p>
    <p class="muted">${t('Cette appli ne donne aucun conseil médical : pour une douleur, parles-en à ton ostéo ou à ton médecin.')}</p>
    <p><a class="btn ghost" href="#/jour" data-back>${t('Retour')}</a></p>`;

  el.querySelector('[data-back]').addEventListener('click', (e) => {
    e.preventDefault();
    if (history.length > 1) history.back();
    else location.hash = '#/jour';
  });
  return null;
}
