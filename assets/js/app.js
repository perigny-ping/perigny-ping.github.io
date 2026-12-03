/* ==========================================================================
   Périgny Ping — application (routeur + vues)
   Données réelles FFTT : 111 licenciés, classements et points de la saison.
   ========================================================================== */
(function () {
  "use strict";

  var DATA = window.PP_DATA;
  if (!DATA) {
    document.getElementById("app").innerHTML =
      '<div class="empty" style="margin-top:60px"><h3>Données introuvables</h3><p>Le fichier assets/js/data.js n\'a pas été chargé.</p></div>';
    return;
  }

  var CLUB = DATA.club;
  var JOUEURS = (DATA.joueurs || []).slice();
  var TOURNOIS = DATA.tournois || [];
  var EVENEMENTS = DATA.evenements || [];
  var MATCHS = DATA.matchs || [];
  var META = DATA.meta || {};

  /* ====================================================================== */
  /*  1. Utilitaires                                                        */
  /* ====================================================================== */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // Points : entier ou une décimale, virgule française
  function fp(v) {
    if (v == null || !isFinite(v)) return "—";
    var r = Math.round(v * 10) / 10;
    return r.toLocaleString("fr-FR", {
      minimumFractionDigits: Number.isInteger(r) ? 0 : 1,
      maximumFractionDigits: 1
    });
  }

  function signedPts(v) {
    if (!v) return "0";
    return (v > 0 ? "+" : "") + fp(v);
  }

  function n(v) {
    return Number(v || 0).toLocaleString("fr-FR");
  }

  function pct(a, b) {
    return b ? Math.round((a / b) * 100) : 0;
  }

  function deltaBadge(v, suffix) {
    if (!v) return "";
    var cls = v > 0 ? "pos" : "neg";
    return (
      '<span class="delta ' + cls + '">' +
      (v > 0 ? "▲ " : "▼ ") + signedPts(v) + (suffix || "") +
      "</span>"
    );
  }

  function ord(n) {
    return n === 1 ? "1er" : n + "e";
  }

  var AV_GRADS = [
    ["#2f6ce8", "#12376e"], ["#ff7a3d", "#c2410c"], ["#0ea5a4", "#0f766e"],
    ["#8b5cf6", "#5b21b6"], ["#f43f5e", "#9f1239"], ["#f59e0b", "#b45309"],
    ["#10b981", "#047857"], ["#6366f1", "#3730a3"], ["#ec4899", "#9d174d"],
    ["#0ea5e9", "#075985"], ["#84cc16", "#3f6212"], ["#14b8a6", "#115e59"]
  ];

  function hashStr(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  function avatar(j, size) {
    var g = AV_GRADS[hashStr(j.id) % AV_GRADS.length];
    var ini = ((j.prenom || "?").charAt(0) + (j.nom || "?").charAt(0)).toUpperCase();
    return (
      '<span class="avatar ' + (size || "") + '" style="--a1:' + g[0] + ";--a2:" + g[1] + '">' + esc(ini) + "</span>"
    );
  }

  function nomComplet(j) {
    return esc((j.prenom ? j.prenom + " " : "") + j.nom);
  }

  function icon(name, cls) {
    var p = {
      search: '<path d="M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm10 2-4.35-4.35"/>',
      pin: '<path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/>',
      arrow: '<path d="M19 12H5m0 0 6-6m-6 6 6 6"/>',
      arrowRight: '<path d="M5 12h14m0 0-6-6m6 6-6 6"/>',
      chev: '<path d="m6 9 6 6 6-6"/>'
    };
    return (
      '<svg class="' + (cls || "ico") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (p[name] || "") + "</svg>"
    );
  }

  function emptyState(titre, texte) {
    return '<div class="empty"><h3>' + esc(titre) + "</h3><p>" + esc(texte) + "</p></div>";
  }

  /* ====================================================================== */
  /*  2. Index et statistiques                                              */
  /* ====================================================================== */
  var byId = {};
  JOUEURS.forEach(function (j) { byId[j.id] = j; });

  var tri = JOUEURS.slice().sort(function (a, b) { return (b.points || 0) - (a.points || 0); });
  var rangClub = {};
  tri.forEach(function (j, i) { rangClub[j.id] = i + 1; });

  var tournoiById = {};
  TOURNOIS.forEach(function (t) { tournoiById[t.id] = t; });

  var matchsParJoueur = {};
  var matchsParTournoi = {};
  MATCHS.forEach(function (m) {
    (matchsParJoueur[m.joueurId] = matchsParJoueur[m.joueurId] || []).push(m);
    (matchsParTournoi[m.tournoiId] = matchsParTournoi[m.tournoiId] || []).push(m);
  });

  function estClasse(j) {
    return j.points != null && j.points > 500;
  }

  function nomClasse(j) {
    if (!estClasse(j)) return "Non classé";
    return "Classé " + (j.classe != null ? j.classe : Math.floor(j.points / 100));
  }

  function rangCategorie(j) {
    var liste = JOUEURS.filter(function (x) { return x.categorie === j.categorie; }).sort(function (a, b) {
      return (b.points || 0) - (a.points || 0);
    });
    for (var i = 0; i < liste.length; i++) if (liste[i].id === j.id) return i + 1;
    return 0;
  }

  function statsClub() {
    var total = 0;
    var classes = 0;
    var compet = 0;
    var familles = { Seniors: 0, "Vétérans": 0, Jeunes: 0 };
    var parClasse = {};

    JOUEURS.forEach(function (j) {
      total += j.points || 0;
      if (estClasse(j)) {
        classes++;
        parClasse[String(j.classe)] = (parClasse[String(j.classe)] || 0) + 1;
      } else {
        parClasse.NC = (parClasse.NC || 0) + 1;
      }
      if (j.type === "Compétition") compet++;
      if (familles[j.famille] != null) familles[j.famille]++;
    });

    var prog = JOUEURS.filter(function (j) { return (j.variation || 0) > 0; }).sort(function (a, b) {
      return b.variation - a.variation;
    });

    return {
      nb: JOUEURS.length,
      classes: classes,
      compet: compet,
      familles: familles,
      total: total,
      moyenne: JOUEURS.length ? total / JOUEURS.length : 0,
      parClasse: parClasse,
      progressions: prog,
      best: prog[0] || null,
      max: tri.length ? tri[0].points : 0,
      min: tri.length ? tri[tri.length - 1].points : 0
    };
  }

  var MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

  var MOIS_LONG = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

  function dateMaj() {
    var m = String(META.maj || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return META.maj || "";
    return Number(m[3]) + " " + MOIS_LONG[Number(m[2]) - 1] + " " + m[1];
  }

  function moisAnnee(iso) {
    var m = String(iso).match(/^(\d{4})-(\d{2})/);
    return m ? m[2] + "/" + m[1].slice(2) : iso;
  }

  function libelleMois(iso) {
    var m = String(iso).match(/^(\d{4})-(\d{2})/);
    if (!m) return iso;
    return MOIS_LONG[Number(m[2]) - 1] + " " + m[1];
  }

  function dt(iso) {
    return new Date(iso + "T12:00:00");
  }
  function fmtDate(iso) {
    var x = dt(iso);
    return x.getDate() + " " + MOIS[x.getMonth()] + " " + x.getFullYear();
  }
  function fmtCourt(iso) {
    var x = dt(iso);
    return String(x.getDate()).padStart(2, "0") + "/" + String(x.getMonth() + 1).padStart(2, "0");
  }
  function dm(iso) {
    var x = dt(iso);
    return { day: String(x.getDate()).padStart(2, "0"), month: MOIS[x.getMonth()].replace(".", "").toUpperCase() };
  }
  function periode(t) {
    if (!t.dateFin || t.dateFin === t.date) return fmtDate(t.date);
    return fmtCourt(t.date) + " – " + fmtDate(t.dateFin);
  }

  function aujourdhui() {
    var n = new Date();
    return n.getFullYear() + "-" + String(n.getMonth() + 1).padStart(2, "0") + "-" + String(n.getDate()).padStart(2, "0");
  }

  function prochainsEvenements(limite) {
    var a = aujourdhui();
    var liste = EVENEMENTS.filter(function (e) { return e.date >= a; }).sort(function (x, y) {
      return x.date > y.date ? 1 : -1;
    });
    return limite ? liste.slice(0, limite) : liste;
  }

  function dansCombienDeJours(iso) {
    var diff = Math.round((dt(iso) - dt(aujourdhui())) / 86400000);
    if (diff === 0) return "aujourd'hui";
    if (diff === 1) return "demain";
    if (diff < 0) return "passé";
    return "dans " + diff + " jours";
  }

  function statsJoueur(id) {
    var ms = (matchsParJoueur[id] || []).slice().sort(function (a, b) {
      return a.date === b.date ? 0 : a.date < b.date ? 1 : -1;
    });
    var v = 0, d = 0, pts = 0, perfs = 0, cp = 0, best = null, gagnes = 0, cedes = 0;
    ms.forEach(function (m) {
      pts += m.points;
      if (m.points > 0) gagnes += m.points; else cedes += m.points;
      if (m.resultat === "V") v++; else d++;
      if (m.perf) {
        perfs++;
        if (!best || m.ecart > best.ecart) best = m;
      }
      if (m.contrePerf) cp++;
    });

    var parT = {};
    ms.forEach(function (m) {
      if (!parT[m.tournoiId]) {
        parT[m.tournoiId] = { tournoi: tournoiById[m.tournoiId], matchs: [], v: 0, d: 0, pts: 0, perfs: 0, best: null };
      }
      var g = parT[m.tournoiId];
      g.matchs.push(m);
      g.pts += m.points;
      if (m.resultat === "V") g.v++; else g.d++;
      if (m.perf) {
        g.perfs++;
        if (!g.best || m.ecart > g.best.ecart) g.best = m;
      }
    });

    var parcours = Object.keys(parT)
      .map(function (k) { return parT[k]; })
      .filter(function (x) { return !!x.tournoi; })
      .sort(function (a, b) { return a.tournoi.date < b.tournoi.date ? 1 : -1; });

    return {
      matchs: ms,
      n: ms.length,
      v: v,
      d: d,
      pts: Math.round(pts * 10) / 10,
      gagnes: Math.round(gagnes * 10) / 10,
      cedes: Math.round(cedes * 10) / 10,
      perfs: perfs,
      cp: cp,
      best: best,
      parcours: parcours,
      taux: pct(v, ms.length)
    };
  }

  function statsTournoi(id) {
    var ms = matchsParTournoi[id] || [];
    var parJ = {};
    ms.forEach(function (m) {
      if (!parJ[m.joueurId]) {
        parJ[m.joueurId] = { joueur: byId[m.joueurId], matchs: [], v: 0, d: 0, pts: 0, perfs: 0, best: null };
      }
      var g = parJ[m.joueurId];
      g.matchs.push(m);
      g.pts += m.points;
      if (m.resultat === "V") g.v++; else g.d++;
      if (m.perf) {
        g.perfs++;
        if (!g.best || m.ecart > g.best.ecart) g.best = m;
      }
    });
    var lignes = Object.keys(parJ)
      .map(function (k) { return parJ[k]; })
      .filter(function (x) { return !!x.joueur; })
      .sort(function (a, b) { return b.pts - a.pts; });
    var pts = ms.reduce(function (a, m) { return a + m.points; }, 0);
    var perfs = ms.filter(function (m) { return m.perf; }).length;
    var best = null;
    ms.forEach(function (m) { if (m.perf && (!best || m.ecart > best.ecart)) best = m; });
    return {
      tournoi: tournoiById[id],
      matchs: ms,
      lignes: lignes,
      points: Math.round(pts * 10) / 10,
      perfs: perfs,
      nbJoueurs: lignes.length,
      best: best,
      v: ms.filter(function (m) { return m.resultat === "V"; }).length,
      d: ms.filter(function (m) { return m.resultat === "D"; }).length
    };
  }

  function tournoisTries() {
    return TOURNOIS.slice().sort(function (a, b) { return a.date > b.date ? -1 : 1; });
  }

  /* ====================================================================== */
  /*  4. Composants                                                         */
  /* ====================================================================== */  function progressRow(j, rank) {
    return (
      '<div class="progress-row">' +
      '<span class="pr-rank">' + (rank || "") + "</span>" +
      avatar(j, "sm") +
      '<span class="pr-body">' +
      '<span class="pr-name"><a href="#/joueur/' + j.id + '">' + nomComplet(j) + "</a></span>" +
      '<span class="pr-sub">' + esc(j.categorie) + " · " + fp(j.points) + " pts · " + esc(nomClasse(j)) + "</span>" +
      "</span>" +
      deltaBadge(j.variation) +
      "</div>"
    );
  }

  function kpi(label, value, sub) {
    return (
      '<div class="kpi"><div class="kpi-label">' + esc(label) + '</div><div class="kpi-value num">' + value +
      '</div><div class="kpi-sub">' + esc(sub) + "</div></div>"
    );
  }

  function joueurCard(j) {
    return (
      '<a class="player-card" href="#/joueur/' + j.id + '">' +
      '<div class="player-card-top">' +
      avatar(j) +
      '<div class="player-card-id">' +
      '<div class="player-card-name">' + nomComplet(j) + "</div>" +
      '<div class="player-card-meta">' + esc(j.categorie) + " · " + esc(j.type) + "</div>" +
      "</div>" +
      "</div>" +
      '<div class="player-card-mid">' +
      '<div class="player-points num">' + fp(j.points) + "<small>pts</small></div>" +
      deltaBadge(j.variation) +
      "</div>" +
      '<div class="player-card-foot">' +
      '<span class="chip' + (estClasse(j) ? " chip-accent" : "") + '">' + esc(nomClasse(j)) + "</span>" +
      '<span class="chip">Licence ' + esc(j.licence) + "</span>" +
      "</div></a>"
    );
  }

  function tournoiCard(t) {
    var st = statsTournoi(t.id);
    var v = dm(t.date);
    var lieu = t.lieu ? esc(t.lieu) + " · " : "";
    return (
      '<a class="tournoi-card" href="#/competition/' + t.id + '">' +
      '<div class="tournoi-head">' +
      '<div class="date-chip"><div class="d">' + v.day + '</div><div class="m">' + v.month + "</div></div>" +
      '<div style="flex:1;min-width:0">' +
      '<div class="tournoi-title">' + esc(t.nom) + "</div>" +
      '<div class="tournoi-loc">' + icon("pin") + lieu + esc(t.type) + " · " + esc(periode(t)) + "</div>" +
      "</div></div>" +
      '<div class="tournoi-stats">' +
      '<div class="mini-stat"><div class="v">' + st.nbJoueurs + '</div><div class="l">Joueurs</div></div>' +
      '<div class="mini-stat"><div class="v">' + st.v + " / " + st.d + '</div><div class="l">V / D</div></div>' +
      '<div class="mini-stat"><div class="v">' + st.perfs + '</div><div class="l">Perfs</div></div>' +
      "</div></a>"
    );
  }

  function evenementCard(e) {
    var v = dm(e.date);
    return (
      '<div class="tournoi-card avenir">' +
      '<div class="tournoi-head">' +
      '<div class="date-chip"><div class="d">' + v.day + '</div><div class="m">' + v.month + "</div></div>" +
      '<div style="flex:1;min-width:0">' +
      '<div class="tournoi-title">' + esc(e.nom) + "</div>" +
      '<div class="tournoi-loc">' + icon("pin") + '<span class="ev-loc">' +
      (e.lieu ? esc(e.lieu) + (e.salle ? " — " + esc(e.salle) : "") : "Lieu à confirmer") +
      "</span></div></div>" +
      '<span class="chip chip-accent">À venir</span>' +
      "</div>" +
      '<div class="tournoi-stats">' +
      '<div class="mini-stat"><div class="v" style="font-size:15px">' + esc(e.type) + '</div><div class="l">Épreuve</div></div>' +
      '<div class="mini-stat"><div class="v" style="font-size:15px">' + esc(dansCombienDeJours(e.date)) + '</div><div class="l">' + esc(periode(e)) + "</div></div>" +
      "</div></div>"
    );
  }

  function ligneMatch(m) {
    var setsHtml = "";
    if (m.sets && m.sets.length) {
      var details = m.sets
        .map(function (s) {
          var gagne = s[0] > s[1];
          return '<span style="color:' + (gagne ? "var(--ok)" : "var(--bad)") + '">' + s[0] + "-" + s[1] + "</span>";
        })
        .join(" ");
      setsHtml =
        '<div style="font-size:11.5px;color:var(--ink-3);margin-top:3px" title="Détail des sets">' +
        (m.setsScore ? '<strong style="color:var(--ink-2)">' + m.setsScore + "</strong> · " : "") +
        details +
        "</div>";
    }
    return (
      '<tr class="' + (m.perf ? "perf-row" : "") + '">' +
      "<td><strong>" + esc(m.adversaire) + "</strong>" +
      (m.perf ? ' <span class="badge-perf">perf</span>' : "") +
      (m.contrePerf ? ' <span class="badge-cp">contre</span>' : "") +
      setsHtml + "</td>" +
      '<td style="color:var(--ink-3);font-size:12px">' + esc(m.clubAdv || "—") + "</td>" +
      '<td class="center num">' + (m.pointsAdv != null ? fp(m.pointsAdv) : "—") + "</td>" +
      '<td class="center num" style="color:' + (m.ecart > 0 ? "var(--ok)" : "var(--ink-3)") + '">' +
      (m.ecart != null ? (m.ecart > 0 ? "+" : "") + fp(m.ecart) : "—") + "</td>" +
      '<td class="center num" style="font-weight:700;color:' + (m.points > 0 ? "var(--ok)" : "var(--bad)") + '">' +
      (m.estime ? '<span title="Estimation au barème FFTT" style="color:var(--ink-3)">≈ </span>' : "") +
      (m.points > 0 ? "+" : "") + fp(m.points) + "</td>" +
      '<td class="center"><span class="' + (m.resultat === "V" ? "res-v" : "res-d") + '">' + m.resultat + "</span></td>" +
      "</tr>"
    );
  }

  function blocTournoi(p, ouvert) {
    var t = p.tournoi;
    return (
      '<details class="tourney-block"' + (ouvert ? " open" : "") + ">" +
      "<summary>" +
      '<div class="tb-id"><div class="tb-name">' + esc(t.nom) + "</div>" +
      '<div class="tb-loc">' + esc(periode(t)) + " · " + esc(t.type) + "</div></div>" +
      '<div class="tb-right">' +
      '<span class="chip">' + p.v + " V · " + p.d + " D</span>" +
      (p.perfs ? '<span class="chip chip-accent">' + p.perfs + " perf" + (p.perfs > 1 ? "s" : "") + "</span>" : "") +
      '<span class="delta ' + (p.pts >= 0 ? "pos" : "neg") + '">' + (p.pts > 0 ? "+" : "") + fp(p.pts) + " pts</span>" +
      icon("chev", "tb-chev") +
      "</div></summary>" +
      '<div class="tb-body"><div style="overflow-x:auto"><table class="matches"><thead><tr>' +
      "<th>Adversaire</th><th>Club</th><th class=\"center\">Class. adv.</th><th class=\"center\">Écart</th><th class=\"center\">Points</th><th class=\"center\">Rés.</th>" +
      "</tr></thead><tbody>" +
      p.matchs.map(ligneMatch).join("") +
      "</tbody></table></div></div></details>"
    );
  }

  /* ====================================================================== */
  /*  4. Vue — Accueil                                                      */
  /* ====================================================================== */
  function viewAccueil() {
    var c = statsClub();
    var tops = c.progressions.slice(0, 8);
    var bp = c.best;

    var html = "";

    html += '<section class="hero rise">';
    html += "<div>";
    html += '<p class="eyebrow">Saison ' + esc(CLUB.saisonCourante) + " · " + esc(CLUB.departement) + "</p>";
    html += "<h1>Les classements du<br />club de tennis de table<br /><span class=\"hl\">" + esc(CLUB.nom) + "</span></h1>";
    html +=
      '<p class="lede">Les ' + c.nb + " licenciés du club, leurs points FFTT actuels, leur catégorie et leur progression depuis le début de la saison.</p>";
    html += '<div class="hero-actions">';
    html += '<a class="btn btn-primary" href="#/joueurs">Voir les joueurs' + icon("arrowRight") + "</a>";
    html += '<a class="btn btn-ghost" href="#/classements">Le classement complet</a>';
    html += "</div>";
    html += '<div class="hero-meta">';
    html += "<div><strong>" + c.nb + "</strong><span>licenciés</span></div>";
    html += "<div><strong>" + c.compet + "</strong><span>compétiteurs</span></div>";
    html += "<div><strong>" + c.familles.Jeunes + "</strong><span>jeunes</span></div>";
    html += "<div><strong>" + n(Math.round(c.total)) + "</strong><span>points cumulés</span></div>";
    html += "</div>";
    html += "</div>";

    if (bp) {
      html += '<div class="spotlight rise-2">';
      html += '<div class="spotlight-top">';
      html += '<span class="spotlight-label">Meilleure progression</span>';
      html += '<span class="chip" style="background:rgba(255,255,255,.14);border-color:transparent;color:#fff">Saison en cours</span>';
      html += "</div>";
      html += '<div class="spotlight-main">';
      html += avatar(bp, "lg");
      html += '<div><div class="spotlight-name">' + nomComplet(bp) + "</div>";
      html += '<div class="spotlight-sub">' + esc(bp.categorie) + " · " + esc(bp.type) + "</div></div>";
      html += "</div>";
      html += '<div class="spotlight-figure"><span class="big">' + signedPts(bp.variation) + '</span><span class="unit">points gagnés</span></div>';
      html += '<div class="spotlight-delta">' + fp(bp.pointsOfficiels) + " → " + fp(bp.points) + " points FFTT</div>";
      html += '<div class="spotlight-foot"><span>' + esc(nomClasse(bp)) + " · " + ord(rangClub[bp.id]) + " du club</span>";
      html += '<a href="#/joueur/' + bp.id + '">Voir sa fiche →</a></div>';
      html += "</div>";
    }

    html += "</section>";

    html += '<section class="kpis rise-3">';
    html += kpi("Licenciés", c.nb, "saison " + CLUB.saisonCourante);
    html += kpi("Compétiteurs", c.compet, (c.nb - c.compet) + " licences loisir");
    html += kpi("Moyenne du club", fp(c.moyenne), "points par licencié");
    html += kpi("En progression", c.progressions.length, "joueurs en hausse");
    html += "</section>";

    // À venir
    var venir = prochainsEvenements(3);
    if (venir.length) {
      html += '<section class="block">';
      html += '<div class="section-head"><div><h2>À venir</h2><p>Les prochains rendez-vous du club</p></div><a class="link-more" href="#/competitions">Tout le calendrier →</a></div>';
      html += '<div class="tournois-grid">' + venir.map(evenementCard).join("") + "</div>";
      html += "</section>";
    }

    // Top progressions + répartition
    html += '<section class="block grid-2">';
    html += '<div class="card chart-card"><div class="chart-head"><div><h3>Répartition des classements</h3><p class="sub">Nombre de licenciés par niveau FFTT</p></div></div>';
    html += '<div id="chartClasses"></div></div>';

    html += '<div class="card card-pad"><div class="section-head" style="margin-bottom:8px"><div><h2 style="font-size:17px">Progressions de la saison</h2></div></div>';
    html += tops.length ? tops.map(function (j, i) { return progressRow(j, i + 1); }).join("") : emptyState("Aucune progression", "Aucun joueur n'a gagné de points pour l'instant.");
    html += "</div>";
    html += "</section>";

    // Dernières compétitions
    var recents = tournoisTries().slice(0, 3);
    if (recents.length) {
      html += '<section class="block">';
      html += '<div class="section-head"><div><h2>Dernières compétitions</h2><p>Les derniers week-ends de compétition du club</p></div><a class="link-more" href="#/competitions">Toutes les compétitions →</a></div>';
      html += '<div class="tournois-grid">' + recents.map(tournoiCard).join("") + "</div>";
      html += "</section>";
    }

    // Familles + plus classés
    html += '<section class="block grid-2-even">';
    html += '<div class="card card-pad"><h2 style="font-size:17px;margin-bottom:4px">Les familles du club</h2><p style="font-size:12.5px;color:var(--ink-3);margin-bottom:8px">Répartition des licenciés</p>';
    html += '<div class="progress-row" style="border:0;padding:8px 0"><span class="pr-body"><span class="pr-name">Seniors</span></span><strong class="num">' + c.familles.Seniors + "</strong></div>";
    html += '<div class="progress-row" style="border:0;padding:8px 0"><span class="pr-body"><span class="pr-name">Vétérans</span></span><strong class="num">' + c.familles["Vétérans"] + "</strong></div>";
    html += '<div class="progress-row" style="border:0;padding:8px 0"><span class="pr-body"><span class="pr-name">Jeunes</span></span><strong class="num">' + c.familles.Jeunes + "</strong></div>";
    html += '<div class="progress-row" style="border:0;padding:8px 0"><span class="pr-body"><span class="pr-name">Licences compétition</span></span><strong class="num">' + c.compet + "</strong></div>";
    html += "</div>";

    html += '<div class="card card-pad"><h2 style="font-size:17px;margin-bottom:8px">Les mieux classés</h2>';
    html += tri.slice(0, 6).map(function (j, i) { return progressRow(j, i + 1); }).join("");
    html += '<div style="margin-top:12px"><a class="link-more" href="#/classements">Classement complet →</a></div>';
    html += "</div>";
    html += "</section>";

    document.title = CLUB.nom + " — Classements et progression des joueurs";
    document.getElementById("app").innerHTML = html;

    var items = Object.keys(c.parClasse)
      .sort(function (a, b) {
        if (a === "NC") return -1;
        if (b === "NC") return 1;
        return Number(a) - Number(b);
      })
      .map(function (k) {
        return {
          label: k === "NC" ? "NC" : k,
          value: c.parClasse[k],
          full: k === "NC" ? "Non classé" : "Classement " + k
        };
      });

    PP.charts.bars(document.getElementById("chartClasses"), {
      items: items,
      height: 250,
      posColor: PP.palette().brand,
      ariaLabel: "Répartition des classements du club"
    });
  }

  /* ====================================================================== */
  /*  5. Vue — Joueurs                                                      */
  /* ====================================================================== */
  var ui = { q: "", famille: "Toutes", type: "Tous", tri: "points" };

  function viewJoueurs() {
    var familles = ["Toutes", "Seniors", "Vétérans", "Jeunes"];

    var html = "";
    html += '<section style="padding-top:38px">';
    html += '<div class="section-head"><div><p class="eyebrow">Effectif</p><h1 style="font-size:clamp(30px,4vw,44px);margin-top:10px">Les joueurs du club</h1>';
    html += "<p>" + JOUEURS.length + " licenciés · points FFTT de la saison " + esc(CLUB.saisonCourante) + "</p></div></div>";

    html += '<div class="toolbar">';
    html += '<label class="search">' + icon("search") + '<input id="q" type="search" placeholder="Rechercher un joueur…" value="' + esc(ui.q) + '" autocomplete="off" /></label>';
    html += '<div class="seg" id="famSeg">';
    familles.forEach(function (f) {
      html += '<button type="button" data-fam="' + esc(f) + '" aria-pressed="' + (ui.famille === f) + '">' + esc(f) + "</button>";
    });
    html += "</div>";
    html += '<select class="select" id="typeSel" aria-label="Type de licence">';
    ["Tous", "Compétition", "Loisir"].forEach(function (t) {
      html += '<option value="' + t + '"' + (ui.type === t ? " selected" : "") + ">" + (t === "Tous" ? "Toutes licences" : t) + "</option>";
    });
    html += "</select>";
    html += '<select class="select" id="triSel" aria-label="Trier par">';
    [["points", "Classement (pts)"], ["progression", "Progression"], ["nom", "Nom (A→Z)"], ["categorie", "Catégorie"]].forEach(function (o) {
      html += '<option value="' + o[0] + '"' + (ui.tri === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
    });
    html += "</select>";
    html += "</div>";

    html += '<p id="countLine" style="font-size:13px;color:var(--ink-3);margin:-6px 0 14px"></p>';
    html += '<div class="players-grid" id="playersGrid"></div>';
    html += "</section>";

    document.title = "Joueurs — " + CLUB.nom;
    document.getElementById("app").innerHTML = html;
    renderPlayersGrid();

    var input = document.getElementById("q");
    input.addEventListener("input", function () { ui.q = input.value; renderPlayersGrid(); });

    document.getElementById("famSeg").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-fam]");
      if (!b) return;
      ui.famille = b.getAttribute("data-fam");
      Array.prototype.forEach.call(this.querySelectorAll("button"), function (x) {
        x.setAttribute("aria-pressed", String(x === b));
      });
      renderPlayersGrid();
    });
    document.getElementById("typeSel").addEventListener("change", function () { ui.type = this.value; renderPlayersGrid(); });
    document.getElementById("triSel").addEventListener("change", function () { ui.tri = this.value; renderPlayersGrid(); });
  }

  function renderPlayersGrid() {
    var q = ui.q.trim().toLowerCase();
    var list = JOUEURS.filter(function (j) {
      if (ui.famille !== "Toutes" && j.famille !== ui.famille) return false;
      if (ui.type !== "Tous" && j.type !== ui.type) return false;
      if (!q) return true;
      return (j.prenom + " " + j.nom + " " + j.categorie + " " + j.licence).toLowerCase().indexOf(q) >= 0;
    });

    list.sort(function (a, b) {
      if (ui.tri === "progression") return (b.variation || 0) - (a.variation || 0);
      if (ui.tri === "nom") return (a.nom + " " + a.prenom).localeCompare(b.nom + " " + b.prenom, "fr");
      if (ui.tri === "categorie") return a.categorie.localeCompare(b.categorie, "fr") || (b.points || 0) - (a.points || 0);
      return (b.points || 0) - (a.points || 0);
    });

    var grid = document.getElementById("playersGrid");
    var count = document.getElementById("countLine");
    if (!grid) return;

    if (!list.length) {
      grid.innerHTML = emptyState("Aucun joueur trouvé", "Modifiez votre recherche ou les filtres.");
      if (count) count.textContent = "";
      return;
    }
    if (count) count.textContent = list.length + (list.length > 1 ? " joueurs affichés" : " joueur affiché");
    grid.innerHTML = list.map(joueurCard).join("");
  }

  /* ====================================================================== */
  /*  6. Vue — Fiche joueur                                                 */
  /* ====================================================================== */
  function viewJoueur(id) {
    var j = byId[id];
    if (!j) {
      document.getElementById("app").innerHTML =
        emptyState("Joueur introuvable", "Ce licencié n'existe pas dans les données.") +
        '<p style="text-align:center;margin-top:16px"><a class="btn btn-ghost" href="#/joueurs">Retour aux joueurs</a></p>';
      document.title = "Joueur introuvable — " + CLUB.nom;
      return;
    }

    var c = statsClub();
    var rang = rangClub[j.id];
    var rangCat = rangCategorie(j);
    var sj = statsJoueur(j.id);
    var position = c.max > c.min ? ((j.points - c.min) / (c.max - c.min)) * 100 : 100;

    var html = "";
    html += '<a class="back-link" href="#/joueurs">' + icon("arrow") + " Tous les joueurs</a>";

    html += '<div class="profile rise">';
    html += avatar(j, "xl");
    html += '<div class="profile-id"><h1>' + nomComplet(j) + "</h1>";
    html += '<div class="profile-chips">';
    html += '<span class="chip">' + esc(j.categorie) + "</span>";
    html += '<span class="chip">' + esc(j.type) + "</span>";
    html += '<span class="chip">' + esc(nomClasse(j)) + "</span>";
    html += '<span class="chip">' + ord(rangCat) + " de sa catégorie</span>";
    html += '<span class="chip">Licence FFTT ' + esc(j.licence) + "</span>";
    html += "</div></div>";
    html += '<div class="profile-score"><div class="lbl">Points FFTT</div><div class="val num">' + fp(j.points) + "</div>";
    html += '<div style="margin-top:8px">' + deltaBadge(j.variation, " pts") + ' <span style="font-size:11.5px;color:var(--ink-3)">depuis la phase 1</span></div></div>';
    html += "</div>";

    html += '<div class="tiles rise-2">';
    html += tile("Points actuels", fp(j.points), "pts", j.pointsMensuels != null ? "points mensuels" : "points officiels");
    html += tile("Points gagnés", fp(sj.gagnes), "pts", fp(Math.abs(sj.cedes)) + " cédés");
    html += tile("Début de saison", fp(j.pointsOfficiels), "pts", "phase 1");
    html += tile("Progression", signedPts(j.variation), "pts", j.progMensuelle != null ? signedPts(j.progMensuelle) + " ce mois-ci" : "stable");
    html += tile("Matchs joués", sj.n, "", sj.v + " V · " + sj.d + " D");
    html += tile("Perfs", sj.perfs, "", sj.cp + " contre-perf" + (sj.cp > 1 ? "s" : ""));
    html += tile("Rang au club", ord(rang), "", "sur " + c.nb + " licenciés");
    html += "</div>";

    // carrière
    if (j.historique && j.historique.length >= 2) {
      var h0 = j.historique[0];
      var hN = j.historique[j.historique.length - 1];
      var gain = Math.round((hN.points - h0.points) * 10) / 10;
      html += '<section class="block"><div class="card chart-card">';
      html += '<div class="chart-head"><div><h3>Classement de toute sa carrière</h3>';
      html += '<p class="sub">Points FFTT depuis ' + esc(libelleMois(h0.date)) + " — " + j.historique.length + " relevés</p></div>";
      html += '<span class="chip ' + (gain >= 0 ? "chip-ok" : "chip-bad") + '">' + (gain > 0 ? "+" : "") + fp(gain) + " pts au total</span>";
      html += "</div>";
      html += '<div id="chartCarriere"></div></div></section>';
    }

    // position dans le club
    html += '<section class="block"><div class="card card-pad">';
    html += '<div class="section-head" style="margin-bottom:2px"><div><h2 style="font-size:17px">Sa position dans le club</h2>';
    html += '<p style="font-size:12.5px;color:var(--ink-3);margin-top:3px">Points FFTT comparés à l\'ensemble des licenciés</p></div>';
    html += '<span class="chip">' + rang + "e / " + c.nb + "</span></div>";
    html += '<div class="gauge"><div class="gauge-fill" style="width:' + Math.max(2, Math.min(100, position)) + '%"></div>';
    html += '<div class="gauge-dot" style="left:' + Math.max(1, Math.min(99, position)) + '%"></div></div>';
    html += '<div class="gauge-labels"><span>' + fp(c.min) + " pts</span><span>moyenne " + fp(c.moyenne) + " pts</span><span>" + fp(c.max) + " pts</span></div>";
    html += "</div></section>";

    // compétitions
    html += '<section class="block">';
    html += '<div class="section-head"><div><h2>Tournois et compétitions</h2>';
    html += "<p>" + sj.parcours.length + " compétition" + (sj.parcours.length > 1 ? "s" : "") + " · " + sj.n + " matchs · " + sj.taux + " % de victoires</p></div>";
    if (sj.parcours.length) html += '<span class="chip">' + (sj.pts > 0 ? "+" : "") + fp(sj.pts) + " pts sur les matchs</span>";
    html += "</div>";

    if (sj.parcours.length) {
      html += '<p style="font-size:12.5px;color:var(--ink-3);margin:-8px 0 14px">Cliquez sur une compétition pour le détail des matchs. Les points sont ceux attribués par la FFTT match par match ; un « ≈ » signale une estimation au barème officiel, en attendant la publication fédérale.</p>';
      html += sj.parcours.map(function (p, i) { return blocTournoi(p, i === 0); }).join("");
    } else {
      html += emptyState(
        "Aucun match enregistré",
        "Ce licencié n'a disputé aucune rencontre comptabilisée par la FFTT cette saison. Ses résultats apparaîtront ici dès qu'il aura joué."
      );
    }
    html += "</section>";

    document.title = (j.prenom ? j.prenom + " " : "") + j.nom + " — " + CLUB.nom;
    document.getElementById("app").innerHTML = html;

    if (j.historique && j.historique.length >= 2 && document.getElementById("chartCarriere")) {
      PP.charts.line(document.getElementById("chartCarriere"), {
        points: j.historique.map(function (h) {
          return { label: moisAnnee(h.date), full: libelleMois(h.date), value: h.points };
        }),
        height: 300,
        formatValue: function (v) { return fp(v) + " pts"; },
        ariaLabel: "Évolution du classement de " + j.prenom + " " + j.nom
      });
    }
  }

  function tile(lbl, val, unit, sub) {
    return (
      '<div class="tile"><div class="t-lbl">' + esc(lbl) + '</div><div class="t-val num">' + val +
      (unit ? "<small> " + esc(unit) + "</small>" : "") + "</div>" +
      (sub ? '<div class="t-sub">' + esc(sub) + "</div>" : "") + "</div>"
    );
  }

  /* ====================================================================== */
  /*  7. Vue — Classements                                                  */
  /* ====================================================================== */
  function viewClassements() {
    var c = statsClub();

    var html = "";
    html += '<section style="padding-top:38px">';
    html += '<div class="section-head"><div><p class="eyebrow">Classement</p><h1 style="font-size:clamp(30px,4vw,44px);margin-top:10px">Classement du club</h1>';
    html += "<p>Les " + c.nb + " licenciés classés par points FFTT · " + CLUB.saisonCourante + "</p></div></div>";

    html += '<div class="toolbar"><div class="seg" id="famSeg2">';
    ["Toutes", "Seniors", "Vétérans", "Jeunes"].forEach(function (f) {
      html += '<button type="button" data-fam="' + esc(f) + '" aria-pressed="' + (ui.famille === f) + '">' + esc(f) + "</button>";
    });
    html += "</div>";
    html += '<select class="select" id="typeSel2" aria-label="Type de licence">';
    ["Tous", "Compétition", "Loisir"].forEach(function (t) {
      html += '<option value="' + t + '"' + (ui.type === t ? " selected" : "") + ">" + (t === "Tous" ? "Toutes licences" : t) + "</option>";
    });
    html += "</select>";
    html += '<span id="tCount" style="font-size:13px;color:var(--ink-3);margin-left:auto"></span>';
    html += "</div>";

    html += '<div class="table-wrap"><table class="data"><thead><tr>';
    html += '<th class="center">#</th><th>Joueur</th><th class="center">Catégorie</th><th class="center">Licence</th><th class="right">Points</th><th class="center">Classement</th><th class="right">Progression</th>';
    html += '</tr></thead><tbody id="classBody"></tbody></table></div>';
    html += "</section>";

    document.title = "Classement — " + CLUB.nom;
    document.getElementById("app").innerHTML = html;
    renderClassement();

    document.getElementById("famSeg2").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-fam]");
      if (!b) return;
      ui.famille = b.getAttribute("data-fam");
      Array.prototype.forEach.call(this.querySelectorAll("button"), function (x) {
        x.setAttribute("aria-pressed", String(x === b));
      });
      renderClassement();
    });
    document.getElementById("typeSel2").addEventListener("change", function () { ui.type = this.value; renderClassement(); });
  }

  function renderClassement() {
    var list = tri.filter(function (j) {
      if (ui.famille !== "Toutes" && j.famille !== ui.famille) return false;
      if (ui.type !== "Tous" && j.type !== ui.type) return false;
      return true;
    });

    var body = document.getElementById("classBody");
    var cnt = document.getElementById("tCount");
    if (!body) return;
    if (cnt) cnt.textContent = list.length + " licencié" + (list.length > 1 ? "s" : "");

    body.innerHTML = list
      .map(function (j) {
        return (
          "<tr>" +
          '<td class="center rank-cell">' + rangClub[j.id] + "</td>" +
          '<td><a class="cell-player" href="#/joueur/' + j.id + '">' + avatar(j, "sm") +
          '<span class="name">' + nomComplet(j) + '</span></a></td>' +
          '<td class="center"><span class="chip">' + esc(j.categorie) + "</span></td>" +
          '<td class="center num" style="font-size:12.5px;color:var(--ink-3)">' + esc(j.licence) + "</td>" +
          '<td class="right num" style="font-weight:700">' + fp(j.points) + "</td>" +
          '<td class="center">' + esc(nomClasse(j)) + "</td>" +
          '<td class="right">' + deltaBadge(j.variation) + "</td>" +
          "</tr>"
        );
      })
      .join("");
  }

  /* ====================================================================== */
  /*  7. Vues — Compétitions                                                */
  /* ====================================================================== */
  var uiComp = { type: "Tous" };

  function viewCompetitions() {
    var types = ["Tous"];
    TOURNOIS.forEach(function (t) { if (types.indexOf(t.type) < 0) types.push(t.type); });

    var html = "";
    html += '<section style="padding-top:38px">';
    html += '<div class="section-head"><div><p class="eyebrow">Saison ' + esc(CLUB.saisonCourante) + '</p><h1 style="font-size:clamp(30px,4vw,44px);margin-top:10px">Les compétitions</h1>';
    html += "<p>" + TOURNOIS.length + " compétitions · " + MATCHS.length + " matchs disputés par le club</p></div></div>";

    var venir = prochainsEvenements();
    if (venir.length) {
      html += '<div class="section-head" style="margin-top:6px"><div><h2 style="font-size:19px">À venir</h2><p>Calendrier des prochaines épreuves</p></div></div>';
      html += '<div class="tournois-grid" style="margin-bottom:34px">' + venir.map(evenementCard).join("") + "</div>";
    }

    html += '<div class="section-head"><div><h2 style="font-size:19px">Compétitions passées</h2><p>Résultats du club depuis le début de la saison</p></div></div>';
    html += '<p style="font-size:12.5px;color:var(--ink-3);margin:-8px 0 14px;max-width:78ch">Les journées de championnat par équipes se jouent dans la salle du club qui reçoit : cette information ne figure pas dans l\'historique publié par la FFTT, le lieu reste donc vide pour ces rencontres. Les tournois et le critérium, eux, ont un lieu fixe.</p>';

    html += '<div class="toolbar"><div class="seg" id="typeSeg">';
    types.forEach(function (t) {
      html += '<button type="button" data-type="' + esc(t) + '" aria-pressed="' + (uiComp.type === t) + '">' + esc(t) + "</button>";
    });
    html += "</div>";
    html += '<span id="tCount" style="font-size:13px;color:var(--ink-3);margin-left:auto"></span>';
    html += "</div>";

    html += '<div class="tournois-grid" id="tournoisGrid"></div>';
    html += "</section>";

    document.title = "Compétitions — " + CLUB.nom;
    document.getElementById("app").innerHTML = html;
    renderCompetitions();

    document.getElementById("typeSeg").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-type]");
      if (!b) return;
      uiComp.type = b.getAttribute("data-type");
      Array.prototype.forEach.call(this.querySelectorAll("button"), function (x) {
        x.setAttribute("aria-pressed", String(x === b));
      });
      renderCompetitions();
    });
  }

  function renderCompetitions() {
    var list = tournoisTries().filter(function (t) {
      return uiComp.type === "Tous" || t.type === uiComp.type;
    });
    var grid = document.getElementById("tournoisGrid");
    var cnt = document.getElementById("tCount");
    if (!grid) return;
    if (!list.length) {
      grid.innerHTML = emptyState("Aucune compétition", "Aucune compétition ne correspond à ce filtre.");
      return;
    }
    if (cnt) cnt.textContent = list.length + " compétition" + (list.length > 1 ? "s" : "");
    grid.innerHTML = list.map(tournoiCard).join("");
  }

  function viewCompetition(id) {
    var t = tournoiById[id];
    if (!t) {
      document.getElementById("app").innerHTML =
        emptyState("Compétition introuvable", "Cette compétition n'existe pas dans les données.");
      document.title = "Compétition introuvable — " + CLUB.nom;
      return;
    }
    var st = statsTournoi(t.id);
    var v = dm(t.date);

    var html = "";
    html += '<a class="back-link" href="#/competitions">' + icon("arrow") + " Toutes les compétitions</a>";

    html += '<div class="profile rise">';
    html += '<div class="date-chip" style="width:74px;padding:12px 4px 14px"><div class="d" style="font-size:30px">' + v.day + '</div><div class="m">' + v.month + "</div></div>";
    html += '<div class="profile-id"><h1>' + esc(t.nom) + "</h1>";
    html += '<div class="profile-chips"><span class="chip chip-accent">' + esc(t.type) + "</span>";
    html += '<span class="chip">' + esc(periode(t)) + "</span>";
    if (t.lieu) html += '<span class="chip">' + esc(t.lieu) + "</span>";
    html += "</div>";
    if (t.lieu) {
      html += '<p style="font-size:13px;color:var(--ink-2);display:flex;align-items:center;gap:6px;margin-top:10px">' + icon("pin") +
        esc(t.salle ? t.salle + ", " + t.lieu : t.lieu) + "</p>";
    }
    html += "</div>";
    html += '<div class="profile-score"><div class="lbl">Points des matchs</div><div class="val num">' + (st.points > 0 ? "+" : "") + fp(st.points) + "</div></div>";
    html += "</div>";

    html += '<div class="tiles rise-2">';
    html += tile("Joueurs du club", st.nbJoueurs, "", "engagés");
    html += tile("Matchs", st.matchs.length, "", st.v + " V · " + st.d + " D");
    html += tile("Taux de victoire", pct(st.v, st.matchs.length), "%", "sur la compétition");
    html += tile("Perfs", st.perfs, "", st.best ? "meilleure : +" + fp(st.best.ecart) : "aucune");
    html += "</div>";

    html += '<section class="block"><div class="section-head"><div><h2>Résultats du club</h2><p>Classés par points rapportés</p></div></div>';
    html += '<div class="table-wrap"><table class="data"><thead><tr>';
    html += '<th>Joueur</th><th class="center">Catégorie</th><th class="center">Matchs</th><th class="center">V / D</th><th class="center">Perfs</th><th class="right">Meilleure perf</th><th class="right">Points</th>';
    html += "</tr></thead><tbody>";
    st.lignes.forEach(function (l) {
      html += "<tr>";
      html += '<td><a class="cell-player" href="#/joueur/' + l.joueur.id + '">' + avatar(l.joueur, "sm") + '<span class="name">' + nomComplet(l.joueur) + "</span></a></td>";
      html += '<td class="center"><span class="chip">' + esc(l.joueur.categorie) + "</span></td>";
      html += '<td class="center num">' + l.matchs.length + "</td>";
      html += '<td class="center num"><span class="res-v">' + l.v + '</span> / <span class="res-d">' + l.d + "</span></td>";
      html += '<td class="center num">' + (l.perfs || "—") + "</td>";
      html += '<td class="right num">' + (l.best ? "+" + fp(l.best.ecart) + " pts" : "—") + "</td>";
      html += '<td class="right num" style="font-weight:700;color:' + (l.pts >= 0 ? "var(--ok)" : "var(--bad)") + '">' + (l.pts > 0 ? "+" : "") + fp(l.pts) + "</td>";
      html += "</tr>";
    });
    html += "</tbody></table></div></section>";

    var perfs = st.matchs
      .filter(function (m) { return m.perf; })
      .map(function (m) { return { m: m, j: byId[m.joueurId], t: t }; })
      .sort(function (a, b) { return b.m.ecart - a.m.ecart; })
      .slice(0, 8);

    if (perfs.length) {
      html += '<section class="block"><div class="card card-pad"><h2 style="font-size:17px;margin-bottom:6px">Les plus belles perfs du week-end</h2>';
      html += '<div class="perf-list">' + perfs.map(perfItem).join("") + "</div></div></section>";
    }

    document.title = t.nom + " — " + CLUB.nom;
    document.getElementById("app").innerHTML = html;
  }

  function perfItem(r) {
    var m = r.m, j = r.j, t = r.t;
    return (
      '<div class="perf-item">' +
      avatar(j, "sm") +
      '<div class="perf-body">' +
      '<div class="perf-name"><a href="#/joueur/' + j.id + '">' + nomComplet(j) + "</a></div>" +
      '<div class="perf-detail">bat ' + esc(m.adversaire) + " (" + fp(m.pointsAdv) + " pts, " + fp(m.ecart) + " au-dessus)" +
      (t ? " · " + esc(t.nom) : "") + " · " + esc(m.date.slice(8, 10)) + "/" + esc(m.date.slice(5, 7)) + "</div>" +
      "</div>" +
      '<span class="perf-gain">+' + fp(m.points) + " pts</span>" +
      "</div>"
    );
  }

  /* ====================================================================== */
  /*  9. Routeur                                                            */
  /* ====================================================================== */
  var ROUTES = {
    "": viewAccueil,
    joueurs: viewJoueurs,
    classements: viewClassements,
    competitions: viewCompetitions
  };

  function parseHash() {
    var h = location.hash.replace(/^#/, "");
    if (!h || h === "/") return [];
    return h.split("/").filter(Boolean);
  }

  function setActiveNav(section) {
    Array.prototype.forEach.call(document.querySelectorAll("#nav a"), function (a) {
      a.classList.toggle("is-active", a.getAttribute("data-route") === section);
    });
  }

  function render() {
    var parts = parseHash();
    var base = parts[0] || "";
    var app = document.getElementById("app");
    app.innerHTML = "";
    setActiveNav(base === "" ? "accueil" : base);

    if (base === "joueur") {
      viewJoueur(parts[1]);
    } else if (base === "competition") {
      viewCompetition(parts[1]);
    } else if (ROUTES[base]) {
      ROUTES[base]();
    } else {
      document.getElementById("app").innerHTML =
        emptyState("Page introuvable", "Cette adresse ne correspond à aucune page.") +
        '<p style="text-align:center;margin-top:16px"><a class="btn btn-ghost" href="#/">Retour à l\'accueil</a></p>';
      document.title = "Page introuvable — " + CLUB.nom;
    }

    window.scrollTo(0, 0);
  }

  /* ====================================================================== */
  /*  10. Thème + initialisation                                            */
  /* ====================================================================== */
  function appliquerTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("pp-theme", t); } catch (e) {}
  }

  function initTheme() {
    var forced = /[?&]theme=(dark|light)\b/.exec(location.search || "");
    if (forced) { appliquerTheme(forced[1]); return; }
    var t = "light";
    try {
      var saved = localStorage.getItem("pp-theme");
      if (saved) t = saved;
      else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) t = "dark";
    } catch (e) {}
    appliquerTheme(t);
  }

  function init() {
    initTheme();

    var sp = document.getElementById("seasonPick");
    var chip = document.createElement("span");
    chip.className = "season-chip";
    chip.textContent = "Saison " + CLUB.saisonCourante;
    sp.appendChild(chip);

    document.getElementById("themeBtn").addEventListener("click", function () {
      var cur = document.documentElement.getAttribute("data-theme");
      appliquerTheme(cur === "dark" ? "light" : "dark");
      render();
    });

    document.getElementById("footerClub").textContent = CLUB.nom;
    document.getElementById("footerAdresse").textContent = "Tennis de table · " + CLUB.ville + " (" + CLUB.departement + ")";
    document.getElementById("footerNote").innerHTML =
      "Salle : " + esc(CLUB.salle) + " · " +
      "Classements et résultats FFTT relevés le " + esc(dateMaj()) + ".";

    window.addEventListener("hashchange", render);
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.PP.app = { render: render };
})();
