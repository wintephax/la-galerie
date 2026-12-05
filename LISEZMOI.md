# La Galerie, le site en ligne

Le site du restaurant (toile infinie, carte sur la planche, porte et cartes postales, plage, jour et nuit)
et son back-office pour téléphone, prêts pour Cloudflare (offre gratuite).

## Ce qu'il y a dedans

| Dossier | Rôle |
|---|---|
| `public/` | Le site tel que les visiteurs le voient. `public/admin/` est le back-office. |
| `src/index.js` | Le petit serveur : contenu publié, photos, mot de passe. |
| `src/defaut.js` | Le contenu de départ (la vraie carte et des exemples), utilisé tant que rien n'a été publié. |
| `outils/` | Outils pour fabriquer la planche (pas mis en ligne). |
| `wrangler.jsonc` | Les réglages Cloudflare. |

## Comment ça marche

- Le patron ouvre `https://<le-site>/admin/` sur son téléphone, entre le mot de passe une fois (il reste connecté 2 mois).
- Il change la carte, les affiches, la galerie, les horaires… puis appuie sur **Publier**.
- Le site lit le contenu publié à chaque visite (`/contenu`) : pas besoin de redéployer.
- Les photos envoyées depuis le téléphone sont réduites à 1600 px et gardées sur Cloudflare (KV).
- Le serveur garde aussi la version publiée juste avant (`contenu:precedent`), en cas d'erreur.

## Mise en ligne (une seule fois)

1. Créer un compte gratuit sur cloudflare.com.
2. Workers & Pages → Créer → Importer un dépôt GitHub → choisir le dépôt du site. Laisser les réglages proposés
   (commande de déploiement : `npx wrangler deploy`).
3. Au premier déploiement, Cloudflare crée tout seul l'espace de stockage `LAGALERIE`.
4. Dans le Worker → Paramètres → Variables et secrets : ajouter un **secret** `MOT_DE_PASSE` (le mot de passe du back-office).
5. Ensuite, chaque changement poussé sur GitHub est mis en ligne automatiquement.
6. Plus tard : brancher le nom de domaine (Paramètres → Domaines et routes).

## Essayer sur un ordinateur

```
npm install
echo MOT_DE_PASSE=essai > .dev.vars
npx wrangler dev
```
puis ouvrir http://localhost:8787 (le site) et http://localhost:8787/admin/ (mot de passe : essai).
