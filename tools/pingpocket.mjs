// Lecture des points gagnés par match sur PingPocket (l'API FFTT ne les fournit pas).
// Une seule session de navigateur pour tous les joueurs demandés.
//
// Usage interne : importé par tools/refresh.mjs — voir matchsDePlusieurs().

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Chrome : chemin fixe sous Windows, binaire du PATH ailleurs (GitHub Actions, Linux…).
const CHROME =
  process.env.CHROME_PATH ||
  (process.platform === "win32"
    ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
    : "google-chrome");
const PORT = 9361;
const BASE = "https://www.pingpocket.fr";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function lancerNavigateur() {
  const profil = mkdtempSync(join(tmpdir(), "pp-live-"));
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--lang=fr-FR",
      `--user-agent=${UA}`,
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profil}`,
      "--window-size=1200,900",
      "about:blank"
    ],
    { stdio: "ignore" }
  );
  return {
    chrome,
    arreter() {
      try { chrome.kill(); } catch {}
      setTimeout(() => { try { rmSync(profil, { recursive: true, force: true }); } catch {} }, 400);
    }
  };
}

async function session() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) break;
    } catch {}
    await sleep(120);
  }
  const cible = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });

  let id = 0;
  const appel = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const myId = ++id;
      const onMsg = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id === myId) {
          ws.removeEventListener("message", onMsg);
          if (m.error) reject(new Error(method + ": " + JSON.stringify(m.error)));
          else resolve(m.result);
        }
      };
      ws.addEventListener("message", onMsg);
      ws.send(JSON.stringify({ id: myId, method, params }));
    });

  await appel("Runtime.enable");
  await appel("Page.enable");
  return { ws, appel };
}

const EXTRACT = `(() => {
  const norm = (s) => (s || "").replace(/\\s+/g, " ").trim();
  const root = document.querySelector("#redirection");
  if (!root) return JSON.stringify({ ok: false });
  const out = [];
  let date = null, epreuve = null;
  root.querySelectorAll("ul > li").forEach((li) => {
    const cls = li.className || "";
    if (/sep/.test(cls)) {
      const spans = [...li.querySelectorAll("p span")].map((s) => norm(s.innerText));
      date = spans[0] || null;
      epreuve = spans.slice(1).join(" ") || norm((li.querySelector("p") || {}).innerText);
    } else if (/arrow/.test(cls) && date) {
      const a = li.querySelector("a[href*='/licencies/']");
      if (!a) return;
      const nom = norm((a.querySelector(".labels p") || {}).innerText);
      const compteur = a.querySelector("small.counter");
      const brut = compteur ? norm(compteur.innerText) : "";
      const pts = parseFloat(brut.replace("+", "").replace(",", "."));
      if (!nom || !isFinite(pts)) return;
      const m = (a.getAttribute("href") || "").match(/licencies\\/([^?/]+)/);
      out.push({
        date, epreuve, adversaire: nom, advLicence: m ? m[1] : null,
        points: pts, victoire: pts > 0
      });
    }
  });
  return JSON.stringify({ ok: true, matchs: out });
})()`;

/**
 * Renvoie { [licence]: [{date, adversaire, points, ...}] } pour les licenciés demandés.
 * @param {string[]} licences
 */
export async function matchsDePlusieurs(licences) {
  if (!licences.length) return {};
  const nav = lancerNavigateur();
  const resultat = {};
  try {
    const { ws, appel } = await session();
    for (const licence of licences) {
      await appel("Page.navigate", { url: `${BASE}/app/fftt/licencies/${licence}/matchs/?SORT=DAY_NUMBER` });
      let data = null;
      for (let essai = 0; essai < 20; essai++) {
        await sleep(300);
        const r = await appel("Runtime.evaluate", { expression: EXTRACT, returnByValue: true });
        try {
          data = JSON.parse(r.result.value);
        } catch {
          data = null;
        }
        if (data && data.ok && data.matchs.length) break;
        if (data && data.ok) break;
      }
      if (data && data.ok) resultat[licence] = data.matchs;
    }
    ws.close();
  } finally {
    nav.arreter();
    await sleep(500);
  }
  return resultat;
}
