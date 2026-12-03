// Base de données locale du club (SQLite, intégré à Node — aucune dépendance).
//
// Principe : la base est la source de vérité du site. Chaque rafraîchissement
// ajoute ou met à jour les lignes ; aucune ligne n'est jamais supprimée quand une
// récupération échoue, ce qui garantit de garder les anciennes données.
//
// Fichier : data/perigny.db

import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";

export const CHEMIN = "data/perigny.db";

export function ouvrir(chemin = CHEMIN) {
  mkdirSync("data", { recursive: true });
  const db = new DatabaseSync(chemin);
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS joueurs (
      licence   TEXT PRIMARY KEY,
      nom       TEXT NOT NULL,
      prenom    TEXT,
      sexe      TEXT,
      cat       TEXT,
      type      TEXT,
      point     REAL,
      pointm    REAL,
      precedent REAL,
      maj       TEXT
    );

    CREATE TABLE IF NOT EXISTS historique (
      licence TEXT NOT NULL,
      date    TEXT NOT NULL,
      points  REAL NOT NULL,
      maj     TEXT,
      PRIMARY KEY (licence, date)
    );

    CREATE TABLE IF NOT EXISTS parties (
      id          INTEGER PRIMARY KEY,
      licence     TEXT NOT NULL,
      date        TEXT,
      epreuve     TEXT,
      adversaire  TEXT,
      adv_licence TEXT,
      adv_points  REAL,
      points      REAL,
      victoire    INTEGER,
      forfait     INTEGER DEFAULT 0,
      coef        REAL,
      maj         TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_parties_licence ON parties(licence);
    CREATE INDEX IF NOT EXISTS idx_parties_date ON parties(date);

    CREATE TABLE IF NOT EXISTS adversaires (
      licence TEXT PRIMARY KEY,
      nom     TEXT,
      club    TEXT,
      points  REAL,
      maj     TEXT
    );

    CREATE TABLE IF NOT EXISTS meta (
      cle    TEXT PRIMARY KEY,
      valeur TEXT
    );

    CREATE TABLE IF NOT EXISTS ignorees (
      licence TEXT PRIMARY KEY,
      raison  TEXT
    );

    CREATE TABLE IF NOT EXISTS rencontres (
      renc_id TEXT PRIMARY KEY,
      date    TEXT,
      maj     TEXT
    );
  `);

  // Colonnes ajoutées après coup (bases déjà existantes).
  const colonnes = new Set(db.prepare("PRAGMA table_info(parties)").all().map((c) => c.name));
  if (!colonnes.has("detail")) db.exec("ALTER TABLE parties ADD COLUMN detail TEXT");
  if (!colonnes.has("pov")) db.exec("ALTER TABLE parties ADD COLUMN pov TEXT");

  return db;
}

const maintenant = () => new Date().toISOString();

/* ------------------------------- écriture ------------------------------ */

export function upsertJoueur(db, j) {
  db.prepare(
    `INSERT INTO joueurs (licence, nom, prenom, sexe, cat, type, point, pointm, precedent, maj)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(licence) DO UPDATE SET
       nom=excluded.nom, prenom=excluded.prenom, sexe=excluded.sexe, cat=excluded.cat,
       type=excluded.type, point=excluded.point, pointm=excluded.pointm,
       precedent=excluded.precedent, maj=excluded.maj`
  ).run(j.licence, j.nom, j.prenom, j.sexe, j.cat, j.type, j.point, j.pointm, j.precedent, maintenant());
}

export function upsertHistorique(db, licence, releves) {
  const st = db.prepare(
    `INSERT INTO historique (licence, date, points, maj) VALUES (?, ?, ?, ?)
     ON CONFLICT(licence, date) DO UPDATE SET points=excluded.points, maj=excluded.maj`
  );
  for (const r of releves) st.run(licence, r.date, r.points, maintenant());
}

export function upsertPartie(db, p) {
  db.prepare(
    `INSERT INTO parties (id, licence, date, epreuve, adversaire, adv_licence, adv_points, points, victoire, forfait, coef, maj)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       adversaire=excluded.adversaire, adv_licence=excluded.adv_licence,
       adv_points=COALESCE(excluded.adv_points, parties.adv_points),
       points=COALESCE(excluded.points, parties.points),
       victoire=excluded.victoire, forfait=excluded.forfait, coef=excluded.coef,
       maj=excluded.maj`
  ).run(p.id, p.licence, p.date, p.epreuve, p.adversaire, p.adv_licence, p.adv_points ?? null,
        p.points ?? null, p.victoire ? 1 : 0, p.forfait ? 1 : 0, p.coef ?? null, maintenant());
}

export function upsertAdversaire(db, a) {
  db.prepare(
    `INSERT INTO adversaires (licence, nom, club, points, maj) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(licence) DO UPDATE SET
       nom=excluded.nom, club=excluded.club, points=excluded.points, maj=excluded.maj`
  ).run(a.licence, a.nom, a.club, a.points, maintenant());
}

// Sets d'une partie : « detail » est la chaîne FFTT, « pov » dit si notre joueur
// était le joueur A (ja) ou B (jb) de la rencontre.
export function majSets(db, id, detail, pov) {
  db.prepare("UPDATE parties SET detail = ?, pov = ? WHERE id = ?").run(detail, pov, id);
}

export const rencontresFaites = (db) =>
  new Set(db.prepare("SELECT renc_id FROM rencontres").all().map((r) => r.renc_id));

export function marquerRencontre(db, rencId, date) {
  db.prepare("INSERT OR REPLACE INTO rencontres (renc_id, date, maj) VALUES (?, ?, ?)").run(rencId, date, maintenant());
}

export function majMeta(db, cle, valeur) {
  db.prepare(
    `INSERT INTO meta (cle, valeur) VALUES (?, ?)
     ON CONFLICT(cle) DO UPDATE SET valeur=excluded.valeur`
  ).run(cle, typeof valeur === "string" ? valeur : JSON.stringify(valeur));
}

/* -------------------------------- lecture ------------------------------ */

export const lireJoueurs = (db) => db.prepare("SELECT * FROM joueurs ORDER BY licence").all();
export const lireIgnorees = (db) =>
  new Set(db.prepare("SELECT licence FROM ignorees").all().map((r) => r.licence));
export const ignorer = (db, licence, raison) =>
  db.prepare("INSERT OR REPLACE INTO ignorees (licence, raison) VALUES (?, ?)").run(licence, raison);
export const lireHistorique = (db, licence) =>
  db.prepare("SELECT date, points FROM historique WHERE licence = ? ORDER BY date").all(licence);
export const lireParties = (db) => db.prepare("SELECT * FROM parties ORDER BY date DESC").all();
export const lireAdversaires = (db) =>
  Object.fromEntries(db.prepare("SELECT * FROM adversaires").all().map((a) => [a.licence, a]));
export const lireMeta = (db, cle) => {
  const r = db.prepare("SELECT valeur FROM meta WHERE cle = ?").get(cle);
  return r ? r.valeur : null;
};

export function compter(db) {
  const t = (q) => db.prepare(q).get().c;
  return {
    joueurs: t("SELECT COUNT(*) c FROM joueurs"),
    historique: t("SELECT COUNT(*) c FROM historique"),
    parties: t("SELECT COUNT(*) c FROM parties"),
    adversaires: t("SELECT COUNT(*) c FROM adversaires")
  };
}
