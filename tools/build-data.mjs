// Génère assets/js/data.js à partir de la base SQLite du club (data/perigny.db).
//
// Usage : node tools/build-data.mjs

import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { lireAdversaires, lireHistorique, lireJoueurs, lireParties, ouvrir } from "./db.mjs";
import { pointsEstimes } from "./bareme.mjs";

/* ---------------------------------------------------------------- outils */
const plafond = (txt) => (txt || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const slug = (s) => plafond(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const PARTICULES = ["de", "du", "des", "la", "le", "les", "van", "von", "di", "da", "der"];

const titre = (s) => {
  const mots = String(s || "").toLowerCase().replace(/(^|[\s'-])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());
  return mots
    .split(" ")
    .map((m, i) => (i > 0 && PARTICULES.includes(m.toLowerCase()) ? m.toLowerCase() : m))
    .join(" ");
};

const CATEGORIES = {
  P: "Poussin", B1: "Benjamin 1", B2: "Benjamin 2", M1: "Minime 1", M2: "Minime 2",
  C1: "Cadet 1", C2: "Cadet 2", J1: "Junior 1", J2: "Junior 2", J3: "Junior 3", S: "Senior"
};

function libelleCategorie(code) {
  if (!code) return "";
  const c = String(code).toUpperCase();
  if (CATEGORIES[c]) return CATEGORIES[c];
  const v = c.match(/^V(\d{2})$/);
  if (v) return "Vétéran " + v[1];
  return code;
}

function famille(cat) {
  const c = (cat || "").toLowerCase();
  if (/poussin|benjamin|minime|cadet|junior/.test(c)) return "Jeunes";
  if (/vétéran|veteran/.test(c)) return "Vétérans";
  if (/sénior|senior/.test(c)) return "Seniors";
  return "Autres";
}

/* --------------------------------------------------- noms des épreuves */
const EPREUVES = [
  { test: /Championnat de France par Equipes/i, nom: "Championnat par Équipes", type: "Championnat", serie: "Journée" },
  { test: /Championnat par Equipes Jeune/i, nom: "Championnat par Équipes Jeunes", type: "Championnat", serie: "Journée" },
  { test: /Championat par .?quipes V[ée]t[ée]rans/i, nom: "Championnat par Équipes Vétérans", type: "Championnat", serie: "Journée" },
  { test: /Crit[ée]rium F[ée]d[ée]ral/i, nom: "Critérium Fédéral", type: "Critérium", serie: "Tour" },
  { test: /TOURNOI_BAZEILLES/i, nom: "Tournoi de Bazeilles", type: "Tournoi" },
  { test: /TOURNOI_FONTENAY/i, nom: "Tournoi de Fontenay-le-Comte", type: "Tournoi" },
  { test: /Tournoi Regional de Saintes/i, nom: "Tournoi Régional de Saintes", type: "Tournoi" },
  { test: /Top 8/i, nom: "Top 8 Départemental", type: "Top 8" }
];

function identifierEpreuve(brut) {
  for (const e of EPREUVES) if (e.test.test(brut)) return e;
  const nettoye = String(brut || "")
    .replace(/^(FED|D\d{2}|R\d{2})_/i, "")
    .replace(/^TOURNOI_/i, "Tournoi ")
    .replace(/\s+2[0-9]\/2[0-9]$/, "")
    .replace(/\bRegional\b/i, "Régional")
    .replace(/\bChampionat\b/i, "Championnat");
  return { nom: titre(nettoye), type: /tournoi/i.test(nettoye) ? "Tournoi" : "Compétition" };
}

// Lieux connus des épreuves (source : comité départemental 17 et affiches des tournois).
const LIEUX = {
  "Tournoi Régional de Saintes": { lieu: "Saintes", salle: "Salle E. Matarasso, Parc des Expositions" },
  "Tournoi de Bazeilles": { lieu: "Bazeilles" },
  "Tournoi de Fontenay-le-Comte": { lieu: "Fontenay-le-Comte" },
  "Top 8 Départemental": { lieu: "Charente-Maritime" }
};

// Calendrier des épreuves à venir (source : CDTT17, saison 2026-2027).
const EVENEMENTS = [
  { date: "2026-12-05", nom: "Journée Jeunes", type: "Journée Jeunes", lieu: "Charente-Maritime" },
  { date: "2026-12-06", nom: "Championnat par Équipes — Journée 6", type: "Championnat", lieu: "" },
  { date: "2026-12-19", nom: "Tournoi Régional de Saint-Palais-sur-Mer", type: "Tournoi", lieu: "Saint-Palais-sur-Mer", salle: "Salle omnisports Dominique Rocheteau" },
  { date: "2027-01-30", dateFin: "2027-01-31", nom: "Critérium Fédéral — Tour 3", type: "Critérium", lieu: "Saintes", salle: "Salle E. Matarasso — jeunes le samedi, adultes le dimanche" },
  { date: "2027-02-20", dateFin: "2027-02-21", nom: "Tournoi de Fouras", type: "Tournoi", lieu: "Fouras" },
  { date: "2027-02-28", nom: "Tournoi de Surgères", type: "Tournoi", lieu: "Surgères" },
  { date: "2027-03-06", dateFin: "2027-03-07", nom: "Critérium Fédéral — Tour 4", type: "Critérium", lieu: "Périgny", salle: "Gymnase du Stade — les autres divisions à Cozes, Saintes et Gémozac" }
];

// « 03 -07 09 06 » -> [[11,3],[7,11],[11,9],[11,6]], du point de vue de notre joueur.
// Le nombre FFTT est le score du perdant du set, signé selon le joueur A de la rencontre.
function detailEnSets(detail, pov) {
  const sets = [];
  for (const t of String(detail).trim().split(/\s+/)) {
    const negatif = t.startsWith("-");
    const n = parseInt(t.replace("-", ""), 10);
    if (!Number.isFinite(n)) continue;
    const gagnant = n >= 10 ? n + 2 : 11;
    const jaGagne = !negatif;
    const nousGagne = pov === "jb" ? !jaGagne : jaGagne;
    sets.push(nousGagne ? [gagnant, n] : [n, gagnant]);
  }
  return sets.length ? sets : null;
}

/* --------------------------------------------------------------- lecture */
const aujourdhui = new Date();
const maj = `${aujourdhui.getFullYear()}-${String(aujourdhui.getMonth() + 1).padStart(2, "0")}-${String(aujourdhui.getDate()).padStart(2, "0")}`;

const db = ouvrir();
const lignesJoueurs = lireJoueurs(db);
const lignesParties = lireParties(db);
const adversaires = lireAdversaires(db);

// Garde-fou : si la base est vide (récupération échouée), on n'écrase pas le site.
if (!lignesJoueurs.length) {
  console.error("Base vide : génération annulée, le site précédent est conservé.");
  db.close();
  process.exit(1);
}

const joueurs = [];
const parLicence = new Map();
const ids = new Set();

for (const j of lignesJoueurs) {
  const officiels = j.point;
  const mensuels = j.pointm;
  const points = mensuels != null ? mensuels : officiels;

  let id = slug(`${j.prenom} ${j.nom}`);
  if (ids.has(id)) id = slug(`${j.prenom} ${j.nom} ${j.licence}`);
  ids.add(id);

  const categorie = libelleCategorie(j.cat);
  const historique = lireHistorique(db, j.licence).map((h) => ({ date: h.date, points: h.points }));

  // le classement du jour complète la courbe s'il diffère du dernier relevé officiel
  if (points != null && historique.length) {
    const dernier = historique[historique.length - 1];
    if (Math.abs(dernier.points - points) >= 0.05) historique.push({ date: maj, points });
  }

  const joueur = {
    id,
    nom: titre(j.nom),
    prenom: titre(j.prenom),
    categorie,
    famille: famille(categorie),
    licence: j.licence,
    sexe: j.sexe,
    type: j.type === "P" ? "Loisir" : "Compétition",
    classe: officiels != null ? Math.max(5, Math.floor(officiels / 100)) : null,
    points,
    pointsOfficiels: officiels,
    pointsMensuels: mensuels,
    variation: officiels != null && points != null ? Math.round((points - officiels) * 10) / 10 : 0,
    progMensuelle: mensuels != null && j.precedent != null ? Math.round((mensuels - j.precedent) * 10) / 10 : null,
    historique
  };
  joueurs.push(joueur);
  parLicence.set(String(j.licence), joueur);
}

joueurs.sort((a, b) => (b.points || 0) - (a.points || 0));

/* -------------------------------------------------------- compétitions */
const cleWeekend = (iso) => {
  const d = new Date(iso + "T12:00:00");
  const jour = d.getDay();
  const recul = jour === 0 ? 1 : jour === 6 ? 0 : jour - 1;
  d.setDate(d.getDate() - recul);
  return d.toISOString().slice(0, 10);
};

const brut = [];
for (const p of lignesParties) {
  const joueur = parLicence.get(String(p.licence));
  if (!joueur || !p.date) continue;
  // l'API renvoie parfois une ligne où l'adversaire porte le même numéro de licence
  // (match nul/forfait non renseigné) : un joueur ne peut pas jouer contre lui-même.
  if (p.adv_licence && String(p.adv_licence) === String(p.licence)) continue;
  brut.push({ date: p.date, epreuve: identifierEpreuve(p.epreuve), partie: p, joueur });
}

const groupes = new Map();
for (const b of brut) {
  if (!groupes.has(b.epreuve.nom)) groupes.set(b.epreuve.nom, new Map());
  const parWeekend = groupes.get(b.epreuve.nom);
  const cle = b.epreuve.serie ? cleWeekend(b.date) : b.date;
  if (!parWeekend.has(cle)) parWeekend.set(cle, { dates: new Set(), matchs: [] });
  const g = parWeekend.get(cle);
  g.dates.add(b.date);
  g.matchs.push(b);
}

const tournois = [];
for (const [nomEpreuve, parWeekend] of groupes) {
  const cles = [...parWeekend.keys()].sort();
  const regle = EPREUVES.find((e) => e.nom === nomEpreuve) || { type: "Compétition" };
  cles.forEach((cle, index) => {
    const g = parWeekend.get(cle);
    const dates = [...g.dates].sort();
    let nom = nomEpreuve;
    if (regle.serie) nom += ` — ${regle.serie} ${index + 1}`;
    const connu = LIEUX[nomEpreuve] || {};
    const id = slug(nom + "-" + dates[0]);
    tournois.push({
      id,
      nom,
      type: regle.type || "Compétition",
      date: dates[0],
      dateFin: dates[dates.length - 1],
      lieu: connu.lieu || "",
      salle: connu.salle || "",
      club: "Périgny Ping"
    });
    for (const m of g.matchs) m.tournoiId = id;
  });
}
tournois.sort((a, b) => (a.date > b.date ? -1 : 1));

/* ------------------------------------------------------------- matchs */
const matchs = brut.map((b) => {
  const p = b.partie;
  const adv = p.adv_licence ? adversaires[p.adv_licence] : null;
  const ptsAdv = adv && adv.points != null ? adv.points : p.adv_points;
  const ecart = ptsAdv != null && b.joueur.points != null ? Math.round((ptsAdv - b.joueur.points) * 10) / 10 : null;
  const victoire = p.victoire === 1;
  // quand PingPocket n'a pas encore publié le gain du match, on l'estime avec le barème FFTT
  const estime = p.points == null && ecart != null;
  const pointsMatch = p.points != null ? p.points : estime ? pointsEstimes(ecart, victoire, p.coef ?? 1) : null;
  const sets = p.detail ? detailEnSets(p.detail, p.pov) : null;

  return {
    id: String(p.id),
    joueurId: b.joueur.id,
    tournoiId: b.tournoiId,
    date: p.date,
    adversaire: titre(p.adversaire),
    clubAdv: adv ? adv.club : "",
    pointsAdv: ptsAdv,
    ecart,
    points: pointsMatch,
    estime,
    sets,
    setsScore: sets ? `${sets.filter((s) => s[0] > s[1]).length}-${sets.filter((s) => s[1] > s[0]).length}` : null,
    resultat: victoire ? "V" : "D",
    perf: ecart != null && victoire && ecart > 0,
    contrePerf: ecart != null && !victoire && ecart < 0
  };
});

matchs.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));

/* --------------------------------------------------------------- club */
const club = {
  nom: "Périgny Ping",
  numero: "10170042",
  ville: "Périgny",
  departement: "Charente-Maritime (17)",
  comite: "Comité Départemental 17",
  ligue: "Nouvelle-Aquitaine",
  salle: "Gymnase du Complexe Sportif — 6C rue de Saint-Rogatien, 17180 Périgny",
  federation: "FFTT",
  saisonCourante: "2026-2027",
  saisons: ["2026-2027"],
  site: "https://www.perigny-ping.net",
  president: "Loïc Fouquet"
};

const donnees = {
  meta: {
    source: "FFTT — API Smartping",
    sourceUrl: "https://www.fftt.com",
    maj,
    phase: "Phase 1",
    demo: false,
    note: "Classements officiels, points mensuels et résultats de la saison en cours."
  },
  club,
  joueurs,
  tournois,
  evenements: EVENEMENTS,
  matchs
};

// On n'écrit data.js que s'il change, puis on met à jour le paramètre de version
// des fichiers chargés par index.html : le navigateur des visiteurs ne peut plus
// servir une ancienne copie.
const ancien = existsSync("assets/js/data.js") ? readFileSync("assets/js/data.js", "utf8") : "";
const nouveau = "window.PP_DATA = " + JSON.stringify(donnees, null, 1) + ";\n";

if (ancien === nouveau) {
  console.log("Données inchangées.");
} else {
  if (ancien) copyFileSync("assets/js/data.js", "assets/js/data.js.bak");
  writeFileSync("assets/js/data.js", nouveau, "utf8");
}

const hash = createHash("sha1").update(nouveau);
for (const f of ["assets/js/app.js", "assets/js/charts.js", "assets/css/styles.css"]) hash.update(readFileSync(f));
const version = hash.digest("hex").slice(0, 8);
const avantHtml = readFileSync("index.html", "utf8");
const apresHtml = avantHtml.replace(/\?v=[a-z0-9]+/g, `?v=${version}`);
if (apresHtml !== avantHtml) writeFileSync("index.html", apresHtml, "utf8");

const perf = matchs.filter((m) => m.perf).length;
const cp = matchs.filter((m) => m.contrePerf).length;
console.log(`OK ${joueurs.length} joueurs, ${tournois.length} compétitions, ${matchs.length} matchs, ${perf} perfs, ${cp} contre-perfs`);
console.log(`   historique : ${joueurs.filter((j) => j.historique.length >= 2).length} joueurs avec courbe`);
db.close();
