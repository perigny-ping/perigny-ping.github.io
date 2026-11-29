# Périgny Ping — classements, progression et résultats

Site web du club de tennis de table **Périgny Ping** (FFTT n° 10170042 — Périgny, Charente-Maritime).
Il présente les **111 licenciés** du club avec leurs **points FFTT réels**, leur progression, et le
**détail de leurs matchs** de la saison 2026-2027 : compétitions, adversaires, points gagnés et perfs.

Le site est **statique** : pas de serveur, pas de base de données, pas d'installation.
Il suffit d'ouvrir `index.html` dans un navigateur.

Pour le mettre en ligne, voir **[PUBLIER.md](PUBLIER.md)** : le dossier `publication/` est prêt à
être envoyé tel quel (Netlify Drop, GitHub Pages ou hébergement du club).

## Aperçu

![Page d'accueil](apercu-accueil.png)

![Compétitions](apercu-competitions.png)

![Fiche joueur](apercu-joueur.png)

---

## D'où viennent les chiffres

Toutes les données sont **réelles** et proviennent de la fédération, via
[PingPocket — Périgny Ping](https://www.pingpocket.fr/app/fftt/clubs/10170042/licencies).

Relevé du **28 novembre 2026** (phase 1 de la saison 2026-2027) :

- **111 licenciés**, 66 en licence compétition
- **13 compétitions** : championnat par équipes (5 journées), critérium fédéral (2 tours),
  championnat jeunes, championnat vétérans, 4 tournois
- **921 matchs** disputés, 540 victoires, 381 défaites
- **124 perfs** et 128 contre-perfs

### Les termes employés

| Terme | Signification |
|---|---|
| **Points officiels (phase 1)** | Le classement de référence en début de phase, celui qui sert à composer les équipes. |
| **Points mensuels** | Les points recalculés chaque mois avec les matchs joués. C'est le chiffre affiché comme « points actuels ». |
| **Progression** | La différence entre les deux, depuis le début de la saison. |
| **Points d'un match** | La valeur attribuée par la FFTT à ce match. Une victoire rapporte, une défaite coûte. |
| **Perf** | Victoire contre un adversaire mieux classé que le joueur (sur la base des points actuels). |
| **Écart** | Différence de points entre l'adversaire et le joueur ; positif = adversaire mieux classé. |

Un joueur à 500 points est **non classé** (NC) au sens FFTT ; au-delà, il est classé 5, 6, 7… 14.

> Le cumul des points de matchs ne correspond pas toujours à la progression du classement : la FFTT
> applique ses propres règles (matchs retenus, plafonds). Les deux chiffres sont affichés séparément.

---

## Les pages

| Page | Contenu |
|---|---|
| **Accueil** | Chiffres clés, meilleure progression, répartition des classements, top des progressions, dernières compétitions, mieux classés. |
| **Joueurs** | Les 111 licenciés, recherche, filtres (Seniors / Vétérans / Jeunes, compétition / loisir) et tri. |
| **Classements** | Le classement complet du club, du 1er au 111e, filtrable. |
| **Compétitions** | Les épreuves **à venir** (avec compte à rebours et lieu), puis les 13 compétitions déjà jouées avec le bilan du club et le détail de chaque épreuve. |
| **Fiche joueur** | Points, progression, rang, **courbe de classement de toute sa carrière**, et toutes ses compétitions avec le détail des matchs (adversaire, classement, écart, points, résultat, perf). |

---

## Calendrier et lieux

Le bloc `evenements` de `assets/js/data.js` contient les épreuves **à venir**, reprises du
[calendrier du comité départemental 17](https://cdtt17.fr/Calendrier/) : journées de championnat,
tours de critérium et tournois homologués. Le site affiche un compte à rebours et masque
automatiquement les épreuves passées.

Les lieux renseignés viennent des affiches des tournois et des pages du CD17 :

- **Tournois** : Saintes (Salle E. Matarasso), Bazeilles, Fontenay-le-Comte, Fouras, Surgères,
  Saint-Palais-sur-Mer (Salle omnisports Dominique Rocheteau).
- **Critérium fédéral** : les salles dépendent de la division (Saintes, Cozes, Fouras, Gémozac,
  Périgny). Le tour 4 du 7 mars 2027 est organisé à Périgny, au Gymnase du Stade.
- **Championnat par équipes** : pas de lieu unique. Chaque journée se joue dans la salle du club
  qui reçoit, et cette information ne figure pas dans l'historique publié par la FFTT. Le site
  l'indique explicitement plutôt que d'afficher un lieu approximatif.

Pour ajouter une épreuve à venir, complétez simplement le tableau `EVENEMENTS` en haut de
`tools/build-data.mjs`, puis relancez `node tools/build-data.mjs`.

---

## Comment les données circulent

```
API FFTT ─┐
          ├─►  data/perigny.db  ──►  assets/js/data.js  ──►  publication/
PingPocket┘     (SQLite)              (build)                (site)
```

1. **`tools/refresh.mjs`** interroge l'API FFTT et empile les données dans une base SQLite.
2. **`tools/build-data.mjs`** lit la base et écrit `data.js`.
3. Le dossier `publication/` est recopié pour la mise en ligne.

## La base de données

`data/perigny.db` (SQLite, intégré à Node, aucune dépendance) contient :

| Table | Contenu |
|---|---|
| `joueurs` | licenciés, catégorie, type de licence, points officiels et mensuels |
| `historique` | classement de carrière, un relevé par saison et par phase |
| `parties` | tous les matchs : date, épreuve, adversaire, résultat, points gagnés |
| `adversaires` | points et club des adversaires rencontrés |
| `meta` | horodatage du dernier rafraîchissement, erreurs |
| `ignorees` | licences non renouvelées, écartées des appels suivants |

**Rien n'est jamais supprimé.** Chaque écriture est un `INSERT … ON CONFLICT DO UPDATE` : si une
récupération échoue, les lignes précédentes restent en place et le site continue d'afficher la
dernière version connue. Le script indique alors le nombre d'erreurs sans interrompre le reste.

## Mettre à jour le site

**En un clic** : double-cliquez sur **`mise-a-jour.cmd`** (ajoutez `--silencieux` pour une
exécution planifiée, sans pause finale).

```bash
node tools/refresh.mjs     # met la base à jour (API FFTT)
node tools/build-data.mjs  # régénère assets/js/data.js
```

### Le rafraîchissement est incrémental

- **1 seul appel API** quand rien n'a changé : la liste du club est comparée aux points en base.
- Seules les fiches dont les points ont bougé sont réinterrogées (fiche, historique, matchs).
- Les **points gagnés par match** ne sont pas fournis par l'API : ils sont lus sur PingPocket,
  uniquement pour les matchs qui n'en ont pas encore. Quand il n'y en a pas, Chrome n'est pas lancé.
- Les points des adversaires sont revérifiés au-delà de **24 heures**, conformément à la règle de
  conservation des données de la FFTT.

### Les points gagnés par match

L'API FFTT ne donne pas les points attribués à chaque match. Deux sources se complètent :

1. **PingPocket** fournit la valeur exacte publiée par la fédération.
2. **Le barème officiel FFTT 2026/2027** (table des échanges de points, `tools/bareme.mjs`) sert
   d'estimation quand PingPocket n'a pas encore publié le match. Le site affiche alors un « ≈ ».

Le barème a été testé sur les 870 matchs déjà connus : il reproduit exactement **63 %** des valeurs.
L'écart vient du fait que la fédération compare les points des deux joueurs **au moment du match** ;
l'API donne le classement de l'adversaire à cette date, mais pas celui du joueur, et le
reconstituer depuis le total actuel dérive (dérives de classement, matchs non retenus). Le calcul
seul n'est donc pas fiable à 100 %, d'où le maintien de PingPocket comme source de vérité.

Un rafraîchissement « à vide » prend quelques secondes et un seul appel ; après un week-end de
compétition, comptez 1 à 3 minutes.

Pour tout revérifier de zéro : `node tools/refresh.mjs --complet`.

## Publication automatique

Le site est statique : il ne contacte jamais l'API (la clé serait exposée dans le navigateur).
Pour qu'il évolue seul, `mise-a-jour.cmd` enchaîne donc les trois étapes : base → site → envoi.

**Mise en ligne** : créez `tools/.netlify-secret.json` (jamais publié) :

```json
{ "token": "nfp_…", "siteId": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" }
```

- le jeton se crée dans Netlify : *User settings* → *Applications* → *Personal access tokens* ;
- l'identifiant du site est dans *Site configuration* → *General* → *Site ID*.

Sans ce fichier, l'étape d'envoi est simplement ignorée.

**Planification** : lancez `planifier.cmd` une fois. Il crée une tâche Windows « PerignyPing-Maj »
qui exécute la mise à jour toutes les heures, tant que la session Windows est ouverte.

Testez la connexion sans publier : `node tools/publier-netlify.mjs --verifier`.

## La clé API FFTT

Les licenciés, leurs points et leur historique de carrière viennent de l'**API Smartping 2.0** de la
FFTT (identifiants fournis par la fédération au club). Les identifiants sont stockés dans
**`tools/.fftt-secret.json`**, un fichier :

- ignoré par git (`.gitignore`) ;
- **jamais copié dans `publication/`** — le site publié n'en contient aucune trace ;
- remplaçable par les variables d'environnement `FFTT_ID` et `FFTT_PW`.

⚠️ **Ces identifiants ne doivent jamais figurer dans le site.** Un fichier JavaScript publié est
lisible par n'importe qui : la clé serait exposée et permettrait d'accéder aux données du club.
Le site reste volontairement statique et ne contacte jamais l'API.

L'authentification suit les spécifications fédérales : `serie` + horodatage `tm` + `tmc`
(HMAC-SHA1 de l'horodatage, clé = MD5 du mot de passe). Le détail est dans `tools/fftt.mjs`.

- `refresh.mjs` interroge l'API FFTT (liste du club, fiches, historique, matchs) et complète les
  points gagnés par match via PingPocket. Tout est écrit dans `data/perigny.db`.
- `build-data.mjs` lit la base et génère `assets/js/data.js`, le seul fichier lu par le site.
- `db.mjs` — schéma et accès à la base (SQLite natif de Node).
- `fftt.mjs` — client de l'API (authentification, lecture XML).
- `pingpocket.mjs` — lecture des points gagnés par match (navigateur).

Les épreuves sont regroupées automatiquement par nom et par week-end : les rencontres du samedi et
du dimanche d'une même journée de championnat forment une seule compétition (« Journée 3 »).

> PingPocket bloque les navigateurs qui s'annoncent comme des robots : les scripts se présentent donc
> avec une identité de navigateur classique. Comptez environ 10 minutes pour tout rafraîchir.

---

## Structure du projet

```
index.html                  page unique (le routeur est en JavaScript)
assets/
  css/styles.css            design, thème clair et sombre
  img/logo-perigny.png      logo du club (en-tête et pied de page)
  img/favicon.png           icône d'onglet
  js/data.js                ← TOUTES LES DONNÉES DU SITE
  js/charts.js              graphiques SVG
  js/app.js                 routeur, calculs et rendu des pages
publication/                version prête à mettre en ligne (générée)
tools/
  fftt.mjs                  client de l'API FFTT (authentification + lecture XML)
  pingpocket.mjs            points gagnés par match (navigateur)
  db.mjs                    schéma et accès à la base SQLite
  refresh.mjs               met la base à jour (incrémental)
  build-data.mjs            génère data.js depuis la base
  .fftt-secret.json         identifiants API — jamais publiés
data/
  perigny.db                base SQLite (joueurs, matchs, historique)
```

Aucune dépendance externe : HTML, CSS et JavaScript natif, graphiques dessinés à la main en SVG.
Seules les polices viennent de Google Fonts (et basculent sur les polices système hors ligne).

---

## Personnaliser

- **Couleurs** : variables `--brand`, `--accent`, etc. en haut de `assets/css/styles.css`.
- **Nom du club, salle, saison** : bloc `club` de `assets/js/data.js`.
- **Thème sombre** : bouton en haut à droite, choix mémorisé. Forçable par lien :
  `index.html?theme=dark` ou `index.html?theme=light`.

---

## Compatibilité

Navigateurs récents (Chrome, Edge, Firefox, Safari). Mise en page adaptée au téléphone, à la
tablette et à l'ordinateur.
