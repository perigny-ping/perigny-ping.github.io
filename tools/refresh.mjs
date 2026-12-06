// Rafraîchit la base du club à partir de l'API FFTT, puis complète les points
// gagnés par match via PingPocket pour les seuls joueurs ayant de nouveaux matchs.
//
// - Aucune donnée n'est supprimée : en cas d'échec, on garde l'existant.
// - Les appels sont espacés pour respecter la limite de la FFTT.
// - Un seul appel API suffit quand rien n'a changé.
//
// Usage :
//   node tools/refresh.mjs                    rafraîchissement incrémental (par défaut)
//   node tools/refresh.mjs --complet          tout revérifier
//   node tools/refresh.mjs --avec-navigateur  compléter aussi via PingPocket (Chrome)

import {
  appel, detailRencontre, equipesClub, historiqueClassement, parseListe, partiesMysql, paramsLien, rencontresPoule
} from "./fftt.mjs";
import {
  compter, ignorer, lireIgnorees, lireJoueurs, lireMeta, majMeta, majSets, marquerRencontre, ouvrir,
  rencontresFaites, upsertAdversaire, upsertHistorique, upsertJoueur, upsertPartie
} from "./db.mjs";

const CLUB = "10170042";
const PAUSE_MS = 130;
const args = process.argv.slice(2);
const COMPLET = args.includes("--complet");
const AVEC_NAVIGATEUR = args.includes("--avec-navigateur");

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

/* 1 et 2. Toutes les fiches du club en un appel, puis détection des changements */
const connus = new Map(lireJoueurs(db).map((j) => [j.licence, j]));
const ignorees = lireIgnorees(db);
const aRafraichir = [];
const actives = [];

let fiches;
try {
  fiches = parseListe((await appel("xml_licence_b", { club: CLUB })).texte, "licence");
  appelsApi++;
  console.log(`→ ${fiches.length} licences au club`);
} catch (e) {
  console.error("ÉCHEC de l'appel à l'API FFTT :", e.message);
  console.error("La base n'a pas été modifiée.");
  process.exitCode = 1;
  process.exit();
}

for (const f of fiches) {
  const licence = f.licence;
  if (!licence || ignorees.has(String(licence))) continue;

  if (!["T", "P", "A"].includes(f.type)) {
    ignorer(db, licence, "licence non renouvelée");
    continue;
  }

  const point = nombre(f.point);
  const pointm = nombre(f.pointm);
  const avant = connus.get(licence);
  // les points officiels changent entre deux phases, les mensuels chaque mois
  const change = !avant || avant.point !== point || avant.pointm !== pointm;

  upsertJoueur(db, {
    licence,
    nom: f.nom,
    prenom: f.prenom,
    sexe: f.sexe === "F" ? "F" : "H",
    cat: f.cat,
    type: f.type,
    point,
    pointm,
    precedent: nombre(f.apointm)
  });
  joueursRafraichis++;
  actives.push(licence);

  if (change || COMPLET) aRafraichir.push(licence);
}

// Les parties jouées ne modifient pas les points mensuels avant la situation du
// mois suivant : on repasse donc régulièrement sur tout le monde pour ne pas
// attendre. Un balayage toutes les 4 heures suffit (les compétitions ont lieu
// le week-end) et coûte un appel par licencié.
const dernierePasse = lireMeta(db, "dernierePasseComplete");
const heuresDepuis = dernierePasse ? (Date.now() - Date.parse(dernierePasse)) / 3600000 : 1e6;
if (heuresDepuis >= 4) {
  for (const licence of actives) if (!aRafraichir.includes(licence)) aRafraichir.push(licence);
  majMeta(db, "dernierePasseComplete", new Date().toISOString());
  console.log(`→ balayage complet (dernier il y a ${Math.round(heuresDepuis)} h)`);
}

console.log(`→ ${aRafraichir.length} fiche(s) à réinterroger (historique et matchs)${COMPLET ? " — mode complet" : ""}`);

/* 3. Historique et matchs des joueurs concernés ------------------------- */
const licencesAvecNouveauxMatchs = [];

for (const licence of aRafraichir) {
  try {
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

/* 4. Points gagnés par match ---------------------------------------------
   Source principale : l'API FFTT (xml_partie_mysql -> pointres), exacte.
   Complément facultatif : PingPocket (--avec-navigateur) pour les parties que
   la fédération n'a pas encore intégrées au calcul (pointres = 0). */
const aCompleter = db
  .prepare("SELECT DISTINCT licence FROM parties WHERE points IS NULL")
  .all()
  .map((r) => r.licence);

if (aCompleter.length) console.log(`→ points de match à compléter pour ${aCompleter.length} joueur(s)…`);

for (const licence of aCompleter) {
  try {
    await pause();
    const parties = await partiesMysql(licence);
    appelsApi++;
    const enBase = db.prepare("SELECT id, date, adv_licence FROM parties WHERE licence = ? AND points IS NULL").all(licence);
    const index = new Map();
    for (const p of enBase) {
      const cle = `${p.date}|${p.adv_licence}`;
      if (!index.has(cle)) index.set(cle, []);
      index.get(cle).push(p.id);
    }
    const maj = db.prepare("UPDATE parties SET points = ? WHERE id = ?");
    for (const m of parties) {
      if (!m.date || !Number.isFinite(m.pointres) || m.pointres === 0) continue;
      const id = (index.get(`${m.date}|${m.advlic}`) || []).shift();
      if (id) {
        maj.run(m.pointres, id);
        nouveauxMatchs++;
      }
    }
  } catch (e) {
    erreurs.push(`points ${licence}: ${e.message}`);
  }
}

/* Complément PingPocket, uniquement sur demande (--avec-navigateur) */
const restants = db.prepare("SELECT DISTINCT licence FROM parties WHERE points IS NULL").all().map((r) => r.licence);

if (AVEC_NAVIGATEUR && restants.length) {
  console.log(`→ ${restants.length} joueur(s) à compléter via PingPocket…`);
  try {
    const { matchsDePlusieurs } = await import("./pingpocket.mjs");
    const parJoueur = await matchsDePlusieurs(restants);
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
    erreurs.push(`points de match (PingPocket): ${e.message}`);
  }
}

/* 5. Sets des rencontres par équipes ------------------------------------
   L'API ne donne le détail des sets que par rencontre (xml_chp_renc).
   On parcourt donc les poules des équipes du club, une fois par rencontre. */
const sansAccent = (s) =>
  String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();

const licencesParNom = new Map();
for (const j of lireJoueurs(db)) licencesParNom.set(sansAccent(`${j.nom} ${j.prenom}`), j.licence);

const dejaVues = rencontresFaites(db);
const chercherPartie = db.prepare("SELECT id, adversaire FROM parties WHERE licence = ? AND date = ?");
let setsAjoutes = 0, rencontresLues = 0;

try {
  const equipes = await equipesClub(CLUB);
  appelsApi++;
  const vues = new Set();
  for (const e of equipes) {
    if (vues.has(e.libequipe)) continue;
    vues.add(e.libequipe);
    await pause();
    let rencontres;
    try {
      rencontres = await rencontresPoule(e.liendivision);
      appelsApi++;
    } catch {
      continue;
    }
    for (const t of rencontres) {
      if (!/perigny/i.test(sansAccent(t.equa)) && !/perigny/i.test(sansAccent(t.equb))) continue;
      const p = paramsLien(t.lien);
      if (!p.renc_id || dejaVues.has(p.renc_id)) continue;

      const m = String(t.libelle).match(/(\d{2})\/(\d{2})\/(\d{4})/);
      const date = m ? `${m[3]}-${m[2]}-${m[1]}` : null;
      if (!date) continue;

      await pause();
      let parties;
      try {
        parties = await detailRencontre(t.lien);
        appelsApi++;
      } catch {
        continue;
      }
      rencontresLues++;

      for (const pt of parties) {
        if (!pt.detail) continue;
        const adversaire = pt.jb && pt.ja ? (/ et /i.test(pt.ja) ? pt.jb : pt.ja) : null;
        const jaNotre = licencesParNom.get(sansAccent(pt.ja));
        const jbNotre = licencesParNom.get(sansAccent(pt.jb));
        if (!jaNotre && !jbNotre) continue;
        if (/ et /i.test(pt.ja) || / et /i.test(pt.jb)) continue; // double : pas une partie individuelle
        if (!adversaire) continue;

        const licence = jaNotre || jbNotre;
        const nomAdv = jaNotre ? pt.jb : pt.ja;
        const candidates = chercherPartie.all(licence, date);
        const cible = candidates.find((c) => sansAccent(c.adversaire).startsWith(sansAccent(nomAdv).split(" ").slice(0, 2).join(" ")));
        if (cible) {
          majSets(db, cible.id, String(pt.detail).trim(), jaNotre ? "ja" : "jb");
          setsAjoutes++;
        }
      }
      marquerRencontre(db, p.renc_id, date);
      dejaVues.add(p.renc_id);
    }
  }
} catch (e) {
  erreurs.push(`sets: ${e.message}`);
}
if (rencontresLues) console.log(`→ ${rencontresLues} rencontre(s) lue(s), ${setsAjoutes} partie(s) avec le détail des sets`);

/* 6. Points des adversaires inconnus ------------------------------------ */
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
