/* Interactive widgets. Each registers window.Widgets[name] = node => {…}; course.js mounts every [data-widget]. */

window.Widgets = window.Widgets || {};

(() => {
  const W = window.Widgets;
  const NS = "http://www.w3.org/2000/svg";

  /* ---------- helpers ---------- */

  function frame(node, tag, title) {
    node.classList.add("widget");
    node.innerHTML = `<div class="widget-head"><span class="w-tag">${tag}</span><h4>${title}</h4></div><div class="widget-body"></div>`;
    return node.querySelector(".widget-body");
  }

  function svg(tag, attrs = {}, parent) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  }

  function slider(label, { min, max, step = 1, value, fmt = v => v }) {
    const wrap = document.createElement("label");
    wrap.innerHTML = `<span class="w-row"><span>${label}</span><output></output></span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}">`;
    const input = wrap.querySelector("input");
    const out = wrap.querySelector("output");
    const paint = () => (out.textContent = fmt(Number(input.value)));
    input.addEventListener("input", paint);
    paint();
    return { wrap, input, get value() { return Number(input.value); } };
  }

  function seg(options, value, onChange) {
    const box = document.createElement("div");
    box.className = "seg";
    box.setAttribute("role", "group");
    for (const [key, text] of options) {
      const b = document.createElement("button");
      b.textContent = text;
      b.dataset.key = key;
      b.setAttribute("aria-pressed", String(key === value));
      b.addEventListener("click", () => {
        for (const x of box.children) x.setAttribute("aria-pressed", String(x === b));
        onChange(key);
      });
      box.appendChild(b);
    }
    return box;
  }

  function readout(items) {
    const box = document.createElement("div");
    box.className = "w-readout";
    box.innerHTML = items.map(([id, label]) => `<div><b data-r="${id}">–</b><span>${label}</span></div>`).join("");
    return { box, set: (id, text) => (box.querySelector(`[data-r="${id}"]`).textContent = text) };
  }

  // Tooltip shared by all widgets on the page.
  let tip;
  function showTip(evt, html) {
    if (!tip) {
      tip = document.createElement("div");
      Object.assign(tip.style, {
        position: "fixed", zIndex: 50, pointerEvents: "none", padding: "7px 10px", borderRadius: "8px",
        background: "var(--ink)", color: "var(--bg)", font: "12.5px/1.45 var(--sans)", maxWidth: "260px",
        boxShadow: "var(--shadow)",
      });
      document.body.appendChild(tip);
    }
    tip.innerHTML = html;
    tip.style.display = "block";
    const x = Math.min(evt.clientX + 14, innerWidth - tip.offsetWidth - 8);
    tip.style.left = `${x}px`;
    tip.style.top = `${evt.clientY + 14}px`;
  }
  const hideTip = () => tip && (tip.style.display = "none");

  function mulberry32(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const fmtInt = n => {
    if (n >= 1e9) return `${+(n / 1e9).toPrecision(3)}B`;
    if (n >= 1e6) return `${+(n / 1e6).toPrecision(3)}M`;
    if (n >= 1e3) return `${+(n / 1e3).toPrecision(3)}K`;
    return `${Math.round(n)}`;
  };
  const fmtTime = us => (us >= 1e6 ? `${+(us / 1e6).toPrecision(3)} s` : us >= 1e3 ? `${+(us / 1e3).toPrecision(3)} ms` : `${+us.toPrecision(3)} µs`);
  const fmtBytes = b => (b >= 1e12 ? `${+(b / 1e12).toPrecision(3)} TB` : b >= 1e9 ? `${+(b / 1e9).toPrecision(3)} GB` : b >= 1e6 ? `${+(b / 1e6).toPrecision(3)} MB` : `${+(b / 1e3).toPrecision(3)} KB`);
  const fmtFlops = f => (f >= 1e15 ? `${+(f / 1e15).toPrecision(3)} PFLOP` : f >= 1e12 ? `${+(f / 1e12).toPrecision(3)} TFLOP` : f >= 1e9 ? `${+(f / 1e9).toPrecision(3)} GFLOP` : `${+(f / 1e6).toPrecision(3)} MFLOP`);

  function zipf(n, alpha) {
    const w = Array.from({ length: n }, (_, i) => 1 / Math.pow(i + 1, alpha));
    const z = w.reduce((a, b) => a + b, 0);
    return w.map(x => x / z);
  }

  /* ======================================================================
   * M0.1 Funnel: why you cannot rank the whole catalog
   * ==================================================================== */
  W.funnel = node => {
    const body = frame(node, "Explore", "The funnel under a latency budget");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const logN = slider("Catalog size", { min: 4, max: 9, step: 0.1, value: 7, fmt: v => fmtInt(10 ** v) });
    const cost = slider("Heavy ranker cost per item", { min: 5, max: 500, step: 5, value: 50, fmt: v => `${v} µs` });
    const budget = slider("Ranking budget per request", { min: 20, max: 300, step: 10, value: 80, fmt: v => `${v} ms` });
    controls.append(logN.wrap, cost.wrap, budget.wrap);

    const W_ = 640, H = 230;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Funnel of candidate counts per stage" });
    const detail = document.createElement("p");
    detail.className = "widget-note";
    const r = readout([["full", "rank the whole catalog"], ["fits", "items the ranker can afford"], ["ratio", "over budget by"]]);
    body.append(controls, chart, r.box, detail);

    const STAGES = [
      { name: "Catalog", color: "var(--line-strong)", desc: "Everything that could be recommended. Nothing is scored here. It is just the index." },
      { name: "Candidate generation", color: "var(--s1)", desc: "Several cheap retrievers (two-tower ANN, item-to-item, popular-in-region, followed artists) each return a few hundred items. Cost: an index lookup, almost independent of catalog size." },
      { name: "Ranking", color: "var(--s3)", desc: "A heavy model with hundreds of features scores each candidate individually. This is where the latency budget is spent." },
      { name: "Reranking", color: "var(--s2)", desc: "Business rules and slate-level logic: diversity, freshness, de-duplication, ads slots. Operates on the whole list, not on single items." },
      { name: "Shown", color: "var(--s4)", desc: "What the user actually sees above the fold." },
    ];
    let active = 2;

    function render() {
      const N = 10 ** logN.value;
      const counts = [N, Math.min(N, 2000), Math.min(N, 500), Math.min(N, 50), Math.min(N, 10)];
      const fullUs = N * cost.value / 32; // a ranking server with 32 cores working in parallel
      const affordable = budget.value * 1000 * 32 / cost.value;
      r.set("full", fmtTime(fullUs));
      r.set("fits", fmtInt(affordable));
      r.set("ratio", fullUs > budget.value * 1000 ? `${fmtInt(fullUs / (budget.value * 1000))}×` : "fits ✓");

      chart.innerHTML = "";
      const maxLog = Math.log10(1e9);
      const rowH = 40, top = 12, labelW = 170;
      counts.forEach((c, i) => {
        const y = top + i * (rowH + 4);
        const width = Math.max(6, ((W_ - labelW - 20) * Math.log10(c + 1)) / maxLog);
        const g = svg("g", { style: "cursor:pointer", tabindex: 0, role: "button", "aria-label": `${STAGES[i].name}: ${fmtInt(c)} items` }, chart);
        svg("rect", { x: 0, y, width: W_, height: rowH, fill: i === active ? "var(--accent-soft)" : "transparent", rx: 6 }, g);
        const label = svg("text", { x: 10, y: y + rowH / 2 + 5, "font-size": 14, "font-weight": i === active ? 650 : 450 }, g);
        label.textContent = STAGES[i].name;
        svg("rect", { x: labelW, y: y + 9, width, height: rowH - 18, rx: 4, fill: STAGES[i].color }, g);
        const t = svg("text", { x: labelW + width + 8, y: y + rowH / 2 + 5, "font-size": 13, "font-family": "var(--mono)" }, g);
        t.textContent = fmtInt(c);
        const pick = () => { active = i; render(); };
        g.addEventListener("click", pick);
        g.addEventListener("keydown", e => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pick()));
      });
      const affordableX = labelW + ((W_ - labelW - 20) * Math.log10(Math.max(affordable, 1) + 1)) / maxLog;
      svg("line", { x1: affordableX, x2: affordableX, y1: 4, y2: H - 4, stroke: "var(--bad)", "stroke-width": 1.5, "stroke-dasharray": "4 4" }, chart);
      const lt = svg("text", { x: Math.min(affordableX + 6, W_ - 140), y: H - 6, "font-size": 12, fill: "var(--bad)" }, chart);
      lt.textContent = "ranker budget limit";
      detail.innerHTML = `<b>${STAGES[active].name}.</b> ${STAGES[active].desc} Bar lengths use a log scale.`;
    }
    for (const s of [logN, cost, budget]) s.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M0.2 Splits: random vs leave-last-out vs global temporal
   * ==================================================================== */
  W.splits = node => {
    const body = frame(node, "Compare", "Three ways to split interactions");
    let mode = "random";
    let seed = 7;
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const modes = seg([["random", "Random"], ["loo", "Leave-last-out"], ["temporal", "Global temporal"]], mode, k => { mode = k; render(); });
    const reshuffle = document.createElement("button");
    reshuffle.className = "btn";
    reshuffle.textContent = "New users";
    reshuffle.addEventListener("click", () => { seed += 1; render(); });
    controls.append(modes, reshuffle);

    const W_ = 640, rows = 7, rowH = 30, left = 64, right = 16, top = 22;
    const H = top + rows * rowH + 30;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Timeline of user events coloured by split" });
    const legend = document.createElement("div");
    legend.className = "widget-note";
    legend.innerHTML = `<span style="color:var(--s1)">●</span> train &nbsp; <span style="color:var(--s2)">◆</span> test`;
    const r = readout([["leak", "train events newer than a test event"], ["users", "users with test events"], ["share", "share of events in test"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    body.append(controls, chart, legend, r.box, note);

    function render() {
      const rnd = mulberry32(seed);
      const days = 30, cutoff = 24;
      const users = Array.from({ length: rows }, (_, u) => {
        const start = rnd() * 18;
        const n = 3 + Math.floor(rnd() * 6);
        const span = Math.min(days - start, 4 + rnd() * 26);
        return Array.from({ length: n }, () => start + rnd() * span).sort((a, b) => a - b);
      });
      const events = users.flatMap((ts, u) => ts.map((t, k) => {
        let test;
        if (mode === "random") test = rnd() < 0.25;
        else if (mode === "loo") test = k === ts.length - 1;
        else test = t >= cutoff;
        return { u, t, test };
      }));

      const x = t => left + (t / days) * (W_ - left - right);
      chart.innerHTML = "";
      for (let d = 0; d <= days; d += 5) {
        svg("line", { x1: x(d), x2: x(d), y1: top - 6, y2: top + rows * rowH, class: "grid" }, chart);
        const tt = svg("text", { x: x(d), y: H - 8, "font-size": 11, "text-anchor": "middle" }, chart);
        tt.textContent = `day ${d}`;
      }
      if (mode === "temporal") {
        svg("rect", { x: x(cutoff), y: top - 6, width: x(days) - x(cutoff), height: rows * rowH + 6, fill: "var(--s2)", opacity: 0.08 }, chart);
        const ct = svg("text", { x: x(cutoff) + 4, y: top - 9, "font-size": 11 }, chart);
        ct.textContent = "test window";
      }
      users.forEach((_, u) => {
        const y = top + u * rowH + rowH / 2;
        svg("line", { x1: left, x2: W_ - right, y1: y, y2: y, stroke: "var(--line)" }, chart);
        const ut = svg("text", { x: 8, y: y + 4, "font-size": 12 }, chart);
        ut.textContent = `user ${u + 1}`;
      });
      const firstTest = Math.min(...events.filter(e => e.test).map(e => e.t));
      for (const e of events) {
        const y = top + e.u * rowH + rowH / 2;
        const leak = !e.test && e.t > firstTest;
        if (e.test) {
          svg("rect", { x: x(e.t) - 6, y: y - 6, width: 12, height: 12, transform: `rotate(45 ${x(e.t)} ${y})`, fill: "var(--s2)", stroke: "var(--bg-raised)", "stroke-width": 2 }, chart);
        } else {
          svg("circle", { cx: x(e.t), cy: y, r: 6, fill: "var(--s1)", stroke: leak ? "var(--bad)" : "var(--bg-raised)", "stroke-width": leak ? 2.5 : 2 }, chart);
        }
      }
      const leaks = events.filter(e => !e.test && e.t > firstTest).length;
      const train = events.filter(e => !e.test).length;
      r.set("leak", `${leaks} / ${train}`);
      r.set("users", `${new Set(events.filter(e => e.test).map(e => e.u)).size} / ${rows}`);
      r.set("share", `${Math.round((100 * events.filter(e => e.test).length) / events.length)}%`);
      note.innerHTML = {
        random: "Random: the model trains on events from <b>after</b> the ones it is tested on (red rings). It learns tomorrow's hits and is tested on whether it predicted yesterday. Offline numbers come out optimistic.",
        loo: "Leave-last-out: each user's own future is hidden, but other users' later events still leak global trends into train (red rings). Common in papers, risky for comparing models.",
        temporal: "Global temporal: one cutoff for everyone. Train is strictly the past, test is strictly the future, exactly as in production. Users who were inactive in the test window simply have no targets.",
      }[mode];
    }
    render();
  };

  /* ======================================================================
   * M0.3 Metrics lab: click positions to mark hits
   * ==================================================================== */
  W.metrics = node => {
    const body = frame(node, "Try it", "Top-K metrics, one user at a time");
    const L = 20;
    const hits = new Set([1, 6, 13]);
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const K = slider("K (cutoff)", { min: 1, max: L, value: 10 });
    const T = slider("Relevant items for this user", { min: 1, max: 15, value: 4 });
    controls.append(K.wrap, T.wrap);
    const list = document.createElement("div");
    Object.assign(list.style, { display: "grid", gridTemplateColumns: `repeat(${L / 2}, 1fr)`, gap: "6px", margin: "4px 0 6px" });
    const hint = document.createElement("p");
    hint.className = "widget-note";
    hint.textContent = "Click a slot to mark the recommended item as one the user actually engaged with. Slots beyond K are greyed out.";
    const r = readout([["hr", "HitRate@K"], ["prec", "Precision@K"], ["rec", "Recall@K"], ["ndcg", "nDCG@K"], ["mrr", "MRR@K"]]);
    body.append(controls, list, hint, r.box);

    function render() {
      const k = K.value;
      if (hits.size > T.value) { T.input.value = hits.size; T.input.dispatchEvent(new Event("input")); }
      const t = T.value;
      list.innerHTML = "";
      for (let i = 1; i <= L; i++) {
        const b = document.createElement("button");
        const isHit = hits.has(i);
        b.textContent = i;
        b.setAttribute("aria-pressed", String(isHit));
        b.setAttribute("aria-label", `Position ${i}${isHit ? ", relevant" : ""}`);
        Object.assign(b.style, {
          height: "38px", borderRadius: "8px", cursor: "pointer", fontFamily: "var(--mono)", fontSize: "13px",
          border: `1.5px solid ${isHit ? "var(--s1)" : "var(--line)"}`,
          background: isHit ? "var(--s1)" : "var(--bg)", color: isHit ? "var(--bg)" : "var(--ink-2)",
          opacity: i > k ? 0.35 : 1,
        });
        b.addEventListener("click", () => { hits.has(i) ? hits.delete(i) : hits.add(i); render(); });
        list.appendChild(b);
      }
      const inK = [...hits].filter(p => p <= k).sort((a, b) => a - b);
      const dcg = inK.reduce((s, p) => s + 1 / Math.log2(p + 1), 0);
      const nIdeal = Math.min(t, k);
      let idcg = 0;
      for (let p = 1; p <= nIdeal; p++) idcg += 1 / Math.log2(p + 1);
      r.set("hr", inK.length ? "1" : "0");
      r.set("prec", (inK.length / k).toFixed(3));
      r.set("rec", (inK.length / nIdeal).toFixed(3));
      r.set("ndcg", (dcg / idcg).toFixed(3));
      r.set("mrr", inK.length ? (1 / inK[0]).toFixed(3) : "0");
    }
    K.input.addEventListener("input", render);
    T.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M2.1 Softmax cost calculator
   * ==================================================================== */
  W.softmaxCost = node => {
    const body = frame(node, "Calculate", "What one training step costs");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const N = slider("Catalog size |I|", { min: 3, max: 9, step: 0.1, value: 6, fmt: v => fmtInt(10 ** v) });
    const d = slider("Embedding dim d", { min: 4, max: 9, step: 1, value: 6, fmt: v => 2 ** v });
    const B = slider("Batch size B", { min: 6, max: 16, step: 1, value: 12, fmt: v => fmtInt(2 ** v) });
    const n = slider("Sampled negatives per user", { min: 4, max: 14, step: 1, value: 11, fmt: v => fmtInt(2 ** v) });
    controls.append(N.wrap, d.wrap, B.wrap, n.wrap);
    const W_ = 640, H = 150;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Compute per training step, log scale" });
    const r = readout([["full", "full softmax logits memory"], ["speed", "full / in-batch compute"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.textContent = "Compute counts only the score matrix (2 FLOPs per multiply-add) and ignores the towers. Bars use a log scale. Hover a bar for details.";
    body.append(controls, chart, r.box, note);

    function render() {
      const nI = 10 ** N.value, dim = 2 ** d.value, b = 2 ** B.value, neg = 2 ** n.value;
      const rows = [
        { name: "Full softmax", flops: 2 * b * nI * dim, mem: 4 * b * nI, color: "var(--s2)", how: `B × |I| logits = ${fmtInt(b * nI)}` },
        { name: "Sampled, per-user negatives", flops: 2 * b * (neg + 1) * dim, mem: 4 * b * (neg + 1), color: "var(--s3)", how: `B × (n+1) logits, but B × n distinct item rows gathered` },
        { name: "In-batch negatives", flops: 2 * b * b * dim, mem: 4 * b * b, color: "var(--s1)", how: `B × B logits, item rows already in the batch` },
      ];
      chart.innerHTML = "";
      const lo = 6, hi = 19, labelW = 200;
      const x = f => labelW + ((W_ - labelW - 110) * (Math.log10(Math.max(f, 10 ** lo)) - lo)) / (hi - lo);
      rows.forEach((row, i) => {
        const y = 14 + i * 44;
        const t = svg("text", { x: 0, y: y + 19, "font-size": 13.5 }, chart);
        t.textContent = row.name;
        const rect = svg("rect", { x: labelW, y: y + 4, width: Math.max(4, x(row.flops) - labelW), height: 22, rx: 4, fill: row.color }, chart);
        const v = svg("text", { x: x(row.flops) + 8, y: y + 20, "font-size": 12.5, "font-family": "var(--mono)" }, chart);
        v.textContent = fmtFlops(row.flops);
        rect.addEventListener("mousemove", e => showTip(e, `<b>${row.name}</b><br>${fmtFlops(row.flops)} per step<br>logits: ${fmtBytes(row.mem)}<br>${row.how}`));
        rect.addEventListener("mouseleave", hideTip);
      });
      r.set("full", fmtBytes(rows[0].mem));
      r.set("speed", `${fmtInt(rows[0].flops / rows[2].flops)}×`);
    }
    for (const s of [N, d, B, n]) s.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M2.2 Embedding space: drag the user, compare dot product vs cosine
   * ==================================================================== */
  W.embeddingSpace = node => {
    const body = frame(node, "Drag", "Top-5 retrieval in a 2-D embedding space");
    let metric = "dot";
    const controls = document.createElement("div");
    controls.className = "w-controls";
    controls.append(seg([["dot", "Dot product"], ["cos", "Cosine"]], metric, k => { metric = k; render(); }));
    const S = 300;
    const chart = svg("svg", { viewBox: `${-S} ${-S} ${2 * S} ${2 * S}`, class: "w-svg", role: "img", "aria-label": "Items as points, user as a draggable arrow", style: "max-width:460px;margin:0 auto;touch-action:none" });
    const note = document.createElement("p");
    note.className = "widget-note";
    note.innerHTML = "Each dot is an item; bigger dots are more popular items, whose embeddings tend to have larger norms after training. Drag the arrow (the user embedding). The 5 highest-scoring items are highlighted.";
    body.append(controls, chart, note);

    const rnd = mulberry32(3);
    const clusters = [0.3, 2.1, 3.9, 5.2];
    const items = Array.from({ length: 46 }, (_, i) => {
      const c = clusters[i % clusters.length];
      const angle = c + (rnd() - 0.5) * 0.9;
      const pop = rnd() ** 3;
      const norm = 90 + 170 * pop;
      return { x: Math.cos(angle) * norm, y: -Math.sin(angle) * norm, pop };
    });
    let user = { x: 150, y: -60 };

    function render() {
      chart.innerHTML = "";
      svg("circle", { cx: 0, cy: 0, r: 2, fill: "var(--ink-3)" }, chart);
      for (const rr of [100, 200]) svg("circle", { cx: 0, cy: 0, r: rr, fill: "none", class: "grid" }, chart);
      const un = Math.hypot(user.x, user.y) || 1;
      const scored = items.map((it, i) => {
        const dot = it.x * user.x + it.y * user.y;
        return { i, score: metric === "dot" ? dot : dot / (Math.hypot(it.x, it.y) * un) };
      }).sort((a, b) => b.score - a.score);
      const top = new Map(scored.slice(0, 5).map((s, k) => [s.i, k + 1]));
      items.forEach((it, i) => {
        const rank = top.get(i);
        const c = svg("circle", {
          cx: it.x, cy: it.y, r: 6 + 10 * it.pop,
          fill: rank ? "var(--s2)" : "var(--s1)", "fill-opacity": rank ? 1 : 0.35,
          stroke: "var(--bg-raised)", "stroke-width": 2,
        }, chart);
        c.addEventListener("mousemove", e => showTip(e, `item ${i}<br>norm ${Math.hypot(it.x, it.y).toFixed(0)}${rank ? `<br>rank ${rank}` : ""}`));
        c.addEventListener("mouseleave", hideTip);
        if (rank) {
          const t = svg("text", { x: it.x, y: it.y + 4, "font-size": 12, "text-anchor": "middle", "font-weight": 700, style: "fill:var(--bg-raised);pointer-events:none" }, chart);
          t.textContent = rank;
        }
      });
      svg("line", { x1: 0, y1: 0, x2: user.x, y2: user.y, stroke: "var(--ink)", "stroke-width": 2.5 }, chart);
      const handle = svg("circle", { cx: user.x, cy: user.y, r: 13, fill: "var(--ink)", stroke: "var(--bg-raised)", "stroke-width": 3, style: "cursor:grab" }, chart);
      handle.addEventListener("pointerdown", start);
      const ut = svg("text", { x: user.x + 16, y: user.y - 14, "font-size": 14, "font-weight": 600 }, chart);
      ut.textContent = "user";
    }

    function toLocal(e) {
      const pt = chart.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      return pt.matrixTransform(chart.getScreenCTM().inverse());
    }
    function start(e) {
      e.preventDefault();
      const move = ev => {
        const p = toLocal(ev);
        const len = Math.hypot(p.x, p.y);
        const k = len > S - 20 ? (S - 20) / len : 1;
        user = { x: p.x * k, y: p.y * k };
        render();
      };
      const stop = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", stop); };
      addEventListener("pointermove", move);
      addEventListener("pointerup", stop);
    }
    render();
  };

  /* ======================================================================
   * M2.3 Loss explorer: loss value and gradient per score
   * ==================================================================== */
  W.losses = node => {
    const body = frame(node, "Explore", "Where each loss pushes the scores");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const pos = slider("Positive score s⁺", { min: -4, max: 6, step: 0.1, value: 2, fmt: v => v.toFixed(1) });
    const negs = [3, 1.5, 0, -2].map((v, j) => slider(`Negative ${j + 1}`, { min: -4, max: 6, step: 0.1, value: v, fmt: x => x.toFixed(1) }));
    controls.append(pos.wrap, ...negs.map(s => s.wrap));
    const W_ = 640, H = 230;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Gradient of each loss with respect to each score" });
    const r = readout([["bce", "BCE loss"], ["bpr", "BPR loss"], ["sm", "softmax loss"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.innerHTML = "Bars show the force each loss applies to each score (the negative gradient): up means 'raise this score', down means 'lower it'. Try making one negative score higher than the positive.";
    body.append(controls, chart, r.box, note);

    const sig = z => 1 / (1 + Math.exp(-z));

    function render() {
      const sp = pos.value, sn = negs.map(s => s.value), m = sn.length;
      // BCE: -log σ(s+) - mean_j log σ(-s_j)
      const bceL = -Math.log(sig(sp)) - sn.reduce((a, s) => a + Math.log(sig(-s)), 0) / m;
      const bceG = [1 - sig(sp), ...sn.map(s => -sig(s) / m)];
      // BPR, averaged over the pairs: mean_j -log σ(s+ - s_j)
      const bprL = sn.reduce((a, s) => a - Math.log(sig(sp - s)), 0) / m;
      const bprPair = sn.map(s => 1 - sig(sp - s));
      const bprG = [bprPair.reduce((a, b) => a + b, 0) / m, ...bprPair.map(g => -g / m)];
      // softmax: -log softmax(s+)
      const all = [sp, ...sn];
      const mx = Math.max(...all);
      const ex = all.map(s => Math.exp(s - mx));
      const Z = ex.reduce((a, b) => a + b, 0);
      const p = ex.map(e => e / Z);
      const smL = -Math.log(p[0]);
      const smG = [1 - p[0], ...p.slice(1).map(q => -q)];

      r.set("bce", bceL.toFixed(3));
      r.set("bpr", bprL.toFixed(3));
      r.set("sm", smL.toFixed(3));

      chart.innerHTML = "";
      const groups = [["BCE", bceG, "var(--s4)"], ["BPR", bprG, "var(--s3)"], ["Softmax", smG, "var(--s1)"]];
      const mid = H / 2 + 6, scale = 80;
      const gw = (W_ - 20) / 3;
      svg("line", { x1: 0, x2: W_, y1: mid, y2: mid, class: "axis" }, chart);
      groups.forEach(([name, grads, color], gi) => {
        const gx = 10 + gi * gw;
        const t = svg("text", { x: gx + gw / 2, y: 16, "font-size": 13.5, "text-anchor": "middle", "font-weight": 600 }, chart);
        t.textContent = name;
        grads.forEach((g, j) => {
          const bw = (gw - 40) / 5;
          const x = gx + 15 + j * (bw + 2.5);
          const h = Math.min(Math.abs(g) * scale, H / 2 - 30);
          const rect = svg("rect", { x, y: g >= 0 ? mid - h : mid, width: bw, height: Math.max(h, 1), rx: 3, fill: color, "fill-opacity": j === 0 ? 1 : 0.6 }, chart);
          rect.addEventListener("mousemove", e => showTip(e, `${name}: ${j === 0 ? "positive" : `negative ${j}`}<br>push ${g >= 0 ? "up" : "down"} by ${Math.abs(g).toFixed(3)}`));
          rect.addEventListener("mouseleave", hideTip);
          const lt = svg("text", { x: x + bw / 2, y: H - 6, "font-size": 11, "text-anchor": "middle" }, chart);
          lt.textContent = j === 0 ? "+" : `n${j}`;
        });
      });
    }
    for (const s of [pos, ...negs]) s.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M2.4 In-batch sampling: how often each item becomes a negative
   * ==================================================================== */
  W.inbatch = node => {
    const body = frame(node, "Simulate", "Who gets sampled as a negative?");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const alpha = slider("Popularity skew (Zipf α)", { min: 0, max: 1.5, step: 0.05, value: 1, fmt: v => v.toFixed(2) });
    const B = slider("Batch size B", { min: 5, max: 13, step: 1, value: 10, fmt: v => fmtInt(2 ** v) });
    controls.append(alpha.wrap, B.wrap);
    const W_ = 640, H = 260, L = 56, R = 16, T = 14, Bm = 40;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Rate of being sampled as a negative vs popularity rank, log-log" });
    const legend = document.createElement("div");
    legend.className = "widget-note";
    legend.innerHTML = `<span style="color:var(--s2)">━</span> in-batch negatives &nbsp; <span style="color:var(--s1)">━</span> uniform negatives`;
    const r = readout([["top", "top item vs uniform"], ["tail", "item #5,000 vs uniform"], ["fn", "rows with a duplicate positive"]]);
    body.append(controls, chart, legend, r.box);

    const N = 10000;
    function render() {
      const q = zipf(N, alpha.value);
      const b = 2 ** B.value;
      // Ratio of in-batch negative rate (∝ q_i) to the uniform rate (1/N).
      const ratio = q.map(x => x * N);
      const x = rank => L + ((W_ - L - R) * Math.log10(rank)) / Math.log10(N);
      const lo = -3, hi = 4;
      const y = v => T + ((H - T - Bm) * (hi - Math.log10(Math.max(v, 10 ** lo)))) / (hi - lo);
      chart.innerHTML = "";
      for (let e = lo; e <= hi; e++) {
        svg("line", { x1: L, x2: W_ - R, y1: y(10 ** e), y2: y(10 ** e), class: "grid" }, chart);
        const t = svg("text", { x: L - 8, y: y(10 ** e) + 4, "font-size": 11, "text-anchor": "end" }, chart);
        t.textContent = `${e < 0 ? 10 ** e : fmtInt(10 ** e)}×`;
      }
      for (const rank of [1, 10, 100, 1000, 10000]) {
        const t = svg("text", { x: x(rank), y: H - Bm + 18, "font-size": 11, "text-anchor": "middle" }, chart);
        t.textContent = fmtInt(rank);
      }
      const xl = svg("text", { x: (W_ + L) / 2, y: H - 6, "font-size": 12, "text-anchor": "middle" }, chart);
      xl.textContent = "item popularity rank (log scale)";
      const pts = [];
      for (let k = 0; k <= 200; k++) {
        const rank = Math.round(10 ** ((k / 200) * Math.log10(N)));
        pts.push(`${x(rank)},${y(ratio[rank - 1])}`);
      }
      svg("polyline", { points: `${x(1)},${y(1)} ${x(N)},${y(1)}`, fill: "none", stroke: "var(--s1)", "stroke-width": 2 }, chart);
      svg("polyline", { points: pts.join(" "), fill: "none", stroke: "var(--s2)", "stroke-width": 2 }, chart);
      const hit = svg("rect", { x: L, y: T, width: W_ - L - R, height: H - T - Bm, fill: "transparent" }, chart);
      const dot = svg("circle", { r: 5, fill: "var(--s2)", stroke: "var(--bg-raised)", "stroke-width": 2, style: "display:none" }, chart);
      hit.addEventListener("mousemove", e => {
        const p = chart.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
        const lp = p.matrixTransform(chart.getScreenCTM().inverse());
        const rank = Math.min(N, Math.max(1, Math.round(10 ** (((lp.x - L) / (W_ - L - R)) * Math.log10(N)))));
        dot.setAttribute("cx", x(rank)); dot.setAttribute("cy", y(ratio[rank - 1])); dot.style.display = "";
        showTip(e, `item #${rank}<br>share of positives q = ${(q[rank - 1] * 100).toPrecision(2)}%<br>sampled as negative ${ratio[rank - 1].toPrecision(2)}× the uniform rate`);
      });
      hit.addEventListener("mouseleave", () => { hideTip(); dot.style.display = "none"; });

      const dup = q.reduce((s, qi) => s + qi * (1 - Math.pow(1 - qi, b - 1)), 0);
      r.set("top", `${ratio[0] >= 1000 ? fmtInt(ratio[0]) : ratio[0].toPrecision(3)}×`);
      r.set("tail", `${ratio[4999].toPrecision(2)}×`);
      r.set("fn", `${(dup * 100).toPrecision(2)}%`);
    }
    alpha.input.addEventListener("input", render);
    B.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M2.5 logQ trainer: learn per-item scores with in-batch softmax
   * ==================================================================== */
  W.logq = node => {
    const body = frame(node, "Train", "Watch in-batch softmax learn, with and without logQ");
    let mode = "inbatch";
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const modes = seg([["inbatch", "In-batch"], ["logq", "In-batch + logQ"], ["full", "Full softmax"]], mode, k => { mode = k; reset(); });
    const run = document.createElement("button");
    run.className = "btn primary";
    run.textContent = "Train";
    const resetBtn = document.createElement("button");
    resetBtn.className = "btn";
    resetBtn.textContent = "Reset";
    controls.append(modes, run, resetBtn);

    const W_ = 640, H = 240, L = 40, Bm = 36, T = 12;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Learned item scores vs true log popularity" });
    const legend = document.createElement("div");
    legend.className = "widget-note";
    legend.innerHTML = `<span style="color:var(--s1)">■</span> learned score (centred) &nbsp; <span style="color:var(--ink-2)">┄</span> what full softmax should learn: log p(i) (centred)`;
    const r = readout([["step", "steps"], ["corr", "correlation with log p"], ["top", "true top-5 in learned top-5"]]);
    body.append(controls, chart, legend, r.box);

    const N = 30, B = 32, LR = 1.5, MAX_STEPS = 1500;
    const p = zipf(N, 1.1);
    const logp = p.map(Math.log);
    const cdf = p.map((_, i) => p.slice(0, i + 1).reduce((a, b) => a + b, 0));
    const center = v => { const m = v.reduce((a, b) => a + b, 0) / v.length; return v.map(x => x - m); };
    const target = center(logp);
    let s, steps, timer, rnd;

    function sample() {
      const u = rnd();
      let i = cdf.findIndex(c => c >= u);
      return i < 0 ? N - 1 : i;
    }

    function step() {
      const grad = new Float64Array(N);
      const labels = Array.from({ length: B }, sample);
      if (mode === "full") {
        const mx = Math.max(...s);
        const ex = s.map(v => Math.exp(v - mx));
        const Z = ex.reduce((a, b) => a + b, 0);
        for (const y of labels) {
          for (let j = 0; j < N; j++) grad[j] += ex[j] / Z;
          grad[y] -= 1;
        }
      } else {
        const corr = mode === "logq";
        const logits = labels.map(y => s[y] - (corr ? logp[y] : 0)); // q = p: the batch is drawn from the positives
        const mx = Math.max(...logits);
        const ex = logits.map(v => Math.exp(v - mx));
        const Z = ex.reduce((a, b) => a + b, 0);
        // Without a user every row has the same logits, so one softmax serves all rows.
        for (let row = 0; row < B; row++) {
          for (let c = 0; c < B; c++) grad[labels[c]] += ex[c] / Z;
          grad[labels[row]] -= 1;
        }
      }
      for (let j = 0; j < N; j++) s[j] -= (LR * grad[j]) / B;
      steps += 1;
    }

    function corr(a, b) {
      const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length;
      let num = 0, da = 0, db = 0;
      for (let i = 0; i < a.length; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
      return da && db ? num / Math.sqrt(da * db) : 0;
    }

    function render() {
      chart.innerHTML = "";
      const cs = center(s);
      const lo = -3, hi = 3;
      const y = v => T + ((H - T - Bm) * (hi - Math.max(lo, Math.min(hi, v)))) / (hi - lo);
      for (const v of [-2, 0, 2]) {
        svg("line", { x1: L, x2: W_ - 6, y1: y(v), y2: y(v), class: v === 0 ? "axis" : "grid" }, chart);
        const t = svg("text", { x: L - 6, y: y(v) + 4, "font-size": 11, "text-anchor": "end" }, chart);
        t.textContent = v;
      }
      const bw = (W_ - L - 10) / N;
      for (let i = 0; i < N; i++) {
        const x = L + 4 + i * bw;
        const v = cs[i];
        const rect = svg("rect", { x, y: v >= 0 ? y(v) : y(0), width: bw - 3, height: Math.max(1, Math.abs(y(v) - y(0))), rx: 2, fill: "var(--s1)" }, chart);
        rect.addEventListener("mousemove", e => showTip(e, `item #${i + 1} (popularity rank)<br>learned ${v.toFixed(2)} · target ${target[i].toFixed(2)}`));
        rect.addEventListener("mouseleave", hideTip);
        svg("line", { x1: x - 1, x2: x + bw - 2, y1: y(target[i]), y2: y(target[i]), stroke: "var(--ink-2)", "stroke-width": 2, "stroke-dasharray": "3 2" }, chart);
      }
      const xl = svg("text", { x: (W_ + L) / 2, y: H - 8, "font-size": 12, "text-anchor": "middle" }, chart);
      xl.textContent = "items, most popular on the left";
      r.set("step", steps);
      r.set("corr", corr(s, logp).toFixed(2));
      const top5 = [...s.keys()].sort((a, b) => s[b] - s[a]).slice(0, 5);
      r.set("top", `${top5.filter(i => i < 5).length} / 5`);
    }

    function stop() { cancelAnimationFrame(timer); timer = null; run.textContent = steps ? "Continue" : "Train"; }
    function reset() { stop(); rnd = mulberry32(11); s = Array.from({ length: N }, () => (rnd() - 0.5) * 3); steps = 0; run.textContent = "Train"; render(); }
    function loop() {
      for (let k = 0; k < 2; k++) step();
      render();
      if (steps >= MAX_STEPS) { stop(); run.textContent = "Done"; return; }
      timer = requestAnimationFrame(loop);
    }
    run.addEventListener("click", () => {
      if (timer) return stop();
      if (steps >= MAX_STEPS) reset();
      run.textContent = "Pause";
      timer = requestAnimationFrame(loop);
    });
    resetBtn.addEventListener("click", reset);
    reset();
  };

  /* ======================================================================
   * Yambda results: one objective per bar, metric switchable
   * ==================================================================== */
  W.yambdaTwoTower = node => {
    const body = frame(node, "On Yambda", "Same model, seven objectives");
    let metric = node.dataset.metric || "recall";
    const highlight = (node.dataset.highlight || "").split(",");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    controls.append(seg([["recall", "Recall@100"], ["ndcg", "nDCG@100"], ["coverage", "Coverage@100"]], metric, k => { metric = k; render(); }));
    const W_ = 640, rowH = 30, labelW = 210;
    const rows = window.YAMBDA.twoTower;
    const H = rows.length * rowH + 10;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Two-tower results on Yambda" });
    const note = document.createElement("p");
    note.className = "widget-note";
    note.innerHTML = `Bag-of-items user tower, 64-dim embeddings, one epoch, 157K tracks. Source: <a href="${window.Course.YAMBDA_REPO}" target="_blank" rel="noopener">yambda-recsys</a>.`;
    body.append(controls, chart, note);

    function render() {
      chart.innerHTML = "";
      const max = Math.max(...rows.map(r => r[metric]));
      rows.forEach((row, i) => {
        const y = 4 + i * rowH;
        const on = highlight.includes(row.key);
        const t = svg("text", { x: 0, y: y + 19, "font-size": 13, "font-weight": on ? 650 : 400 }, chart);
        t.textContent = row.method;
        const w = ((W_ - labelW - 70) * row[metric]) / max;
        const rect = svg("rect", { x: labelW, y: y + 6, width: w, height: rowH - 12, rx: 4, fill: on ? "var(--s2)" : "var(--s1)", "fill-opacity": highlight[0] && !on ? 0.55 : 1 }, chart);
        rect.addEventListener("mousemove", e => showTip(e, `<b>${row.method}</b><br>Recall@100 ${row.recall.toFixed(4)}<br>nDCG@100 ${row.ndcg.toFixed(4)}<br>HitRate@100 ${row.hitrate.toFixed(4)}<br>Coverage@100 ${row.coverage.toFixed(4)}`));
        rect.addEventListener("mouseleave", hideTip);
        const v = svg("text", { x: labelW + w + 6, y: y + 19, "font-size": 12, "font-family": "var(--mono)" }, chart);
        v.textContent = row[metric].toFixed(3);
      });
    }
    render();
  };
})();
