// Client de l'API FFTT Smartping 2.0.
//
// Les identifiants ne doivent JAMAIS être publiés avec le site : ils sont lus dans
// l'environnement (FFTT_ID / FFTT_PW) ou dans tools/.fftt-secret.json, qui est ignoré par git.
//
// Usage en ligne de commande : node tools/fftt.mjs <endpoint> [clé=valeur&clé=valeur]

import crypto from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const BASE = "https://apiv2.fftt.com/mobile/pxml/";

function identifiants() {
  if (process.env.FFTT_ID && process.env.FFTT_PW) {
    return { id: process.env.FFTT_ID, pw: process.env.FFTT_PW };
  }
  const f = "tools/.fftt-secret.json";
  if (existsSync(f)) {
    const j = JSON.parse(readFileSync(f, "utf8"));
    return { id: j.id, pw: j.pw };
  }
  throw new Error("Identifiants FFTT absents (FFTT_ID/FFTT_PW ou tools/.fftt-secret.json)");
}

function horodatage() {
  const d = new Date();
  const p = (n, l = 2) => String(n).padStart(l, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${p(d.getMilliseconds(), 3)}`;
}

export function urlApi(endpoint, params = {}) {
  const { id, pw } = identifiants();
  const tm = horodatage();
  // Conforme aux spécifications Smartping 2.0 : clé = MD5 du mot de passe, HMAC-SHA1 du timestamp
  const cle = crypto.createHash("md5").update(pw, "utf8").digest("hex");
  const tmc = crypto.createHmac("sha1", cle).update(tm).digest("hex");
  const qs = new URLSearchParams({ serie: id, tm, tmc, id, ...params });
  return `${BASE}${endpoint}.php?${qs.toString()}`;
}

export async function appel(endpoint, params = {}) {
  const r = await fetch(urlApi(endpoint, params));
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, texte: buf.toString("latin1") };
}

/* ---------------------------- analyseur XML ---------------------------- */

const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decoder(s) {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return String.fromCharCode(code);
    }
    return ENTITES[e.toLowerCase()] ?? m;
  });
}

function arbre(xml) {
  const racine = { nom: "#racine", enfants: [], texte: "" };
  const pile = [racine];
  const re = /<(\/?)([a-z_0-9:]+)[^>]*>|([^<]+)/gi;
  let m;
  while ((m = re.exec(xml))) {
    if (m[3] !== undefined) {
      const t = m[3].trim();
      if (t) pile[pile.length - 1].texte += decoder(t);
    } else if (m[1] === "/") {
      if (pile.length > 1) pile.pop();
    } else if (!/^\?/.test(m[2])) {
      const noeud = { nom: m[2].toLowerCase(), enfants: [], texte: "" };
      pile[pile.length - 1].enfants.push(noeud);
      if (!/\/>$/.test(m[0])) pile.push(noeud);
    }
  }
  return racine;
}

function chercher(noeud, nom, acc = []) {
  for (const e of noeud.enfants) {
    if (e.nom === nom) acc.push(e);
    chercher(e, nom, acc);
  }
  return acc;
}

// Renvoie les éléments <tag> de premier niveau sous forme d'objets plats.
export function parseListe(xml, tag) {
  const r = arbre(xml);
  const liste = chercher(r, "liste")[0];
  const source = liste ? liste.enfants : r.enfants;
  return source
    .filter((e) => e.nom === tag.toLowerCase())
    .map((e) => {
      const o = {};
      for (const f of e.enfants) o[f.nom] = f.texte;
      return o;
    });
}

/* ------------------------- appels métier utiles ------------------------ */

export async function listeJoueursClub(club) {
  return parseListe((await appel("xml_liste_joueur_o", { club })).texte, "joueur");
}

export async function ficheLicence(licence) {
  const l = parseListe((await appel("xml_licence_b", { licence })).texte, "licence")[0];
  return l && Object.keys(l).length ? l : null;
}

export async function historiqueClassement(licence) {
  const r = await appel("xml_histo_classement", { numlic: licence });
  return parseListe(r.texte, "histo");
}

// Points obtenus par partie, depuis la base « classement » de la FFTT.
// Cette interface n'existe que sur www.fftt.com (absente d'apiv2).
// Renvoie [{ date, advlic, pointres, vd }] ; pointres vaut 0 pour les parties
// pas encore intégrées au calcul du classement.
export async function partiesMysql(licence) {
  const url = urlApi("xml_partie_mysql", { licence }).replace("https://apiv2.fftt.com", "https://www.fftt.com");
  const r = await fetch(url);
  if (!r.ok) throw new Error(`xml_partie_mysql: HTTP ${r.status}`);
  const xml = Buffer.from(await r.arrayBuffer()).toString("utf8");
  const blocs = xml.match(/<partie>[\s\S]*?<\/partie>/g) || [];
  return blocs.map((b) => {
    const champ = (t) => (b.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1] || "";
    const m = champ("date").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return {
      date: m ? `${m[3]}-${m[2]}-${m[1]}` : null,
      advlic: champ("advlic"),
      pointres: parseFloat(champ("pointres")),
      vd: champ("vd")
    };
  });
}

/* ------------------- rencontres par équipes (sets) --------------------- */

// Les liens renvoyés par l'API sont de la forme « !![CDATA[a=1&b=2]]> ».
export function paramsLien(lien) {
  return Object.fromEntries(
    String(lien || "")
      .replace(/^!\[CDATA\[|\]\]>$/g, "")
      .split("&")
      .filter((p) => p.includes("="))
      .map((p) => p.split("="))
  );
}

// type : "A" pour les équipes du championnat de France, vide pour les autres.
export async function equipesClub(club, type) {
  const params = { numclu: club };
  if (type) params.type = type;
  return parseListe((await appel("xml_equipe", params)).texte, "equipe");
}

// Rencontres d'une poule : [{ libelle, equa, equb, scorea, scoreb, lien }]
export async function rencontresPoule(lienDivision) {
  return parseListe((await appel("xml_result_equ", paramsLien(lienDivision))).texte, "tour");
}

// Partie d'une rencontre : [{ ja, jb, scorea, scoreb, detail }]
// « detail » donne les sets du point de vue de ja : « 03 -07 09 06 » = 11-3, 7-11, 11-9, 11-6
// (le nombre est le score du perdant du set, précédé de « - » quand ja perd le set).
export async function detailRencontre(lienRencontre) {
  return parseListe((await appel("xml_chp_renc", paramsLien(lienRencontre))).texte, "partie");
}

if (process.argv[1] && process.argv[1].endsWith("fftt.mjs") && process.argv[2]) {
  const [endpoint, q] = process.argv.slice(2);
  const params = {};
  if (q) for (const p of q.split("&")) { const [k, v] = p.split("="); params[k] = v; }
  const res = await appel(endpoint, params);
  console.log("status", res.status, "len", res.texte.length);
  console.log(res.texte.slice(0, 3000));
}
