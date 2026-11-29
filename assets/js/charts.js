/* ==========================================================================
   Périgny Ping — graphiques SVG maison (aucune dépendance)
   ========================================================================== */
(function () {
  "use strict";

  var PP = (window.PP = window.PP || {});
  var charts = (PP.charts = {});

  var NS = "http://www.w3.org/2000/svg";

  function css(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function palette() {
    return {
      ink: css("--ink"),
      ink2: css("--ink-2"),
      ink3: css("--ink-3"),
      line: css("--line"),
      lineStrong: css("--line-strong"),
      surface: css("--surface"),
      surface2: css("--surface-2"),
      surface3: css("--surface-3"),
      accent: css("--accent"),
      brand: css("--brand-2"),
      ok: css("--ok"),
      bad: css("--bad")
    };
  }

  /* --- échelles --------------------------------------------------------- */
  function niceScale(min, max, count) {
    if (!isFinite(min) || !isFinite(max)) {
      min = 0;
      max = 1;
    }
    if (min === max) {
      min -= 1;
      max += 1;
    }
    var span = max - min;
    var raw = span / count;
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var norm = raw / mag;
    var step;
    if (norm <= 1) step = 1;
    else if (norm <= 2) step = 2;
    else if (norm <= 2.5) step = 2.5;
    else if (norm <= 5) step = 5;
    else step = 10;
    step *= mag;

    var lo = Math.floor(min / step) * step;
    var hi = Math.ceil(max / step) * step;
    var ticks = [];
    for (var v = lo; v <= hi + step * 1e-6; v += step) {
      ticks.push(Math.round(v * 1e6) / 1e6);
    }
    return { lo: lo, hi: hi, ticks: ticks, step: step };
  }

  /* --- courbe lissée (monotone) ----------------------------------------- */
  function smoothPath(pts) {
    var n = pts.length;
    if (n === 0) return "";
    if (n === 1) return "M " + pts[0][0] + " " + pts[0][1];
    var i;
    var dx = [];
    var m = [];
    for (i = 0; i < n - 1; i++) {
      dx[i] = pts[i + 1][0] - pts[i][0] || 1e-6;
      m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i];
    }
    var t = [];
    t[0] = m[0];
    t[n - 1] = m[n - 2];
    for (i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] <= 0) {
        t[i] = 0;
      } else {
        var w1 = 2 * dx[i] + dx[i - 1];
        var w2 = dx[i] + 2 * dx[i - 1];
        t[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
      }
    }
    var d = "M " + pts[0][0] + " " + pts[0][1];
    for (i = 0; i < n - 1; i++) {
      var h = (pts[i + 1][0] - pts[i][0]) / 3;
      d +=
        " C " + (pts[i][0] + h) + " " + (pts[i][1] + t[i] * h) +
        " " + (pts[i + 1][0] - h) + " " + (pts[i + 1][1] - t[i + 1] * h) +
        " " + pts[i + 1][0] + " " + pts[i + 1][1];
    }
    return d;
  }

  function el(name, attrs) {
    var node = document.createElementNS(NS, name);
    if (attrs) {
      for (var k in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, k)) node.setAttribute(k, attrs[k]);
      }
    }
    return node;
  }

  function fmtInt(n) {
    return Math.round(n).toLocaleString("fr-FR");
  }

  /* --- observation de taille -------------------------------------------- */
  function autosize(container, draw) {
    var last = -1;
    function run() {
      var w = Math.round(container.clientWidth || 0);
      if (w < 40) return;
      if (Math.abs(w - last) < 3) return;
      last = w;
      draw(w);
    }
    run();
    if (typeof ResizeObserver !== "undefined") {
      var ro = new ResizeObserver(function () {
        run();
      });
      ro.observe(container);
    } else {
      window.addEventListener("resize", run);
    }
  }

  /* ====================================================================== */
  /*  Courbe                                                               */
  /* ====================================================================== */
  charts.line = function (container, opts) {
    opts = opts || {};
    var points = opts.points || [];
    var H = opts.height || 240;

    function draw(W) {
      container.innerHTML = "";
      container.classList.add("chart-wrap");

      if (!points.length) {
        var e = document.createElement("div");
        e.className = "empty";
        e.innerHTML = "<h3>Pas encore de données</h3><p>Ce joueur n'a pas de tournoi enregistré.</p>";
        container.appendChild(e);
        return;
      }

      var c = palette();
      var pad = { l: 46, r: 16, t: 18, b: 30 };
      var values = points.map(function (p) { return p.value; });
      var lo0 = Math.min.apply(null, values);
      var hi0 = Math.max.apply(null, values);
      if (opts.baseline != null) {
        lo0 = Math.min(lo0, opts.baseline);
        hi0 = Math.max(hi0, opts.baseline);
      }
      var scale = niceScale(lo0, hi0, 4);
      var x0 = pad.l;
      var x1 = W - pad.r;
      var y0 = pad.t;
      var y1 = H - pad.b;

      function Y(v) {
        return y1 - ((v - scale.lo) / (scale.hi - scale.lo)) * (y1 - y0);
      }
      function X(i) {
        if (points.length === 1) return (x0 + x1) / 2;
        return x0 + (i / (points.length - 1)) * (x1 - x0);
      }

      var svg = el("svg", {
        viewBox: "0 0 " + W + " " + H,
        width: W,
        height: H,
        role: "img",
        "aria-label": opts.ariaLabel || "Graphique d'évolution"
      });
      svg.style.display = "block";
      svg.style.width = "100%";
      svg.style.height = "auto";

      var uid = "g" + Math.random().toString(36).slice(2, 8);

      // dégradé
      var defs = el("defs");
      var grad = el("linearGradient", { id: uid, x1: "0", y1: "0", x2: "0", y2: "1" });
      var s1 = el("stop", { offset: "0%", "stop-color": opts.color || c.brand, "stop-opacity": "0.26" });
      var s2 = el("stop", { offset: "100%", "stop-color": opts.color || c.brand, "stop-opacity": "0" });
      grad.appendChild(s1);
      grad.appendChild(s2);
      defs.appendChild(grad);
      svg.appendChild(defs);

      // grille + axe Y
      scale.ticks.forEach(function (tv) {
        var yy = Y(tv);
        if (yy < y0 - 1 || yy > y1 + 1) return;
        svg.appendChild(
          el("line", {
            x1: x0, y1: yy, x2: x1, y2: yy,
            stroke: c.line, "stroke-width": 1,
            "stroke-dasharray": tv === scale.lo ? "0" : "2 4"
          })
        );
        var t = el("text", {
          x: x0 - 10, y: yy + 4,
          "text-anchor": "end",
          fill: c.ink3,
          "font-size": "11",
          "font-family": "Inter, system-ui, sans-serif",
          "font-variant-numeric": "tabular-nums"
        });
        var valeurAxe = scale.step < 1 ? String(Math.round(tv * 10) / 10).replace(".", ",") : fmtInt(tv);
        t.textContent = valeurAxe;
        svg.appendChild(t);
      });

      // ligne de référence
      var yb = null;
      if (opts.baseline != null) {
        yb = Y(opts.baseline);
        svg.appendChild(
          el("line", {
            x1: x0, y1: yb, x2: x1, y2: yb,
            stroke: c.ink3, "stroke-width": 1, "stroke-dasharray": "5 5", opacity: "0.55"
          })
        );
      }

      // points
      var pts = points.map(function (p, i) { return [X(i), Y(p.value)]; });
      var path = smoothPath(pts);

      // aire
      var area =
        path +
        " L " + pts[pts.length - 1][0] + " " + y1 +
        " L " + pts[0][0] + " " + y1 + " Z";
      svg.appendChild(el("path", { d: area, fill: "url(#" + uid + ")", stroke: "none" }));

      // courbe
      svg.appendChild(
        el("path", {
          d: path,
          fill: "none",
          stroke: opts.color || c.brand,
          "stroke-width": 2.6,
          "stroke-linecap": "round",
          "stroke-linejoin": "round"
        })
      );

      // points + étiquettes X
      var step = Math.ceil(points.length / (W < 480 ? 4 : 7));
      var dernier = points.length - 1;
      points.forEach(function (p, i) {
        svg.appendChild(
          el("circle", {
            cx: pts[i][0], cy: pts[i][1], r: 3.6,
            fill: c.surface, stroke: opts.color || c.brand, "stroke-width": 2.2
          })
        );
        if (i === dernier || (i % step === 0 && dernier - i > Math.max(1, step * 0.6))) {
          var lab = el("text", {
            x: pts[i][0], y: y1 + 19,
            "text-anchor": i === 0 ? "start" : i === dernier ? "end" : "middle",
            fill: c.ink3, "font-size": "10.5",
            "font-family": "Inter, system-ui, sans-serif"
          });
          lab.textContent = p.label;
          svg.appendChild(lab);
        }
      });

      // étiquette de la ligne de référence (au-dessus de la courbe)
      if (yb != null && opts.baselineLabel) {
        var tw = opts.baselineLabel.length * 5.4;
        svg.appendChild(
          el("rect", {
            x: x0 + 1, y: yb - 14, width: tw + 7, height: 13, rx: 3,
            fill: c.surface, opacity: "0.9"
          })
        );
        var bl = el("text", {
          x: x0 + 4, y: yb - 4.5, "text-anchor": "start",
          fill: c.ink3, "font-size": "10.5",
          "font-family": "Inter, system-ui, sans-serif"
        });
        bl.textContent = opts.baselineLabel;
        svg.appendChild(bl);
      }

      // curseur
      var hover = el("g", { opacity: "0" });
      var vline = el("line", {
        x1: 0, y1: y0, x2: 0, y2: y1,
        stroke: c.ink3, "stroke-width": 1, "stroke-dasharray": "3 3", opacity: "0.7"
      });
      var hdot = el("circle", { cx: 0, cy: 0, r: 6.5, fill: opts.color || c.brand, opacity: "0.16" });
      var hdot2 = el("circle", { cx: 0, cy: 0, r: 4, fill: c.surface, stroke: opts.color || c.brand, "stroke-width": 2.4 });
      hover.appendChild(vline);
      hover.appendChild(hdot);
      hover.appendChild(hdot2);
      svg.appendChild(hover);

      container.appendChild(svg);

      // infobulle HTML
      var tip = document.createElement("div");
      tip.className = "chart-tip";
      container.appendChild(tip);

      function show(i) {
        var x = pts[i][0];
        var y = pts[i][1];
        hover.setAttribute("opacity", "1");
        vline.setAttribute("x1", x);
        vline.setAttribute("x2", x);
        [hdot, hdot2].forEach(function (n) {
          n.setAttribute("cx", x);
          n.setAttribute("cy", y);
        });
        var p = points[i];
        tip.innerHTML =
          "<strong>" + (opts.formatValue ? opts.formatValue(p.value) : fmtInt(p.value)) + "</strong>" +
          (p.unit ? " " + p.unit : "") +
          "<br>" + (p.full || p.label);
        var rect = svg.getBoundingClientRect();
        var sx = rect.width / W;
        tip.style.left = Math.min(Math.max(x * sx, 46), rect.width - 46) + "px";
        tip.style.top = y * sx + "px";
        tip.classList.add("on");
      }
      function hide() {
        hover.setAttribute("opacity", "0");
        tip.classList.remove("on");
      }

      svg.addEventListener("pointermove", function (ev) {
        var rect = svg.getBoundingClientRect();
        var px = ((ev.clientX - rect.left) / rect.width) * W;
        var best = 0;
        var bd = Infinity;
        for (var i = 0; i < pts.length; i++) {
          var d = Math.abs(pts[i][0] - px);
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        show(best);
      });
      svg.addEventListener("pointerleave", hide);
      svg.addEventListener("pointerdown", function (ev) {
        var rect = svg.getBoundingClientRect();
        var px = ((ev.clientX - rect.left) / rect.width) * W;
        var best = 0;
        var bd = Infinity;
        for (var i = 0; i < pts.length; i++) {
          var d = Math.abs(pts[i][0] - px);
          if (d < bd) { bd = d; best = i; }
        }
        show(best);
      });
    }

    autosize(container, draw);
  };

  /* ====================================================================== */
  /*  Barres (valeurs positives / négatives autour de zéro)                */
  /* ====================================================================== */
  charts.bars = function (container, opts) {
    opts = opts || {};
    var items = opts.items || [];
    var H = opts.height || 190;

    function draw(W) {
      container.innerHTML = "";
      if (!items.length) return;

      var c = palette();
      var pad = { l: 40, r: 14, t: 22, b: 34 };
      var values = items.map(function (d) { return d.value; });
      var lo = Math.min.apply(null, values.concat([0]));
      var hi = Math.max.apply(null, values.concat([0]));
      var scale = niceScale(lo, hi, 3);
      var y0 = pad.t;
      var y1 = H - pad.b;
      var x0 = pad.l;
      var x1 = W - pad.r;

      function Y(v) {
        return y1 - ((v - scale.lo) / (scale.hi - scale.lo)) * (y1 - y0);
      }

      var svg = el("svg", {
        viewBox: "0 0 " + W + " " + H,
        width: W, height: H,
        role: "img",
        "aria-label": opts.ariaLabel || "Graphique en barres"
      });
      svg.style.width = "100%";
      svg.style.height = "auto";

      scale.ticks.forEach(function (tv) {
        if (tv === 0) return;
        svg.appendChild(
          el("line", {
            x1: x0, y1: Y(tv), x2: x1, y2: Y(tv),
            stroke: c.line, "stroke-width": 1, "stroke-dasharray": "2 4"
          })
        );
        var t = el("text", {
          x: x0 - 8, y: Y(tv) + 4, "text-anchor": "end",
          fill: c.ink3, "font-size": "10.5",
          "font-family": "Inter, system-ui, sans-serif",
          "font-variant-numeric": "tabular-nums"
        });
        t.textContent = (tv > 0 ? "+" : "") + fmtInt(tv);
        svg.appendChild(t);
      });

      var zero = Y(0);
      svg.appendChild(el("line", { x1: x0, y1: zero, x2: x1, y2: zero, stroke: c.lineStrong, "stroke-width": 1.2 }));

      var slot = (x1 - x0) / items.length;
      var bw = Math.min(opts.maxBar || 46, slot * 0.54);

      items.forEach(function (d, i) {
        var cx = x0 + slot * (i + 0.5);
        var yv = Y(d.value);
        var top = Math.min(yv, zero);
        var hgt = Math.abs(yv - zero);
        var pos = d.value >= 0;
        var g = el("g", { class: "bar" });
        g.appendChild(
          el("rect", {
            x: cx - bw / 2,
            y: top,
            width: bw,
            height: Math.max(hgt, 1.5),
            rx: Math.min(6, bw / 3),
            fill: pos ? (opts.posColor || c.ok) : (opts.negColor || c.bad),
            opacity: "0.92"
          })
        );
        var vt = el("text", {
          x: cx,
          y: pos ? top - 7 : Math.min(zero + 13, top + hgt - 4),
          "text-anchor": "middle",
          fill: pos ? c.ok : "#ffffff",
          "font-size": "10.5",
          "font-weight": "700",
          "font-family": "Inter, system-ui, sans-serif",
          "font-variant-numeric": "tabular-nums"
        });
        vt.textContent = (pos ? "+" : "") + fmtInt(d.value);
        g.appendChild(vt);

        var lab = el("text", {
          x: cx, y: y1 + 18, "text-anchor": "middle",
          fill: c.ink3, "font-size": "10",
          "font-family": "Inter, system-ui, sans-serif"
        });
        lab.textContent = d.label;
        g.appendChild(lab);

        var title = el("title");
        title.textContent = (d.full || d.label) + " : " + (pos ? "+" : "") + fmtInt(d.value) + " pts";
        g.appendChild(title);
        svg.appendChild(g);
      });

      container.appendChild(svg);
    }

    autosize(container, draw);
  };

  /* ====================================================================== */
  /*  Sparkline (chaîne SVG)                                               */
  /* ====================================================================== */
  charts.sparkline = function (values, opts) {
    opts = opts || {};
    var w = opts.w || 96;
    var h = opts.h || 30;
    var cls = opts.cls || "spark";
    var color = opts.color || css("--brand-2");
    if (!values || values.length < 2) {
      return '<svg class="' + cls + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true"></svg>';
    }
    var min = Math.min.apply(null, values);
    var max = Math.max.apply(null, values);
    var span = max - min || 1;
    var pad = 3;
    var pts = values.map(function (v, i) {
      return [
        (i / (values.length - 1)) * (w - pad * 2) + pad,
        h - pad - ((v - min) / span) * (h - pad * 2)
      ];
    });
    var d = smoothPath(pts);
    var area = d + " L " + pts[pts.length - 1][0] + " " + h + " L " + pts[0][0] + " " + h + " Z";
    var gid = "sp" + Math.random().toString(36).slice(2, 8);
    var last = pts[pts.length - 1];
    return (
      '<svg class="' + cls + '" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      "<defs><linearGradient id=\"" + gid + "\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\">" +
      '<stop offset="0%" stop-color="' + color + '" stop-opacity="0.28"/>' +
      '<stop offset="100%" stop-color="' + color + '" stop-opacity="0"/>' +
      "</linearGradient></defs>" +
      '<path d="' + area + '" fill="url(#' + gid + ')" stroke="none"/>' +
      '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="2.4" fill="' + color + '"/>' +
      "</svg>"
    );
  };

  /* --- mini barres horizontales (répartition) --------------------------- */
  charts.hbars = function (container, opts) {
    opts = opts || {};
    var items = opts.items || [];
    var max = Math.max.apply(null, items.map(function (d) { return d.value; }).concat([1]));
    var html = items
      .map(function (d) {
        var pct = Math.round((d.value / max) * 100);
        return (
          '<div class="progress-row">' +
          '<span class="pr-rank">' + d.label + "</span>" +
          '<span class="pr-body"><span class="pr-bar" style="width:100%;display:block"><span style="width:' + pct + '%"></span></span></span>' +
          '<strong class="num" style="font-size:13px">' + d.value + "</strong>" +
          "</div>"
        );
      })
      .join("");
    container.innerHTML = html;
  };

  PP.palette = palette;
})();
