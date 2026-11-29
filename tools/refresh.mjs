// Rafraîchit la base du club à partir de l'API FFTT, puis complète les points
// gagnés par match via PingPocket pour les seuls joueurs ayant de nouveaux matchs.
//
// - Aucune donnée n'est supprimée : en cas d'échec, on garde l'existant.
// - Les appels sont espacés pour respecter la limite de la FFTT.
// - Un seul appel API suffit quand rien n'a changé.
//
// Usage :
//   node tools/refresh.mjs            rafraîchissement incrémental (par défaut)
//   node tools/refresh.mjs --complet  tout revérifier
//   node tools/refresh.mjs --sans-navigateur  ne pas compléter les points de match

import { appel, historiqueClassement, listeJoueursClub, parseListe } from "./fftt.mjs";
import {
  compter, ignorer, lireIgnorees, lireJoueurs, majMeta, ouvrir, upsertAdversaire, upsertHistorique, upsertJoueur, upsertPartie
} from "./db.mjs";

const CLUB = "10170042";
const PAUSE_MS = 130;
const args = process.argv.slice(2);
const COMPLET = args.includes("--complet");
const SANS_NAVIGATEUR = args.includes("--sans-navigateur");

const pause = (ms = PAUSE_MS) => new Promise((r) => setTimeout(r, ms));
const nombre = (v) => {
  if (v == null || v === "") return null;
  const n = parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const iso = (d) => {
  const m = String(d || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

// "28 nov. 2026" -> "2026-11-28"
const MOIS_FR = {
  janv: 1, fevr: 2, "févr": 2, mars: 3, avr: 4, mai: 5, juin: 6,
  juil: 7, aout: 8, "août": 8, sept: 9, oct: 10, nov: 11, dec: 12, "déc": 12
};
function isoFr(txt) {
  const direct = iso(txt);
  if (direct) return direct;
  const m = String(txt || "").match(/(\d{1,2})\s+([a-zéûô.]+)\.?\s+(\d{4})/i);
  if (!m) return null;
  const cle = m[2].toLowerCase().replace(/\./g, "").slice(0, 4);
  const mois = MOIS_FR[cle] || MOIS_FR[cle.slice(0, 3)];
  if (!mois) return null;
  return `${m[3]}-${String(mois).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
}

const db = ouvrir();
const avant = compter(db);
console.log(`Base actuelle : ${avant.joueurs} joueurs, ${avant.parties} matchs, ${avant.historique} relevés`);

const erreurs = [];
let appelsApi = 0;
let nouveauxMatchs = 0;
let joueursRafraichis = 0;

/* 1. Liste du club (1 appel) ------------------------------------------- */
let roster;
try {
  roster = await listeJoueursClub(CLUB);
  appelsApi++;
  console.log(`→ ${roster.length} licences au club`);
} catch (e) {
  console.error("ÉCHEC de l'appel à l'API FFTT :", e.message);
  console.error("La base n'a pas été modifiée.");
  process.exitCode = 1;
  process.exit();
}

/* 2. Qui doit être rafraîchi ? ------------------------------------------ */
const connus = new Map(lireJoueurs(db).map((j) => [j.licence, j]));
const ignorees = lireIgnorees(db);
const aRafraichir = [];
for (const r of roster) {
  if (ignorees.has(String(r.licence))) continue;
  const c = connus.get(r.licence);
  const pointApi = nombre(r.points);
  if (COMPLET || !c || (pointApi != null && c.point !== pointApi)) aRafraichir.push(r.licence);
}
console.log(`→ ${aRafraichir.length} fiche(s) à rafraîchir${COMPLET ? " (complet)" : ""}`);

/* 3. Fiches, historique et matchs --------------------------------------- */
const licencesAvecNouveauxMatchs = [];

for (const licence of aRafraichir) {
  try {
    const f = parseListe((await appel("xml_licence_b", { licence })).texte, "licence")[0];
    appelsApi++;
    if (!f || !f.licence) throw new Error("fiche vide");
    if (!["T", "P", "A"].includes(f.type)) {
      ignorer(db, licence, "licence non renouvelée");
      continue;
    }

    upsertJoueur(db, {
      licence: f.licence,
      nom: f.nom,
      prenom: f.prenom,
      sexe: f.sexe === "F" ? "F" : "H",
      cat: f.cat,
      type: f.type,
      point: nombre(f.point),
      pointm: nombre(f.pointm),
      precedent: nombre(f.apointm)
    });
    joueursRafraichis++;

    await pause();
    const histo = await historiqueClassement(licence);
    appelsApi++;
    const releves = [];
    for (const h of histo) {
      const m = String(h.saison).match(/(\d{4})\s*\/\s*(\d{4})/);
      const p = nombre(h.point);
      if (!m || p == null) continue;
      releves.push({ date: h.phase === "1" ? `${m[1]}-10-01` : `${Number(m[2])}-03-01`, points: p });
    }
    if (releves.length) upsertHistorique(db, licence, releves);

    await pause();
    const parties = parseListe((await appel("xml_partie", { numlic: licence })).texte, "partie");
    appelsApi++;
    let nouveau = false;
    for (const p of parties) {
      const date = iso(p.date);
      if (!date) continue;
      const id = Number(p.idpartie);
      if (!Number.isFinite(id)) continue;
      const dejaLa = db.prepare("SELECT 1 FROM parties WHERE id = ?").get(id);
      if (!dejaLa) nouveau = true;
      upsertPartie(db, {
        id,
        licence,
        date,
        epreuve: p.epreuve || "",
        adversaire: p.nom || "",
        adv_licence: p.licence || null,
        adv_points: nombre(p.classement),
        victoire: p.victoire === "V",
        forfait: p.forfait === "1",
        coef: nombre(p.coefchamp)
      });
    }
    if (nouveau) licencesAvecNouveauxMatchs.push(licence);
  } catch (e) {
    erreurs.push(`${licence}: ${e.message}`);
  }
}

/* 4. Points gagnés par match (PingPocket) pour les matchs incomplets ---- */
const aCompleter = db
  .prepare("SELECT DISTINCT licence FROM parties WHERE points IS NULL")
  .all()
  .map((r) => r.licence);

if (!SANS_NAVIGATEUR && aCompleter.length) {
  console.log(`→ points de match à compléter pour ${aCompleter.length} joueur(s)…`);
  try {
    const { matchsDePlusieurs } = await import("./pingpocket.mjs");
    const parJoueur = await matchsDePlusieurs(aCompleter);
    const maj = db.prepare("UPDATE parties SET points = ? WHERE id = ?");

    for (const [licence, matchs] of Object.entries(parJoueur)) {
      const enBase = db.prepare("SELECT id, date, adversaire FROM parties WHERE licence = ? AND points IS NULL").all(licence);
      const index = new Map(enBase.map((p) => [`${p.date}|${p.adversaire.toLowerCase()}`, p.id]));
      for (const m of matchs) {
        const id = index.get(`${isoFr(m.date)}|${m.adversaire.toLowerCase()}`);
        if (id) {
          maj.run(m.points, id);
          nouveauxMatchs++;
        }
      }
    }
  } catch (e) {
    erreurs.push(`points de match: ${e.message}`);
  }
}

/* 5. Points des adversaires inconnus ------------------------------------ */
const inconnus = db
  .prepare(
    `SELECT DISTINCT p.adv_licence FROM parties p
     LEFT JOIN adversaires a ON a.licence = p.adv_licence
     WHERE p.adv_licence IS NOT NULL AND p.adv_licence <> ''
       AND (a.licence IS NULL OR a.maj < ?)`
  )
  .all(new Date(Date.now() - 24 * 3600 * 1000).toISOString());

if (inconnus.length) console.log(`→ ${inconnus.length} adversaire(s) à mettre à jour…`);
for (const { adv_licence } of inconnus) {
  try {
    await pause();
    const a = parseListe((await appel("xml_licence_b", { licence: adv_licence })).texte, "licence")[0];
    appelsApi++;
    if (!a || !a.licence) continue;
    upsertAdversaire(db, {
      licence: a.licence,
      nom: `${a.nom} ${a.prenom}`.trim(),
      club: a.nomclub || "",
      points: nombre(a.pointm) ?? nombre(a.point)
    });
  } catch (e) {
    erreurs.push(`adversaire ${adv_licence}: ${e.message}`);
  }
}

/* 6. Bilan -------------------------------------------------------------- */
majMeta(db, "dernierRafraichissement", new Date().toISOString());
majMeta(db, "derniereErreur", erreurs.length ? erreurs.slice(0, 20).join(" | ") : "");

const apres = compter(db);
console.log("");
console.log(`Base : ${apres.joueurs} joueurs, ${apres.parties} matchs, ${apres.historique} relevés, ${apres.adversaires} adversaires`);
console.log(`Appels API : ${appelsApi} · fiches : ${joueursRafraichis} · points de match complétés : ${nouveauxMatchs}`);
if (erreurs.length) {
  console.log(`⚠ ${erreurs.length} erreur(s) — les données précédentes ont été conservées :`);
  erreurs.slice(0, 5).forEach((e) => console.log("   - " + e));
}
db.close();
