# Comptes et synchro chiffrée : guide pour la personne qui gère l'appli

Chaque joueur a son compte : il retrouve son suivi sur son téléphone et son ordinateur.
Ses données sont chiffrées sur son appareil avec une clé tirée de son mot de passe.
Supabase et toi ne voyez que son e-mail, une date et un bloc illisible.

Les inscriptions sont fermées : c'est toi qui crées les comptes.

## 1. Mise en place (une seule fois)

### Le projet et la table
1. Projet Supabase en Europe, double authentification activée sur ton compte Supabase.
2. **SQL Editor** : colle [`supabase/schema.sql`](../supabase/schema.sql), puis **Run**.
   Si tu l'avais déjà lancé avant, lance seulement [`supabase/update-2-comptes.sql`](../supabase/update-2-comptes.sql).
3. **Authentication**, puis **Sign In / Providers** : **Allow new users to sign up** désactivé, **Email** activé.

### L'adresse de retour des e-mails
**Authentication**, puis **URL Configuration** :
- **Site URL** : `https://med7769.github.io/prepa-foot-app/`
- **Redirect URLs** : ajoute la même adresse.

### L'envoi d'e-mails (invitations et mot de passe oublié)
L'envoi intégré à Supabase n'écrit qu'aux membres de ton organisation Supabase. Pour écrire aux joueurs,
branche un service gratuit, par exemple Brevo (300 e-mails par jour gratuits) :
1. Crée un compte sur [brevo.com](https://www.brevo.com), puis **SMTP & API**, puis **SMTP** : note le serveur
   (`smtp-relay.brevo.com`), le port (`587`), l'identifiant et génère une **clé SMTP**.
2. Dans Brevo, vérifie l'adresse d'expédition (Senders) : ton adresse e-mail.
3. Dans Supabase : **Authentication**, puis **Emails**, puis **SMTP Settings** : active **Custom SMTP** et remplis
   avec ces informations. Expéditeur : ton adresse vérifiée, nom : « Prépa foot ».
4. Facultatif : dans **Emails**, puis **Templates**, traduis les modèles « Invite user » et « Reset password » en français.

La clé SMTP est un secret : elle ne va que dans Supabase, jamais dans l'appli ni dans le dépôt.

## 2. Ajouter un joueur

Deux façons, dans **Authentication**, puis **Users**, puis **Add user** :

- **Send invitation** (avec l'envoi d'e-mails branché) : tape son e-mail. Il reçoit un lien, l'ouvre,
  et l'appli lui demande de choisir son mot de passe. Le plus simple pour lui.
- **Create new user** : son e-mail et un **mot de passe provisoire**, coche **Auto Confirm User**.
  Donne-lui ce mot de passe en main propre ou par message privé. À sa première connexion, l'appli lui
  demande de choisir le sien : le mot de passe provisoire ne sert plus après.

Dans les deux cas, il coche l'accord pour le stockage de ses données (données de santé) et confirme
avoir 15 ans ou plus, ou l'accord d'un parent.

## 3. Ce que tu peux et ne peux pas faire

- Tu vois la liste des comptes (e-mails) et la date de dernière mise à jour de chacun.
- Tu **ne peux pas** lire leurs données ni leur mot de passe : c'est voulu.
- Un joueur peut supprimer son compte lui-même (Réglages, puis Supprimer mon compte). Tu peux aussi le faire :
  **Users**, puis la ligne, puis **Delete user** : sa copie en ligne est effacée avec.
- Mot de passe oublié : il utilise « Mot de passe oublié ? » sur la page de connexion. Comme la clé vient
  du mot de passe, l'ancienne copie en ligne ne peut plus être ouverte : c'est l'appareil où il choisit le
  nouveau mot de passe qui la remplace. Ses appareils gardent leurs données.

## 4. Tes obligations

Tu stockes des données de santé d'autres personnes : même chiffrées, tu en es responsable.
- Les joueurs donnent leur accord dans l'appli, et la page « Confidentialité » explique tout.
- Supprime les comptes des joueurs qui quittent le club ou qui le demandent.
- Ne donne jamais la clé **secret** ou **service_role** à personne, et ne la mets jamais dans l'appli.
- Garde la double authentification sur ton compte Supabase.

## Bon à savoir

- Projet gratuit : Supabase le met en pause après une semaine sans aucune activité. Relance-le depuis le
  tableau de bord si besoin.
- Synchro : quelques secondes après chaque saisie, à chaque ouverture, et avec « Synchroniser maintenant ».
  Si un joueur saisit sur deux appareils sans réseau, la saisie la plus récente gagne et l'autre est gardée
  en sauvegarde dans Réglages.
