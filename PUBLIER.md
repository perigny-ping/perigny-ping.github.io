# Publier le site sur internet

Le site est **100 % statique** : trois fichiers et un dossier d'images. Il n'y a rien à compiler,
aucune base de données, aucun serveur à louer. N'importe quel hébergement de fichiers suffit.

## Ce qu'il faut envoyer

Le dossier **`publication/`** contient exactement ce qu'il faut mettre en ligne :

```
publication/
  index.html
  .nojekyll
  assets/css/styles.css
  assets/js/data.js
  assets/js/charts.js
  assets/js/app.js
```

Soit **486 Ko** au total.

⚠️ **Ne publiez pas** le reste du dossier de travail : `tools/` contient les scripts de
récupération, les relevés bruts et surtout **`tools/.fftt-secret.json`** (la clé API du club).
Ce dossier ne doit jamais partir sur un serveur : la clé serait lisible par n'importe qui.
`mise-a-jour.cmd` n'a lui non plus aucun intérêt en ligne.

Les pages utilisent des adresses du type `monsite.fr/#/joueurs`. Ce format fonctionne sur
n'importe quel hébergeur, sans configuration particulière.

---

## Option A — Netlify Drop (le plus rapide, 2 minutes)

1. Ouvrir <https://app.netlify.com/drop>
2. Glisser-déposer le dossier **`publication`** dans la page.
3. C'est en ligne : Netlify donne une adresse du type `https://petit-nom-aleatoire.netlify.app`.

Pour garder le site et pouvoir le modifier plus tard, créez un compte gratuit (email ou GitHub) :
le site est alors conservé et vous pouvez le renommer (`perigny-ping.netlify.app`, par exemple).

**Mise à jour** : revenir sur le site dans Netlify, onglet *Deploys*, et glisser à nouveau le
dossier mis à jour. L'ancienne version est remplacée en quelques secondes.

---

## Option B — GitHub Pages (gratuit, durable, versionné)

Un peu plus technique, mais c'est la solution la plus solide : l'historique des versions est
conservé et la mise à jour peut être automatisée plus tard.

1. Créer un compte sur <https://github.com> puis un dépôt public nommé `perigny-ping`.
2. Dans le dépôt : *Add file* → *Upload files*, puis glisser **le contenu** du dossier
   `publication` (pas le dossier lui-même).
3. Aller dans *Settings* → *Pages*.
4. Section *Build and deployment* : source **Deploy from a branch**, branche `main`, dossier `/ (root)`.
5. Enregistrer. Au bout d'une minute, le site est en ligne sur
   `https://VOTRE-COMPTE.github.io/perigny-ping/`.

**Mise à jour** : remplacer `assets/js/data.js` dans le dépôt (*Add file* → *Upload files*),
puis valider. GitHub republie automatiquement.

> Si vous préférez une adresse plus courte, créez le dépôt sous le nom
> `VOTRE-COMPTE.github.io` : le site sera servi à la racine de ce domaine.

---

## Option C — l'hébergement du club

Si le club a déjà un nom de domaine et un hébergement (OVH, Ionos, o2switch…), envoyez le contenu
de `publication/` par FTP dans un sous-dossier, par exemple `/classements/`. Le site sera
accessible à `https://www.perigny-ping.net/classements/`.

Le domaine `perigny-ping.net` existe déjà mais redirige vers SportMember : il faudrait passer par
la personne qui gère ce domaine pour créer un sous-dossier ou un sous-domaine.

---

## Quelle option choisir ?

| | Mise en ligne | Compte | Adresse | Mise à jour |
|---|---|---|---|---|
| **Netlify Drop** | 2 min | facultatif | `*.netlify.app` | glisser-déposer |
| **GitHub Pages** | 15 min | requis | `*.github.io` | remplacer un fichier |
| **Hébergement club** | selon | déjà là | votre domaine | FTP |

Pour démarrer vite : **Netlify Drop**. Pour un site pérenne avec un vrai nom de domaine :
**GitHub Pages** puis un domaine personnalisé (`classements.perigny-ping.net`).

---

## Après la publication

`mise-a-jour.cmd` régénère automatiquement le dossier `publication/` à la fin de chaque mise à
jour : il n'y a plus qu'à renvoyer ce dossier sur l'hébergeur (glisser-déposer sur Netlify, ou
remplacer `data.js` sur GitHub).

Si vous préférez le faire à la main :

```powershell
# rafraîchir le dossier publication à partir des fichiers courants
Remove-Item publication -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory publication | Out-Null
Copy-Item index.html publication\
Copy-Item assets publication\assets -Recurse
Remove-Item 'publication\assets\js\data.js.bak' -Force -ErrorAction SilentlyContinue
New-Item -ItemType File -Path 'publication\.nojekyll' | Out-Null
```

---

## Point de vigilance : les données personnelles

Le site publie les **noms, prénoms, catégories, classements et numéros de licence** de
**111 licenciés**, dont une quarantaine de mineurs. Ces informations sont déjà publiques sur le
site de la fédération, mais les rassembler sur un site de club reste un traitement de données
personnelles.

Deux précautions simples :

- parler du site aux familles et au bureau du club avant sa mise en ligne ;
- si besoin, **masquer les numéros de licence** et/ou les prénoms des jeunes : c'est une
  modification de quelques lignes dans `assets/js/app.js`, à demander.

Un site associatif peut aussi mentionner ses statuts et un contact (l'email du président est
public sur le site de la FFTT).
