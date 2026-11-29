// Publie le dossier publication/ sur Netlify via l'API (aucune dépendance).
//
// Nécessite tools/.netlify-secret.json :
//   { "token": "…", "siteId": "…" }
//
// Usage :
//   node tools/publier-netlify.mjs            publie
//   node tools/publier-netlify.mjs --verifier  teste la connexion sans publier

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SECRET = "tools/.netlify-secret.json";
const API = "https://api.netlify.com/api/v1";

if (!existsSync(SECRET)) {
  console.log("Pas de tools/.netlify-secret.json : publication automatique ignorée.");
  process.exit(0);
}

const { token, siteId } = JSON.parse(readFileSync(SECRET, "utf8"));
if (!token || !siteId) {
  console.error("Identifiants Netlify incomplets (token + siteId attendus).");
  process.exit(1);
}

const entetes = { Authorization: `Bearer ${token}` };

async function infosSite() {
  const r = await fetch(`${API}/sites/${siteId}`, { headers: entetes });
  if (!r.ok) throw new Error(`Netlify a répondu ${r.status} (vérifiez le jeton et l'identifiant du site)`);
  return r.json();
}

if (process.argv.includes("--verifier")) {
  const s = await infosSite();
  console.log(`Connexion Netlify OK — site « ${s.name} » (${s.custom_domain || s.default_domain || s.url})`);
  process.exit(0);
}

if (!existsSync("publication/index.html")) {
  console.error("Dossier publication/ absent : lancez d'abord mise-a-jour.cmd.");
  process.exit(1);
}

const s = await infosSite();
console.log(`→ publication vers « ${s.name} »`);

// archive zip du dossier publication (bsdtar, présent sur Windows 10+)
const dossier = mkdtempSync(join(tmpdir(), "pp-deploy-"));
const zip = join(dossier, "site.zip");
execFileSync("tar", ["-a", "-c", "-f", zip, "-C", "publication", "index.html", "assets", ".nojekyll"], {
  stdio: "ignore"
});
const corps = readFileSync(zip);

console.log(`→ envoi de ${(corps.length / 1024).toFixed(0)} Ko…`);
const reponse = await fetch(`${API}/sites/${siteId}/deploys`, {
  method: "POST",
  headers: { ...entetes, "Content-Type": "application/zip" },
  body: corps
});

if (!reponse.ok) {
  console.error(`Échec du déploiement : HTTP ${reponse.status} — ${await reponse.text()}`);
  rmSync(dossier, { recursive: true, force: true });
  process.exit(1);
}

const deploy = await reponse.json();
console.log(`→ déploiement ${deploy.id.slice(0, 8)} en cours…`);

// attente de la mise en ligne (60 s max)
for (let i = 0; i < 30; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  const etat = await fetch(`${API}/deploys/${deploy.id}`, { headers: entetes }).then((r) => r.json());
  if (etat.state === "ready") {
    console.log(`OK — site à jour : ${etat.deploy_ssl_url || etat.url}`);
    rmSync(dossier, { recursive: true, force: true });
    process.exit(0);
  }
  if (etat.state === "error") {
    console.error("Netlify a signalé une erreur de déploiement.");
    rmSync(dossier, { recursive: true, force: true });
    process.exit(1);
  }
}

console.log("Déploiement envoyé (la mise en ligne se termine côté Netlify).");
rmSync(dossier, { recursive: true, force: true });
