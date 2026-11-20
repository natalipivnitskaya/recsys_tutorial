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

  /* ======================================================================
   * Map of all retrieval results on Yambda: recall vs coverage
   * ==================================================================== */
  W.yambdaMap = node => {
    const body = frame(node, "On Yambda", "Every retrieval method: accuracy vs catalog coverage");
    const Y = window.YAMBDA;
    const families = [
      ["Classic", "var(--s4)", Y.classic],
      ["Two-tower", "var(--s1)", Y.twoTower],
      ["Sequential", "var(--s3)", Y.sequential],
    ];
    const labelled = new Set((node.dataset.highlight || "").split(","));
    const W_ = 640, H = 330, L = 52, R = 16, T = 14, B = 42;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Recall@100 against Coverage@100 for every method" });
    const legend = document.createElement("div");
    legend.className = "widget-note";
    legend.innerHTML = families.map(([n, c]) => `<span style="color:${c}">●</span> ${n}`).join(" &nbsp; ");
    const note = document.createElement("p");
    note.className = "widget-note";
    note.textContent = "Hover a point for its numbers. Up is more accurate; right covers more of the 157K-track catalog.";
    body.append(chart, legend, note);

    const x = c => L + (W_ - L - R) * c;
    const y = r => T + (H - T - B) * (1 - r / 0.14);
    for (const r of [0, 0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.14]) {
      svg("line", { x1: L, x2: W_ - R, y1: y(r), y2: y(r), class: r ? "grid" : "axis" }, chart);
      const t = svg("text", { x: L - 8, y: y(r) + 4, "font-size": 11, "text-anchor": "end" }, chart);
      t.textContent = r.toFixed(2);
    }
    for (const c of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      const t = svg("text", { x: x(c), y: H - B + 18, "font-size": 11, "text-anchor": "middle" }, chart);
      t.textContent = `${c * 100}%`;
    }
    const xl = svg("text", { x: (W_ + L) / 2, y: H - 6, "font-size": 12, "text-anchor": "middle" }, chart);
    xl.textContent = "Coverage@100";
    const yl = svg("text", { x: 14, y: (H - B) / 2, "font-size": 12, "text-anchor": "middle", transform: `rotate(-90 14 ${(H - B) / 2})` }, chart);
    yl.textContent = "Recall@100";
    for (const [family, color, rows] of families) {
      for (const row of rows) {
        const on = labelled.has(row.key);
        const c = svg("circle", { cx: x(row.coverage), cy: y(row.recall), r: on ? 7 : 5.5, fill: color, stroke: "var(--bg-raised)", "stroke-width": 2 }, chart);
        c.addEventListener("mousemove", e => showTip(e, `<b>${row.method}</b> (${family})<br>Recall@100 ${row.recall.toFixed(3)}<br>Coverage@100 ${row.coverage.toFixed(3)}`));
        c.addEventListener("mouseleave", hideTip);
        if (on) {
          const right = row.coverage < 0.7;
          const t = svg("text", { x: x(row.coverage) + (right ? 11 : -11), y: y(row.recall) + 4, "font-size": 12, "font-weight": 600, "text-anchor": right ? "start" : "end" }, chart);
          t.textContent = row.method;
        }
      }
    }
  };

  /* ======================================================================
   * M1.2 Item-item cosine over a tiny user-item matrix
   * ==================================================================== */
  W.cooccurrence = node => {
    const body = frame(node, "Click", "Item-to-item similarity from co-occurrence");
    const items = ["A", "B", "C", "D", "E", "F"];
    const counts = [
      [30, 1, 0, 0, 0, 0],
      [1, 1, 1, 0, 0, 0],
      [0, 1, 1, 1, 0, 0],
      [1, 0, 1, 0, 0, 0],
      [0, 0, 0, 1, 1, 1],
      [0, 0, 0, 0, 1, 1],
      [1, 1, 1, 1, 1, 1],
    ];
    const CYCLE = [0, 1, 3, 30];
    let mode = "raw", focus = 0;
    const controls = document.createElement("div");
    controls.className = "w-controls";
    controls.append(seg([["raw", "Raw counts"], ["sqrt", "√ counts"], ["tfidf", "TF-IDF"]], mode, k => { mode = k; render(); }));
    const grid = document.createElement("div");
    Object.assign(grid.style, { display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: "18px", alignItems: "start" });
    const left = document.createElement("div");
    const right = document.createElement("div");
    grid.append(left, right);
    const note = document.createElement("p");
    note.className = "widget-note";
    body.append(controls, grid, note);

    const weight = (v, df, nUsers) => mode === "raw" ? v : mode === "sqrt" ? Math.sqrt(v) : Math.sqrt(v) * Math.log(nUsers / (1 + df));

    function sims() {
      const nU = counts.length;
      const df = items.map((_, j) => counts.filter(r => r[j] > 0).length);
      const M = counts.map(r => r.map((v, j) => weight(v, df[j], nU)));
      const col = j => M.map(r => r[j]);
      const norm = j => Math.hypot(...col(j)) || 1;
      return items.map((_, a) => items.map((_, b) => col(a).reduce((s, v, u) => s + v * M[u][b], 0) / (norm(a) * norm(b))));
    }

    function cell(text, style = {}) {
      const d = document.createElement("div");
      d.textContent = text;
      Object.assign(d.style, { textAlign: "center", fontFamily: "var(--mono)", fontSize: "12.5px", padding: "5px 0", borderRadius: "5px", ...style });
      return d;
    }

    function render() {
      left.innerHTML = '<div style="font-size:12.5px;color:var(--ink-2);margin-bottom:6px">Likes per user (click to change)</div>';
      const tbl = document.createElement("div");
      Object.assign(tbl.style, { display: "grid", gridTemplateColumns: `34px repeat(${items.length}, minmax(0,1fr))`, gap: "3px" });
      tbl.append(cell(""), ...items.map((it, j) => cell(it, { fontWeight: j === focus ? 700 : 500, color: j === focus ? "var(--s2)" : "var(--ink-2)" })));
      counts.forEach((row, u) => {
        tbl.append(cell(`u${u + 1}`, { color: "var(--ink-3)" }));
        row.forEach((v, j) => {
          const b = cell(v || "·", { cursor: "pointer", background: v ? `color-mix(in srgb, var(--s1) ${Math.min(100, 25 + v * 2.5)}%, transparent)` : "var(--bg-sunken)", color: v > 10 ? "var(--bg-raised)" : "var(--ink)" });
          b.setAttribute("role", "button");
          b.setAttribute("tabindex", "0");
          b.setAttribute("aria-label", `user ${u + 1}, item ${items[j]}: ${v}`);
          const bump = () => { counts[u][j] = CYCLE[(CYCLE.indexOf(v) + 1) % CYCLE.length]; render(); };
          b.addEventListener("click", bump);
          b.addEventListener("keydown", e => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), bump()));
          tbl.append(b);
        });
      });
      left.append(tbl);

      const S = sims();
      right.innerHTML = `<div style="font-size:12.5px;color:var(--ink-2);margin-bottom:6px">Cosine similarity to item <b style="color:var(--s2)">${items[focus]}</b> (click a column letter on the left, or a bar)</div>`;
      items.forEach((it, j) => {
        if (j === focus) return;
        const row = document.createElement("div");
        Object.assign(row.style, { display: "grid", gridTemplateColumns: "22px 1fr 46px", gap: "8px", alignItems: "center", margin: "5px 0", cursor: "pointer" });
        row.innerHTML = `<b style="font-size:13px">${it}</b><div style="height:14px;background:var(--bg-sunken);border-radius:4px;overflow:hidden"><div style="height:100%;width:${Math.max(0, S[focus][j]) * 100}%;background:var(--s1);border-radius:4px"></div></div><span style="font-family:var(--mono);font-size:12.5px;text-align:right">${S[focus][j].toFixed(3)}</span>`;
        row.addEventListener("click", () => { focus = j; render(); });
        right.append(row);
      });
      [...tbl.children].slice(1, items.length + 1).forEach((h, j) => { h.style.cursor = "pointer"; h.addEventListener("click", () => { focus = j; render(); }); });

      note.innerHTML = {
        raw: "User 1 played A thirty times. With raw counts that single user dominates A's vector, so A looks similar only to what user 1 also played (B) and not to C, which three other A-fans liked.",
        sqrt: "The square root damps repeats: 30 plays count as 5.5, not 30. A–C similarity rises five-fold (0.05 → 0.26), because C's score now reflects the three users who liked both rather than being drowned out by one user's habit.",
        tfidf: "TF-IDF multiplies √count by a per-item idf. Compare with √ counts: the similarities are identical. Cosine divides each item's column by its norm, so any per-item factor cancels. In item-based CF, TF-IDF helps only through the square root.",
      }[mode];
    }
    render();
  };

  /* ======================================================================
   * M1.3 Implicit ALS on a tiny matrix
   * ==================================================================== */
  W.als = node => {
    const body = frame(node, "Train", "Implicit ALS, one alternating step at a time");
    const R = [
      [1, 1, 1, 0, 0, 0, 0, 1],
      [1, 1, 0, 0, 0, 0, 0, 1],
      [0, 1, 1, 0, 0, 0, 0, 1],
      [1, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 1, 1, 1, 0, 1],
      [0, 0, 0, 1, 0, 1, 1, 1],
      [0, 0, 0, 0, 1, 1, 1, 0],
    ];
    const nU = R.length, nI = R[0].length, K = 2, LAMBDA = 0.1;
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const alpha = slider("Confidence α (weight of observed likes)", { min: 0, max: 40, step: 1, value: 10 });
    const stepBtn = document.createElement("button");
    stepBtn.className = "btn primary";
    stepBtn.textContent = "Step";
    const resetBtn = document.createElement("button");
    resetBtn.className = "btn";
    resetBtn.textContent = "Reset";
    controls.append(alpha.wrap, stepBtn, resetBtn);
    const W_ = 640, cw = 52, ch = 32, L = 50, T = 26;
    const H = T + nU * ch + 10;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Predicted preference for each user and item" });
    const r = readout([["it", "half-steps"], ["loss", "weighted loss"], ["recs", "top unseen item, users 1–4"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.innerHTML = "Cells show the model's predicted preference \\(x_u^\\top y_i\\). Outlined cells are observed likes. Item H is liked by both taste groups, like a popular track. Each step alternates: solve all users with items fixed, then all items with users fixed.";
    body.append(controls, chart, r.box, note);

    let X, Y, half, rnd;
    function solve2(A, b) {
      const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
      return [(b[0] * A[1][1] - b[1] * A[0][1]) / det, (A[0][0] * b[1] - A[1][0] * b[0]) / det];
    }
    // One ALS half-step: rows of `F` solved against fixed factors `G`, with c = 1 + α r.
    function update(F, G, getR) {
      return F.map((_, a) => {
        const A = [[LAMBDA, 0], [0, LAMBDA]], b = [0, 0];
        G.forEach((g, z) => {
          const rv = getR(a, z), c = 1 + alpha.value * rv;
          for (let i = 0; i < K; i++) {
            b[i] += c * (rv > 0 ? 1 : 0) * g[i];
            for (let j = 0; j < K; j++) A[i][j] += c * g[i] * g[j];
          }
        });
        return solve2(A, b);
      });
    }
    const pred = (u, i) => X[u][0] * Y[i][0] + X[u][1] * Y[i][1];
    function loss() {
      let s = 0;
      for (let u = 0; u < nU; u++) for (let i = 0; i < nI; i++) s += (1 + alpha.value * R[u][i]) * ((R[u][i] > 0 ? 1 : 0) - pred(u, i)) ** 2;
      return s + LAMBDA * [...X, ...Y].reduce((a, v) => a + v[0] ** 2 + v[1] ** 2, 0);
    }
    function render() {
      chart.innerHTML = "";
      const names = "ABCDEFGH";
      for (let i = 0; i < nI; i++) {
        const t = svg("text", { x: L + i * cw + cw / 2, y: 16, "font-size": 12, "text-anchor": "middle", "font-weight": 600 }, chart);
        t.textContent = names[i];
      }
      for (let u = 0; u < nU; u++) {
        const t = svg("text", { x: 8, y: T + u * ch + ch / 2 + 4, "font-size": 12 }, chart);
        t.textContent = `user ${u + 1}`;
        for (let i = 0; i < nI; i++) {
          const v = pred(u, i);
          const rect = svg("rect", {
            x: L + i * cw + 2, y: T + u * ch + 2, width: cw - 4, height: ch - 4, rx: 4,
            fill: "var(--s1)", "fill-opacity": Math.max(0.04, Math.min(1, v)),
            stroke: R[u][i] ? "var(--ink)" : "none", "stroke-width": 1.5,
          }, chart);
          rect.addEventListener("mousemove", e => showTip(e, `user ${u + 1}, item ${names[i]}<br>${R[u][i] ? "liked" : "not observed"} · predicted ${v.toFixed(2)}`));
          rect.addEventListener("mouseleave", hideTip);
          const tv = svg("text", { x: L + i * cw + cw / 2, y: T + u * ch + ch / 2 + 4, "font-size": 11, "text-anchor": "middle", "font-family": "var(--mono)", style: `fill:${v > 0.55 ? "var(--bg-raised)" : "var(--ink-2)"};pointer-events:none` }, chart);
          tv.textContent = v.toFixed(2);
        }
      }
      r.set("it", half);
      r.set("loss", loss().toFixed(2));
      const recs = [0, 1, 2, 3].map(u => {
        let best = -1;
        for (let i = 0; i < nI; i++) if (!R[u][i] && (best < 0 || pred(u, i) > pred(u, best))) best = i;
        return names[best];
      });
      r.set("recs", half ? recs.join(" ") : "–");
      if (window.renderMathInElement) window.renderMathInElement(note, { delimiters: [{ left: "\\(", right: "\\)", display: false }], throwOnError: false });
    }
    function reset() {
      rnd = mulberry32(5);
      X = Array.from({ length: nU }, () => [rnd() * 0.2, rnd() * 0.2]);
      Y = Array.from({ length: nI }, () => [rnd() * 0.2, rnd() * 0.2]);
      half = 0;
      render();
    }
    stepBtn.addEventListener("click", () => {
      if (half % 2 === 0) X = update(X, Y, (u, i) => R[u][i]);
      else Y = update(Y, X, (i, u) => R[u][i]);
      half += 1;
      render();
    });
    resetBtn.addEventListener("click", reset);
    alpha.input.addEventListener("input", render);
    reset();
  };

  /* ======================================================================
   * M3.1 Recalibration after negative downsampling
   * ==================================================================== */
  W.calibration = node => {
    const body = frame(node, "Calculate", "Negative downsampling and recalibration");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const base = slider("True positive rate (e.g. CTR)", { min: -3, max: -0.3, step: 0.05, value: -2, fmt: v => `${+(100 * 10 ** v).toPrecision(2)}%` });
    const w = slider("Share of negatives kept, w", { min: -2, max: 0, step: 0.05, value: -1, fmt: v => `${+(100 * 10 ** v).toPrecision(2)}%` });
    controls.append(base.wrap, w.wrap);
    const W_ = 640, H = 260, L = 50, R = 16, T = 12, B = 40;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Predicted probability after downsampling vs true probability" });
    const legend = document.createElement("div");
    legend.className = "widget-note";
    legend.innerHTML = `<span style="color:var(--s2)">━</span> what the downsampled model predicts &nbsp; <span style="color:var(--ink-3)">┄</span> perfect calibration`;
    const r = readout([["train", "positive rate in training = raw prediction"], ["fixed", "after recalibration"], ["rows", "training rows kept"]]);
    body.append(controls, chart, legend, r.box);

    function render() {
      const b = 10 ** base.value, keep = 10 ** w.value;
      const inflate = p => p / (p + (1 - p) * keep);      // true p -> what the model trained on downsampled data outputs
      const x = p => L + (W_ - L - R) * p;
      const y = p => T + (H - T - B) * (1 - p);
      chart.innerHTML = "";
      for (const v of [0, 0.25, 0.5, 0.75, 1]) {
        svg("line", { x1: L, x2: W_ - R, y1: y(v), y2: y(v), class: v ? "grid" : "axis" }, chart);
        const ty = svg("text", { x: L - 8, y: y(v) + 4, "font-size": 11, "text-anchor": "end" }, chart);
        ty.textContent = v;
        const tx = svg("text", { x: x(v), y: H - B + 18, "font-size": 11, "text-anchor": "middle" }, chart);
        tx.textContent = v;
      }
      const xl = svg("text", { x: (W_ + L) / 2, y: H - 6, "font-size": 12, "text-anchor": "middle" }, chart);
      xl.textContent = "true probability p";
      svg("line", { x1: x(0), y1: y(0), x2: x(1), y2: y(1), stroke: "var(--ink-3)", "stroke-dasharray": "4 4", "stroke-width": 1.5 }, chart);
      const pts = Array.from({ length: 101 }, (_, k) => `${x(k / 100)},${y(inflate(k / 100))}`).join(" ");
      svg("polyline", { points: pts, fill: "none", stroke: "var(--s2)", "stroke-width": 2 }, chart);
      svg("circle", { cx: x(b), cy: y(inflate(b)), r: 5, fill: "var(--s2)", stroke: "var(--bg-raised)", "stroke-width": 2 }, chart);
      const q = inflate(b);
      r.set("train", `${+(100 * q).toPrecision(3)}%`);
      r.set("fixed", `${+(100 * (q / (q + (1 - q) / keep))).toPrecision(3)}%`);
      r.set("rows", `${+(100 * (b + (1 - b) * keep)).toPrecision(3)}%`);
    }
    base.input.addEventListener("input", render);
    w.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M3.2 Piecewise-linear encoding of a counter
   * ==================================================================== */
  W.ple = node => {
    const body = frame(node, "Slide", "Encoding a skewed counter for a neural network");
    const edges = [0, 1, 2, 3, 5, 8, 13, 25, 60, 200, 1000];
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const xs = slider("User's plays of this artist (log slider)", { min: 0, max: 3, step: 0.01, value: 1, fmt: v => Math.round(10 ** v - 1) });
    controls.append(xs.wrap);
    const W_ = 640, H = 200, L = 8, T = 30, B = 40;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Piecewise-linear code per quantile bin" });
    const r = readout([["raw", "raw value"], ["log", "log(1 + x)"], ["onehot", "one-hot bucket"], ["code", "piecewise-linear code"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.textContent = "Bins come from quantiles of the training data, so each holds about the same number of rows and narrow bins sit where data is dense. Each bin's code is 1 if x is above it, 0 if below, and the fraction of the way through if x falls inside. Nearby values get nearby codes, unlike one-hot buckets.";
    body.append(controls, chart, r.box, note);

    function render() {
      const v = 10 ** xs.value - 1;
      const n = edges.length - 1;
      const codes = edges.slice(0, -1).map((lo, t) => Math.max(0, Math.min(1, (v - lo) / (edges[t + 1] - lo))));
      chart.innerHTML = "";
      const bw = (W_ - 2 * L) / n;
      codes.forEach((c, t) => {
        const x0 = L + t * bw;
        svg("rect", { x: x0 + 3, y: T, width: bw - 6, height: H - T - B, rx: 5, fill: "var(--bg-sunken)", stroke: "var(--line)" }, chart);
        const hgt = (H - T - B) * c;
        svg("rect", { x: x0 + 3, y: T + (H - T - B) - hgt, width: bw - 6, height: hgt, rx: 5, fill: "var(--s1)" }, chart);
        const lab = svg("text", { x: x0 + bw / 2, y: H - B + 16, "font-size": 11, "text-anchor": "middle" }, chart);
        lab.textContent = `${edges[t]}–${edges[t + 1]}`;
        const val = svg("text", { x: x0 + bw / 2, y: T - 8, "font-size": 11.5, "text-anchor": "middle", "font-family": "var(--mono)" }, chart);
        val.textContent = c === 0 || c === 1 ? c : c.toFixed(2);
      });
      const xl = svg("text", { x: W_ / 2, y: H - 6, "font-size": 12, "text-anchor": "middle" }, chart);
      xl.textContent = "quantile bins";
      const bucket = codes.findIndex(c => c < 1);
      r.set("raw", Math.round(v));
      r.set("log", Math.log1p(v).toFixed(2));
      r.set("onehot", `bin ${bucket < 0 ? n : bucket + 1} of ${n}`);
      r.set("code", `[${codes.map(c => (c === 0 || c === 1 ? c : c.toFixed(1))).join(", ")}]`);
    }
    xs.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M3.2 Hashed embedding tables: memory vs collisions
   * ==================================================================== */
  W.hashing = node => {
    const body = frame(node, "Calculate", "Hashing ids into a fixed table");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const N = slider("Distinct ids", { min: 4, max: 9, step: 0.1, value: 7, fmt: v => fmtInt(10 ** v) });
    const M = slider("Table rows", { min: 12, max: 26, step: 1, value: 20, fmt: v => `2^${v} = ${fmtInt(2 ** v)}` });
    const k = slider("Hash functions per id", { min: 1, max: 4, step: 1, value: 2 });
    const d = slider("Dim per lookup", { min: 4, max: 7, step: 1, value: 4, fmt: v => 2 ** v });
    controls.append(N.wrap, M.wrap, k.wrap, d.wrap);
    const r = readout([["full", "full table memory"], ["hashed", "hashed table memory"], ["one", "ids sharing a row (1 hash)"], ["all", "ids with an identical signature"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.textContent = "Memory assumes float32. 'Sharing a row' is the chance that at least one other id lands in the same row for a single hash. With several hashes, an id is only indistinguishable from another if all its rows match, which is the last readout (expected number of such ids). Real id distributions are skewed, so collisions among rare ids matter far less than this uniform estimate suggests.";
    body.append(controls, r.box, note);

    function render() {
      const n = 10 ** N.value, m = 2 ** M.value, kk = k.value, dim = 2 ** d.value;
      r.set("full", fmtBytes(n * dim * kk * 4));
      r.set("hashed", fmtBytes(m * dim * 4));
      const pOne = 1 - Math.exp(-(n - 1) / m);
      r.set("one", `${(100 * pOne).toPrecision(3)}%`);
      const pairs = (n * (n - 1)) / 2 / m ** kk;
      r.set("all", pairs < 1 ? pairs.toPrecision(2) : fmtInt(pairs));
    }
    for (const s of [N, M, k, d]) s.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M3.4 DCN cross layers: degree and parameter count
   * ==================================================================== */
  W.dcn = node => {
    const body = frame(node, "Calculate", "What a cross network costs and buys");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const D = slider("Input width d", { min: 64, max: 2048, step: 8, value: 280 });
    const Ls = slider("Cross layers", { min: 1, max: 6, step: 1, value: 3 });
    const Rk = slider("Rank r (low-rank variant)", { min: 8, max: 256, step: 8, value: 64 });
    const E = slider("Experts", { min: 1, max: 8, step: 1, value: 4 });
    controls.append(D.wrap, Ls.wrap, Rk.wrap, E.wrap);
    const W_ = 640, H = 150;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Parameters per cross network variant" });
    const r = readout([["deg", "max interaction order"], ["mlp", "MLP 512-256 (for scale)"]]);
    body.append(controls, chart, r.box);

    function render() {
      const d = D.value, L = Ls.value, rank = Rk.value, e = E.value;
      const rows = [
        { name: "DCN (v1): vector w", p: L * 2 * d, color: "var(--s4)" },
        { name: "DCN-v2: full matrix", p: L * (d * d + d), color: "var(--s2)" },
        { name: "DCN-v2: low-rank", p: L * (2 * d * rank + d), color: "var(--s1)" },
        { name: `Mixture of ${e} low-rank`, p: L * (e * (2 * d * rank + d) + d * e + e), color: "var(--s3)" },
      ];
      const max = Math.max(...rows.map(x => x.p));
      chart.innerHTML = "";
      rows.forEach((row, i) => {
        const y = 6 + i * 36;
        const t = svg("text", { x: 0, y: y + 18, "font-size": 13 }, chart);
        t.textContent = row.name;
        const w = Math.max(3, ((W_ - 280) * row.p) / max);
        svg("rect", { x: 190, y: y + 5, width: w, height: 20, rx: 4, fill: row.color }, chart);
        const v = svg("text", { x: 196 + w, y: y + 19, "font-size": 12, "font-family": "var(--mono)" }, chart);
        v.textContent = `${fmtInt(row.p)} params`;
      });
      r.set("deg", `${L + 1}`);
      r.set("mlp", `${fmtInt(d * 512 + 512 + 512 * 256 + 256)} params`);
    }
    for (const s of [D, Ls, Rk, E]) s.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * Ranking results on Yambda: two small multiples around the 0.5 line
   * ==================================================================== */
  W.yambdaRanking = node => {
    const body = frame(node, "On Yambda", "Rankers on neighbouring listens");
    const rows = window.YAMBDA.ranking;
    const highlight = new Set((node.dataset.highlight || "").split(","));
    const W_ = 640, rowH = 26, labelW = 200, T = 26;
    const H = T + rows.length * rowH + 10;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Pairwise accuracy on likes and on full plays, per model" });
    const note = document.createElement("p");
    note.className = "widget-note";
    note.innerHTML = `Pairwise accuracy on neighbouring listens of the same user; 0.5 is random (dashed). Yambda-50M, last 30 days as test. Source: <a href="${window.Course.YAMBDA_REPO}" target="_blank" rel="noopener">yambda-recsys</a>.`;
    body.append(chart, note);

    const panels = [["full", "Full play", labelW + 10], ["like", "Like", labelW + 10 + (W_ - labelW - 10) / 2]];
    const pw = (W_ - labelW - 10) / 2 - 16;
    const lo = 0.46, hi = 0.62;
    rows.forEach((row, i) => {
      const t = svg("text", { x: 0, y: T + i * rowH + 17, "font-size": 12.5, "font-weight": highlight.has(row.key) ? 650 : 400 }, chart);
      t.textContent = row.method;
    });
    for (const [key, title, x0] of panels) {
      const x = v => x0 + (pw * (v - lo)) / (hi - lo);
      const tt = svg("text", { x: x0, y: 14, "font-size": 12.5, "font-weight": 600 }, chart);
      tt.textContent = title;
      svg("line", { x1: x(0.5), x2: x(0.5), y1: T - 4, y2: H - 4, stroke: "var(--ink-3)", "stroke-dasharray": "3 3" }, chart);
      rows.forEach((row, i) => {
        const v = row[key];
        const y = T + i * rowH + 6;
        const a = Math.min(x(v), x(0.5)), w = Math.abs(x(v) - x(0.5));
        const rect = svg("rect", { x: a, y, width: Math.max(w, 1.5), height: rowH - 10, rx: 3, fill: v >= 0.5 ? "var(--s1)" : "var(--s2)", "fill-opacity": highlight.size > 1 && !highlight.has(row.key) ? 0.5 : 1 }, chart);
        rect.addEventListener("mousemove", e => showTip(e, `<b>${row.method}</b><br>like ${row.like.toFixed(4)} · full play ${row.full.toFixed(4)}`));
        rect.addEventListener("mouseleave", hideTip);
        const vt = svg("text", { x: v >= 0.5 ? x(v) + 4 : x(v) - 4, y: y + 12, "font-size": 11, "font-family": "var(--mono)", "text-anchor": v >= 0.5 ? "start" : "end" }, chart);
        vt.textContent = v.toFixed(3);
      });
    }
  };

  /* ======================================================================
   * M4.3 Gradient conflict between two tasks
   * ==================================================================== */
  W.gradConflict = node => {
    const body = frame(node, "Explore", "Two tasks, one shared update");
    let mode = "sum";
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const angle = slider("Angle between task gradients", { min: 0, max: 180, step: 1, value: 120, fmt: v => `${v}°` });
    const ratio = slider("Gradient size, like ÷ full play", { min: -1, max: 1, step: 0.05, value: 0.6, fmt: v => `${(10 ** v).toFixed(2)}×` });
    controls.append(angle.wrap, ratio.wrap, seg([["sum", "Sum"], ["norm", "Equal norms"], ["pcgrad", "PCGrad"]], mode, k => { mode = k; render(); }));
    const S = 220;
    const chart = svg("svg", { viewBox: `${-S} ${-S} ${2 * S} ${2 * S}`, class: "w-svg", role: "img", "aria-label": "Two task gradients and the combined update", style: "max-width:420px;margin:0 auto" });
    const legend = document.createElement("div");
    legend.className = "widget-note";
    legend.innerHTML = `<span style="color:var(--s1)">━</span> full-play gradient &nbsp; <span style="color:var(--s2)">━</span> like gradient &nbsp; <span style="color:var(--ink)">━</span> combined step direction`;
    const r = readout([["a", "full-play loss"], ["b", "like loss"], ["cos", "cosine between tasks"]]);
    body.append(controls, chart, legend, r.box);

    function arrow(x, y, color, width) {
      const g = svg("g", {}, chart);
      svg("line", { x1: 0, y1: 0, x2: x, y2: y, stroke: color, "stroke-width": width, "stroke-linecap": "round" }, g);
      const len = Math.hypot(x, y) || 1, ux = x / len, uy = y / len;
      svg("path", { d: `M${x},${y} L${x - 12 * ux + 6 * uy},${y - 12 * uy - 6 * ux} L${x - 12 * ux - 6 * uy},${y - 12 * uy + 6 * ux} Z`, fill: color }, g);
    }

    function render() {
      const th = (angle.value * Math.PI) / 180, k = 10 ** ratio.value;
      const g1 = [1, 0], g2 = [k * Math.cos(th), k * Math.sin(th)];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
      const n = a => Math.hypot(a[0], a[1]);
      let c;
      if (mode === "sum") c = [g1[0] + g2[0], g1[1] + g2[1]];
      else if (mode === "norm") {
        const m = (n(g1) + n(g2)) / 2;
        c = [m * (g1[0] / n(g1) + g2[0] / n(g2)), m * (g1[1] / n(g1) + g2[1] / n(g2))];
      } else {
        const d = dot(g1, g2);
        const p1 = d < 0 ? [g1[0] - (d / dot(g2, g2)) * g2[0], g1[1] - (d / dot(g2, g2)) * g2[1]] : g1;
        const p2 = d < 0 ? [g2[0] - (d / dot(g1, g1)) * g1[0], g2[1] - (d / dot(g1, g1)) * g1[1]] : g2;
        c = [p1[0] + p2[0], p1[1] + p2[1]];
      }
      const scale = (S - 30) / Math.max(n(g1), n(g2), n(c), 1e-9);
      chart.innerHTML = "";
      svg("circle", { cx: 0, cy: 0, r: S - 30, fill: "none", class: "grid" }, chart);
      arrow(g1[0] * scale, -g1[1] * scale, "var(--s1)", 3);
      arrow(g2[0] * scale, -g2[1] * scale, "var(--s2)", 3);
      arrow(c[0] * scale, -c[1] * scale, "var(--ink)", 4);
      // A step along the combined descent direction changes task loss by -lr * <g_task, c>.
      const verdict = v => (v > 1e-9 ? "goes down ✓" : v < -1e-9 ? "goes UP ✗" : "unchanged");
      r.set("a", verdict(dot(g1, c)));
      r.set("b", verdict(dot(g2, c)));
      r.set("cos", Math.cos(th).toFixed(2));
    }
    for (const s of [angle, ratio]) s.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M4.4 Combining two heads into one score
   * ==================================================================== */
  W.fusion = node => {
    const body = frame(node, "Explore", "Fusing a full-play head and a like head");
    let mode = "logsum";
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const w = slider("Weight on the like head, w", { min: 0, max: 1, step: 0.01, value: 1, fmt: v => v.toFixed(2) });
    controls.append(w.wrap, seg([["logsum", "log P(full) + w·log P(like)"], ["rank", "Rank fusion"]], mode, k => { mode = k; render(); }));
    const W_ = 640, H = 240, L = 46, R = 16, T = 12, B = 40;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Rank correlation of the fused score with each head as the weight changes" });
    const legend = document.createElement("div");
    legend.className = "widget-note";
    legend.innerHTML = `<span style="color:var(--s1)">━</span> agreement with the full-play head &nbsp; <span style="color:var(--s2)">━</span> agreement with the like head (Spearman ρ)`;
    const r = readout([["sd", "spread of log P: like ÷ full"], ["cf", "ρ with full play"], ["cl", "ρ with like"]]);
    body.append(controls, chart, legend, r.box);

    const rnd = mulberry32(21);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const N = 400;
    const sig = z => 1 / (1 + Math.exp(-z));
    // Full play is common (logits near 0, narrow); like is rare (logits far below 0, wide).
    const lf = Array.from({ length: N }, () => Math.log(sig(0.6 * gauss())));
    const ll = Array.from({ length: N }, () => Math.log(sig(-3 + 1.5 * gauss())));
    const ranks = v => {
      const idx = [...v.keys()].sort((a, b) => v[a] - v[b]);
      const out = new Array(v.length);
      idx.forEach((i, k) => (out[i] = k));
      return out;
    };
    const rf = ranks(lf), rl = ranks(ll);
    const spearman = (ra, rb) => {
      const n = ra.length; let d = 0;
      for (let i = 0; i < n; i++) d += (ra[i] - rb[i]) ** 2;
      return 1 - (6 * d) / (n * (n * n - 1));
    };
    const fused = wt => (mode === "logsum" ? lf.map((v, i) => v + wt * ll[i]) : rf.map((v, i) => (1 - wt) * v + wt * rl[i]));
    const sd = v => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };

    function render() {
      const xs = Array.from({ length: 41 }, (_, k) => k / 40);
      const curves = xs.map(wt => { const rc = ranks(fused(wt)); return [spearman(rc, rf), spearman(rc, rl)]; });
      const x = v => L + (W_ - L - R) * v;
      const y = v => T + (H - T - B) * (1 - (v + 0.2) / 1.2);
      chart.innerHTML = "";
      for (const v of [0, 0.25, 0.5, 0.75, 1]) {
        svg("line", { x1: L, x2: W_ - R, y1: y(v), y2: y(v), class: v ? "grid" : "axis" }, chart);
        const t = svg("text", { x: L - 8, y: y(v) + 4, "font-size": 11, "text-anchor": "end" }, chart);
        t.textContent = v;
      }
      for (const v of [0, 0.25, 0.5, 0.75, 1]) {
        const t = svg("text", { x: x(v), y: H - B + 18, "font-size": 11, "text-anchor": "middle" }, chart);
        t.textContent = v;
      }
      const xl = svg("text", { x: (W_ + L) / 2, y: H - 6, "font-size": 12, "text-anchor": "middle" }, chart);
      xl.textContent = "weight on the like head, w";
      [0, 1].forEach((j, ci) => {
        svg("polyline", { points: xs.map((v, k) => `${x(v)},${y(curves[k][j])}`).join(" "), fill: "none", stroke: ci ? "var(--s2)" : "var(--s1)", "stroke-width": 2 }, chart);
      });
      const rc = ranks(fused(w.value));
      const cf = spearman(rc, rf), cl = spearman(rc, rl);
      svg("line", { x1: x(w.value), x2: x(w.value), y1: T, y2: H - B, stroke: "var(--ink-3)", "stroke-dasharray": "3 3" }, chart);
      svg("circle", { cx: x(w.value), cy: y(cf), r: 5, fill: "var(--s1)", stroke: "var(--bg-raised)", "stroke-width": 2 }, chart);
      svg("circle", { cx: x(w.value), cy: y(cl), r: 5, fill: "var(--s2)", stroke: "var(--bg-raised)", "stroke-width": 2 }, chart);
      r.set("sd", `${(sd(ll) / sd(lf)).toFixed(1)}×`);
      r.set("cf", cf.toFixed(2));
      r.set("cl", cl.toFixed(2));
    }
    w.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M5.2 / M5.3 Attention masks and training targets
   * ==================================================================== */
  W.attentionMask = node => {
    const body = frame(node, "Hover", "Who attends to whom, and what each position learns");
    let mode = node.dataset.mode || "causal";
    let seed = 1;
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const ratio = slider("Mask ratio (cloze)", { min: 0.1, max: 0.6, step: 0.05, value: 0.25, fmt: v => `${Math.round(v * 100)}%` });
    const remask = document.createElement("button");
    remask.className = "btn";
    remask.textContent = "Re-mask";
    remask.addEventListener("click", () => { seed += 1; render(); });
    controls.append(seg([["causal", "Causal (SASRec)"], ["cloze", "Bidirectional cloze (BERT4Rec)"]], mode, k => { mode = k; render(); }), ratio.wrap, remask);
    const n = 8, c = 40, L = 70, T = 30;
    const W_ = L + n * c + 190, H = T + n * c + 50;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Attention mask matrix" });
    const r = readout([["targets", "training targets per sequence"], ["sees", "hovered position sees"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    body.append(controls, chart, r.box, note);
    let hover = 5;

    function render() {
      const rnd = mulberry32(seed * 97);
      const k = Math.max(1, Math.round(ratio.value * n));
      const masked = new Set();
      while (mode === "cloze" && masked.size < k) masked.add(Math.floor(rnd() * n));
      const label = i => (mode === "cloze" && masked.has(i) ? "[M]" : `i${i + 1}`);
      const can = (q, kk) => (mode === "causal" ? kk <= q : true);
      chart.innerHTML = "";
      const kh = svg("text", { x: L + (n * c) / 2, y: 12, "font-size": 11.5, "text-anchor": "middle" }, chart);
      kh.textContent = "keys: positions attended to";
      for (let j = 0; j < n; j++) {
        const t = svg("text", { x: L + j * c + c / 2, y: T - 4, "font-size": 11.5, "text-anchor": "middle", "font-family": "var(--mono)", style: masked.has(j) && mode === "cloze" ? "fill:var(--s2);font-weight:700" : "" }, chart);
        t.textContent = label(j);
      }
      const th = svg("text", { x: L + n * c + 14, y: T - 4, "font-size": 11.5 }, chart);
      th.textContent = "output predicts";
      for (let q = 0; q < n; q++) {
        const y = T + q * c;
        const t = svg("text", { x: L - 8, y: y + c / 2 + 4, "font-size": 11.5, "text-anchor": "end", "font-family": "var(--mono)" }, chart);
        t.textContent = label(q);
        for (let j = 0; j < n; j++) {
          const on = can(q, j);
          svg("rect", { x: L + j * c + 2, y: y + 2, width: c - 4, height: c - 4, rx: 4, fill: on ? "var(--s1)" : "var(--bg-sunken)", "fill-opacity": on ? (q === hover ? 1 : 0.4) : 1 }, chart);
        }
        let target;
        if (mode === "causal") target = q < n - 1 ? `→ i${q + 2}` : "→ (next, at serving)";
        else target = masked.has(q) ? `→ i${q + 1} (unmasked)` : "— no loss";
        const tt = svg("text", { x: L + n * c + 14, y: y + c / 2 + 4, "font-size": 12, "font-family": "var(--mono)", style: target.startsWith("—") ? "fill:var(--ink-3)" : "" }, chart);
        tt.textContent = target;
        const hit = svg("rect", { x: 0, y, width: W_, height: c, fill: "transparent" }, chart);
        hit.addEventListener("mouseenter", () => { if (hover !== q) { hover = q; render(); } });
      }
      const nt = mode === "causal" ? n - 1 : masked.size;
      r.set("targets", nt);
      r.set("sees", mode === "causal" ? `i1…i${hover + 1}` : "all 8 positions");
      note.innerHTML = mode === "causal"
        ? "Each position attends only to itself and the past, so its output can be trained to predict the next item. One forward pass gives a training signal at every position, and inference uses the last position."
        : "Every position sees the whole sequence, so the model can't simply predict the next item. Instead some items are replaced by [M] and predicted from both sides. Only masked positions give a loss. At inference a [M] is appended at the end.";
    }
    ratio.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * Yambda: Recall@100 by epoch, plain Transformer vs semantic-ID embeddings
   * ==================================================================== */
  W.yambdaEpochs = node => {
    const body = frame(node, "On Yambda", "Recall@100 by training epoch");
    const series = [
      { name: "Transformer, item ids", color: "var(--s3)", pts: [[1, 0.030], [5, 0.095], [10, 0.107], [20, 0.122]] },
      { name: "Transformer, semantic IDs + item ids", color: "var(--s1)", pts: [[1, 0.074], [5, 0.111], [10, 0.119], [15, 0.1279], [20, 0.1284]] },
    ];
    const show = (node.dataset.series || "0,1").split(",").map(Number);
    const W_ = 640, H = 260, L = 50, R = 120, T = 14, B = 40;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Recall by epoch" });
    const note = document.createElement("p");
    note.className = "widget-note";
    note.textContent = "Measured epochs only (markers). Dashed line: the bag-of-items two-tower model after its single epoch. Epochs were chosen on the test window; there is no validation split yet.";
    body.append(chart, note);
    const x = e => L + ((W_ - L - R) * (e - 0)) / 20;
    const y = v => T + (H - T - B) * (1 - v / 0.14);
    for (const v of [0, 0.04, 0.08, 0.12]) {
      svg("line", { x1: L, x2: W_ - R, y1: y(v), y2: y(v), class: v ? "grid" : "axis" }, chart);
      const t = svg("text", { x: L - 8, y: y(v) + 4, "font-size": 11, "text-anchor": "end" }, chart);
      t.textContent = v.toFixed(2);
    }
    for (const e of [1, 5, 10, 15, 20]) {
      const t = svg("text", { x: x(e), y: H - B + 18, "font-size": 11, "text-anchor": "middle" }, chart);
      t.textContent = e;
    }
    const xl = svg("text", { x: (W_ - R + L) / 2, y: H - 6, "font-size": 12, "text-anchor": "middle" }, chart);
    xl.textContent = "epoch";
    svg("line", { x1: L, x2: W_ - R, y1: y(0.108), y2: y(0.108), stroke: "var(--ink-3)", "stroke-dasharray": "4 4" }, chart);
    const bt = svg("text", { x: W_ - R + 6, y: y(0.108) + 4, "font-size": 11.5 }, chart);
    bt.textContent = "two-tower, 1 ep";
    show.forEach(si => {
      const s = series[si];
      svg("polyline", { points: s.pts.map(([e, v]) => `${x(e)},${y(v)}`).join(" "), fill: "none", stroke: s.color, "stroke-width": 2 }, chart);
      s.pts.forEach(([e, v]) => {
        const c = svg("circle", { cx: x(e), cy: y(v), r: 5, fill: s.color, stroke: "var(--bg-raised)", "stroke-width": 2 }, chart);
        c.addEventListener("mousemove", ev => showTip(ev, `<b>${s.name}</b><br>epoch ${e}: Recall@100 ${v.toFixed(3)}`));
        c.addEventListener("mouseleave", hideTip);
      });
      const [le, lv] = s.pts[s.pts.length - 1];
      const t = svg("text", { x: x(le) + 8, y: y(lv) + (si ? -6 : 14), "font-size": 11.5, "font-weight": 600 }, chart);
      t.textContent = si ? "+ semantic IDs" : "item ids only";
    });
  };

  /* ======================================================================
   * M6.1 Residual k-means in 2-D
   * ==================================================================== */
  W.rkmeans = node => {
    const body = frame(node, "Click", "Residual k-means: coarse code, then finer code");
    let level = 1;
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const K = slider("Codebook size per level", { min: 2, max: 8, step: 1, value: 4 });
    controls.append(K.wrap, seg([["1", "Level 1"], ["2", "Levels 1 + 2"]], "1", k => { level = Number(k); render(); }));
    const S = 260;
    const chart = svg("svg", { viewBox: `${-S} ${-S} ${2 * S} ${2 * S}`, class: "w-svg", role: "img", "aria-label": "Points coloured by level-1 code with reconstructions", style: "max-width:460px;margin:0 auto" });
    const r = readout([["code", "selected item's code"], ["e1", "error after level 1"], ["e2", "error after level 2"], ["share", "distinct 2-level codes"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.textContent = "Colour = level-1 code. Click any point: the arrows show its reconstruction, first the level-1 centroid, then the level-2 centroid of what was left over. In 'Levels 1 + 2' each faint dot is an item's reconstructed position.";
    body.append(controls, chart, r.box, note);

    const rnd = mulberry32(13);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const centers = [[-140, -90], [120, -130], [150, 110], [-110, 140], [10, 10], [-180, 20]];
    const pts = Array.from({ length: 360 }, (_, i) => { const c = centers[i % centers.length]; return [c[0] + 38 * gauss(), c[1] + 38 * gauss()]; });
    let sel = 0;
    const colors = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--ink-2)", "var(--accent-ink)", "var(--warm)", "var(--plum)"];

    function kmeans(X, k) {
      const r2 = mulberry32(7 + k);
      const C = [X[Math.floor(r2() * X.length)].slice()];
      while (C.length < k) {
        const d = X.map(p => Math.min(...C.map(c => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2)));
        let u = r2() * d.reduce((a, b) => a + b, 0), i = 0;
        while ((u -= d[i]) > 0 && i < X.length - 1) i++;
        C.push(X[i].slice());
      }
      let a = [];
      for (let it = 0; it < 25; it++) {
        a = X.map(p => { let b = 0, bd = Infinity; C.forEach((c, j) => { const dd = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2; if (dd < bd) { bd = dd; b = j; } }); return b; });
        C.forEach((c, j) => { const m = X.filter((_, i) => a[i] === j); if (m.length) { c[0] = m.reduce((s, p) => s + p[0], 0) / m.length; c[1] = m.reduce((s, p) => s + p[1], 0) / m.length; } });
      }
      return { C, a };
    }

    function render() {
      const k = K.value;
      const l1 = kmeans(pts, k);
      const res = pts.map((p, i) => [p[0] - l1.C[l1.a[i]][0], p[1] - l1.C[l1.a[i]][1]]);
      const l2 = kmeans(res, k);
      const rec = pts.map((_, i) => [l1.C[l1.a[i]][0] + l2.C[l2.a[i]][0], l1.C[l1.a[i]][1] + l2.C[l2.a[i]][1]]);
      const mse = f => pts.reduce((s, p, i) => s + (p[0] - f(i)[0]) ** 2 + (p[1] - f(i)[1]) ** 2, 0) / pts.length;
      chart.innerHTML = "";
      pts.forEach((p, i) => {
        const c = svg("circle", { cx: p[0], cy: p[1], r: i === sel ? 8 : 5, fill: colors[l1.a[i]], "fill-opacity": i === sel ? 1 : 0.55, stroke: i === sel ? "var(--ink)" : "none", "stroke-width": 2, style: "cursor:pointer" }, chart);
        c.addEventListener("click", () => { sel = i; render(); });
      });
      if (level === 2) rec.forEach(q => svg("circle", { cx: q[0], cy: q[1], r: 2.5, fill: "var(--ink)", "fill-opacity": 0.35 }, chart));
      l1.C.forEach((c, j) => {
        svg("path", { d: `M${c[0] - 9},${c[1]}H${c[0] + 9}M${c[0]},${c[1] - 9}V${c[1] + 9}`, stroke: "var(--ink)", "stroke-width": 3 }, chart);
      });
      const c1 = l1.C[l1.a[sel]], q = rec[sel];
      svg("line", { x1: 0, y1: 0, x2: c1[0], y2: c1[1], stroke: "var(--ink)", "stroke-width": 2, "stroke-dasharray": "5 4" }, chart);
      if (level === 2) svg("line", { x1: c1[0], y1: c1[1], x2: q[0], y2: q[1], stroke: "var(--s2)", "stroke-width": 2.5 }, chart);
      svg("circle", { cx: 0, cy: 0, r: 3, fill: "var(--ink-3)" }, chart);
      const codes = pts.map((_, i) => `${l1.a[i]},${l2.a[i]}`);
      const counts = codes.reduce((m, c) => m.set(c, (m.get(c) || 0) + 1), new Map());
      r.set("code", level === 1 ? `(${l1.a[sel]})` : `(${l1.a[sel]}, ${l2.a[sel]})`);
      r.set("e1", Math.round(mse(i => l1.C[l1.a[i]])));
      r.set("e2", Math.round(mse(i => rec[i])));
      r.set("share", `${counts.size} (~${(pts.length / counts.size).toFixed(0)} items each)`);
    }
    K.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M6.3 Constrained beam search over a code trie
   * ==================================================================== */
  W.beam = node => {
    const body = frame(node, "Step", "Constrained beam search over semantic IDs");
    const L1 = "abcdef", L2 = "123456";
    let seed = 3;
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const width = slider("Beam width", { min: 1, max: 8, step: 1, value: 3 });
    const again = document.createElement("button");
    again.className = "btn";
    again.textContent = "Another user";
    again.addEventListener("click", () => { seed += 1; render(); });
    controls.append(width.wrap, again);
    const grid = document.createElement("div");
    Object.assign(grid.style, { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "14px" });
    const r = readout([["found", "exact top-K items the beam found"], ["evals", "level-2 scores computed"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.textContent = "Each item has a two-level code like c4. Only 20 of the 36 possible codes belong to real items; a prefix with no real items under it can never be chosen. Scores are log-probabilities: log p(code 1) + log p(code 2 | code 1).";
    body.append(controls, grid, r.box, note);

    const valid = new Set();
    const vr = mulberry32(99);
    while (valid.size < 20) valid.add(`${L1[Math.floor(vr() * 6)]}${L2[Math.floor(vr() * 6)]}`);
    const lsm = v => { const m = Math.max(...v); const z = Math.log(v.reduce((a, b) => a + Math.exp(b - m), 0)) + m; return v.map(x => x - z); };

    function col(title, rows) {
      const d = document.createElement("div");
      d.innerHTML = `<div style="font-size:12.5px;font-weight:600;margin-bottom:6px">${title}</div>` + rows.map(([t, v, state]) => {
        const style = state === "kept" ? "background:var(--accent-soft);color:var(--accent-ink);font-weight:600" : state === "invalid" ? "color:var(--ink-3);text-decoration:line-through" : state === "missed" ? "color:var(--bad)" : "color:var(--ink-2)";
        return `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 8px;border-radius:5px;font-family:var(--mono);font-size:12.5px;${style}"><span>${t}</span><span>${v}</span></div>`;
      }).join("");
      return d;
    }

    function render() {
      const rnd = mulberry32(seed * 31);
      const p1 = lsm([...L1].map(() => 2.2 * (rnd() - 0.5) * 2));
      const p2 = Object.fromEntries([...L1].map(a => [a, lsm([...L2].map(() => 2.5 * (rnd() - 0.5) * 2))]));
      const B = width.value;
      const hasChild = a => [...L2].some(b => valid.has(a + b));
      const lvl1 = [...L1].map((a, i) => ({ a, s: p1[i], ok: hasChild(a) })).sort((x, y) => y.s - x.s);
      const beams = lvl1.filter(x => x.ok).slice(0, B);
      const kept = new Set(beams.map(x => x.a));
      const exp = beams.flatMap(x => [...L2].map((b, j) => ({ code: x.a + b, s: x.s + p2[x.a][j] })).filter(e => valid.has(e.code)));
      exp.sort((x, y) => y.s - x.s);
      const found = exp.slice(0, B);
      const exact = [...valid].map(c => ({ code: c, s: p1[L1.indexOf(c[0])] + p2[c[0]][L2.indexOf(c[1])] })).sort((x, y) => y.s - x.s).slice(0, B);
      const foundSet = new Set(found.map(x => x.code));
      grid.innerHTML = "";
      grid.append(
        col("Step 1: first code", lvl1.map(x => [x.a, x.s.toFixed(2), !x.ok ? "invalid" : kept.has(x.a) ? "kept" : ""])),
        col(`Step 2: best ${B} full codes`, found.map(x => [x.code, x.s.toFixed(2), "kept"])),
        col(`Exact top ${B} (all 20 items)`, exact.map(x => [x.code, x.s.toFixed(2), foundSet.has(x.code) ? "kept" : "missed"])),
      );
      r.set("found", `${exact.filter(x => foundSet.has(x.code)).length} / ${B}`);
      r.set("evals", `${beams.length * 6} of 36`);
    }
    width.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M0.4 A/B test sample size and duration
   * ==================================================================== */
  W.sampleSize = node => {
    const body = frame(node, "Calculate", "How long must the A/B test run?");
    let alpha = 0.05, power = 0.8;
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const base = slider("Baseline rate (e.g. CTR)", { min: -2.3, max: -0.3, step: 0.05, value: -1.3, fmt: v => `${+(100 * 10 ** v).toPrecision(2)}%` });
    const mde = slider("Smallest relative lift to detect", { min: 0.5, max: 20, step: 0.5, value: 2, fmt: v => `${v}%` });
    const traffic = slider("Users per arm per day", { min: 3, max: 7, step: 0.1, value: 5, fmt: v => fmtInt(10 ** v) });
    controls.append(base.wrap, mde.wrap, traffic.wrap,
      seg([["0.05", "α = 0.05"], ["0.01", "α = 0.01"]], "0.05", k => { alpha = Number(k); render(); }),
      seg([["0.8", "power 80%"], ["0.9", "power 90%"]], "0.8", k => { power = Number(k); render(); }));
    const W_ = 640, H = 220, L = 60, R = 16, T = 12, B = 40;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Users per arm needed against the minimum detectable lift" });
    const r = readout([["n", "users per arm"], ["days", "test duration"], ["abs", "absolute lift detected"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.textContent = "Two-sided test of two proportions, normal approximation. The curve shows how the sample size grows as the lift you want to detect shrinks: halve the lift and you need four times the users.";
    body.append(controls, chart, r.box, note);
    const Z = { 0.05: 1.96, 0.01: 2.576, 0.8: 0.8416, 0.9: 1.2816 };

    const need = (p, rel) => {
      const d = p * rel, pbar = p * (1 + rel / 2);
      return ((Z[alpha] + Z[power]) ** 2 * 2 * pbar * (1 - pbar)) / (d * d);
    };
    function render() {
      const p = 10 ** base.value, rel = mde.value / 100;
      const n = need(p, rel), days = n / 10 ** traffic.value;
      r.set("n", fmtInt(n));
      r.set("days", days < 1 ? "< 1 day" : days > 365 ? `${(days / 365).toFixed(1)} years` : `${Math.ceil(days)} days`);
      r.set("abs", `${+(100 * p * rel).toPrecision(2)} pp`);
      chart.innerHTML = "";
      const lo = 2, hi = 10;
      const x = m => L + ((W_ - L - R) * (m - 0.5)) / 19.5;
      const y = v => T + ((H - T - B) * (hi - Math.log10(Math.max(v, 10 ** lo)))) / (hi - lo);
      for (let e = lo; e <= hi; e += 2) {
        svg("line", { x1: L, x2: W_ - R, y1: y(10 ** e), y2: y(10 ** e), class: "grid" }, chart);
        const t = svg("text", { x: L - 8, y: y(10 ** e) + 4, "font-size": 11, "text-anchor": "end" }, chart);
        t.textContent = fmtInt(10 ** e);
      }
      for (const m of [1, 5, 10, 15, 20]) {
        const t = svg("text", { x: x(m), y: H - B + 18, "font-size": 11, "text-anchor": "middle" }, chart);
        t.textContent = `${m}%`;
      }
      const xl = svg("text", { x: (W_ + L) / 2, y: H - 6, "font-size": 12, "text-anchor": "middle" }, chart);
      xl.textContent = "relative lift to detect";
      const pts = Array.from({ length: 80 }, (_, k) => 0.5 + (19.5 * k) / 79).map(m => `${x(m)},${y(need(p, m / 100))}`);
      svg("polyline", { points: pts.join(" "), fill: "none", stroke: "var(--s1)", "stroke-width": 2 }, chart);
      svg("circle", { cx: x(mde.value), cy: y(n), r: 6, fill: "var(--s2)", stroke: "var(--bg-raised)", "stroke-width": 2 }, chart);
    }
    for (const s of [base, mde, traffic]) s.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M7.1 IVF approximate nearest neighbour search
   * ==================================================================== */
  W.annIvf = node => {
    const body = frame(node, "Click", "IVF: search only the nearest cells");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const nprobe = slider("Cells probed (nprobe)", { min: 1, max: 16, step: 1, value: 2 });
    controls.append(nprobe.wrap);
    const S = 260;
    const chart = svg("svg", { viewBox: `${-S} ${-S} ${2 * S} ${2 * S}`, class: "w-svg", role: "img", "aria-label": "Items, cell centroids and the query", style: "max-width:460px;margin:0 auto;cursor:crosshair" });
    const r = readout([["recall", "recall@10 vs exact search"], ["scan", "items scanned"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.innerHTML = "Click anywhere to move the query (black). Items are grouped into 16 cells by k-means (crosses are the cell centroids). The search scans only the items in the <i>nprobe</i> cells whose centroids are nearest to the query. Orange: true top-10 found. Red ring: true top-10 missed because its cell wasn't probed.";
    body.append(controls, chart, r.box, note);

    const rnd = mulberry32(17);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const hubs = Array.from({ length: 9 }, () => [(rnd() - 0.5) * 380, (rnd() - 0.5) * 380]);
    const pts = Array.from({ length: 700 }, (_, i) => { const h = hubs[i % hubs.length]; return [h[0] + 55 * gauss(), h[1] + 55 * gauss()]; });
    const C = 16;
    let cent = pts.slice(0, C).map(p => p.slice()), assign = [];
    for (let it = 0; it < 20; it++) {
      assign = pts.map(p => { let b = 0, bd = Infinity; cent.forEach((c, j) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2; if (d < bd) { bd = d; b = j; } }); return b; });
      cent = cent.map((c, j) => { const m = pts.filter((_, i) => assign[i] === j); return m.length ? [m.reduce((s, p) => s + p[0], 0) / m.length, m.reduce((s, p) => s + p[1], 0) / m.length] : c; });
    }
    let q = [30, -20];
    const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

    function render() {
      const exact = [...pts.keys()].sort((a, b) => d2(pts[a], q) - d2(pts[b], q)).slice(0, 10);
      const cells = [...cent.keys()].sort((a, b) => d2(cent[a], q) - d2(cent[b], q)).slice(0, nprobe.value);
      const cellSet = new Set(cells);
      const scanned = [...pts.keys()].filter(i => cellSet.has(assign[i]));
      const found = new Set(scanned.sort((a, b) => d2(pts[a], q) - d2(pts[b], q)).slice(0, 10));
      const truth = new Set(exact);
      chart.innerHTML = "";
      pts.forEach((p, i) => {
        const inScan = cellSet.has(assign[i]);
        const isFound = found.has(i) && truth.has(i), missed = truth.has(i) && !found.has(i);
        svg("circle", {
          cx: p[0], cy: p[1], r: isFound || missed ? 6 : 3.5,
          fill: isFound ? "var(--s2)" : inScan ? "var(--s1)" : "var(--ink-3)", "fill-opacity": isFound ? 1 : inScan ? 0.65 : 0.25,
          stroke: missed ? "var(--bad)" : "none", "stroke-width": 2.5,
        }, chart);
      });
      cent.forEach(c => svg("path", { d: `M${c[0] - 6},${c[1]}H${c[0] + 6}M${c[0]},${c[1] - 6}V${c[1] + 6}`, stroke: "var(--ink-2)", "stroke-width": 2 }, chart));
      svg("circle", { cx: q[0], cy: q[1], r: 8, fill: "var(--ink)", stroke: "var(--bg-raised)", "stroke-width": 3 }, chart);
      r.set("recall", `${exact.filter(i => found.has(i)).length} / 10`);
      r.set("scan", `${scanned.length} of ${pts.length} (${Math.round((100 * scanned.length) / pts.length)}%)`);
    }
    chart.addEventListener("click", e => {
      const pt = chart.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(chart.getScreenCTM().inverse());
      q = [p.x, p.y]; render();
    });
    nprobe.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M7.2 Embedding table memory planner
   * ==================================================================== */
  W.memoryPlanner = node => {
    const body = frame(node, "Calculate", "How big is the embedding table?");
    let bytes = 4, optSlots = 2;
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const rows = slider("Rows (ids)", { min: 5, max: 10, step: 0.1, value: 8, fmt: v => fmtInt(10 ** v) });
    const dim = slider("Embedding dim", { min: 4, max: 8, step: 1, value: 6, fmt: v => 2 ** v });
    controls.append(rows.wrap, dim.wrap,
      seg([["4", "serve fp32"], ["2", "fp16"], ["1", "int8"]], "4", k => { bytes = Number(k); render(); }),
      seg([["0", "SGD"], ["1", "Adagrad"], ["2", "Adam"]], "2", k => { optSlots = Number(k); render(); }));
    const r = readout([["serve", "serving table"], ["train", "training (fp32 + optimizer state)"], ["gpus", "80 GB GPUs just to hold it in training"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.textContent = "Training keeps fp32 weights plus optimizer state per parameter: Adagrad one accumulator, Adam two moments. Gradients are sparse (only rows in the batch) and ignored here. Activations, other features and the dense network are extra.";
    body.append(controls, r.box, note);
    function render() {
      const p = 10 ** rows.value * 2 ** dim.value;
      r.set("serve", fmtBytes(p * bytes));
      const train = p * 4 * (1 + optSlots);
      r.set("train", fmtBytes(train));
      r.set("gpus", `${Math.max(1, Math.ceil(train / 80e9))}`);
    }
    for (const s of [rows, dim]) s.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M8.1 Maximal marginal relevance reranking
   * ==================================================================== */
  W.mmr = node => {
    const body = frame(node, "Slide", "Reranking a slate with MMR");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const lam = slider("λ: relevance (1) ↔ diversity (0)", { min: 0, max: 1, step: 0.05, value: 1, fmt: v => v.toFixed(2) });
    controls.append(lam.wrap);
    const S = 240;
    const chart = svg("svg", { viewBox: `${-S} ${-S} ${2 * S} ${2 * S}`, class: "w-svg", role: "img", "aria-label": "Candidates in a style space with the selected slate numbered", style: "max-width:440px;margin:0 auto" });
    const legend = document.createElement("div");
    legend.className = "widget-note";
    legend.innerHTML = "Colour = genre cluster, size = relevance score. Numbers show the slate order (8 slots).";
    const r = readout([["rel", "slate relevance vs top-8"], ["genres", "genres in slate"], ["spread", "mean pairwise distance"]]);
    body.append(controls, chart, legend, r.box);

    const rnd = mulberry32(8);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const hubs = [[-110, -90, 1.0], [120, -80, 0.7], [100, 120, 0.55], [-120, 110, 0.5]];
    const colors = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)"];
    const items = Array.from({ length: 32 }, (_, i) => {
      const g = i % 4, h = hubs[g];
      return { x: h[0] + 40 * gauss(), y: h[1] + 40 * gauss(), g, rel: Math.max(0.05, h[2] * (0.55 + 0.45 * rnd())) };
    });
    const sim = (a, b) => Math.exp(-((a.x - b.x) ** 2 + (a.y - b.y) ** 2) / (2 * 90 ** 2));

    function render() {
      const l = lam.value, chosen = [];
      while (chosen.length < 8) {
        let best = -1, bs = -Infinity;
        items.forEach((it, i) => {
          if (chosen.includes(i)) return;
          const red = chosen.length ? Math.max(...chosen.map(j => sim(it, items[j]))) : 0;
          const s = l * it.rel - (1 - l) * red;
          if (s > bs) { bs = s; best = i; }
        });
        chosen.push(best);
      }
      chart.innerHTML = "";
      items.forEach((it, i) => {
        const k = chosen.indexOf(i);
        svg("circle", { cx: it.x, cy: it.y, r: 5 + 12 * it.rel, fill: colors[it.g], "fill-opacity": k >= 0 ? 1 : 0.3, stroke: k >= 0 ? "var(--ink)" : "none", "stroke-width": 2 }, chart);
        if (k >= 0) {
          const t = svg("text", { x: it.x, y: it.y + 4, "font-size": 12, "text-anchor": "middle", "font-weight": 700, style: "fill:var(--bg-raised);pointer-events:none" }, chart);
          t.textContent = k + 1;
        }
      });
      const topRel = [...items].sort((a, b) => b.rel - a.rel).slice(0, 8).reduce((s, it) => s + it.rel, 0);
      const rel = chosen.reduce((s, i) => s + items[i].rel, 0);
      let dist = 0, pairs = 0;
      for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) { dist += Math.hypot(items[chosen[a]].x - items[chosen[b]].x, items[chosen[a]].y - items[chosen[b]].y); pairs++; }
      r.set("rel", `${Math.round((100 * rel) / topRel)}%`);
      r.set("genres", `${new Set(chosen.map(i => items[i].g)).size} of 4`);
      r.set("spread", Math.round(dist / pairs));
    }
    lam.input.addEventListener("input", render);
    render();
  };

  /* ======================================================================
   * M8.2 Bandits: greedy vs epsilon-greedy vs Thompson sampling
   * ==================================================================== */
  W.bandit = node => {
    const body = frame(node, "Simulate", "Exploration: three policies, six items");
    let seed = 1;
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const eps = slider("ε for ε-greedy", { min: 0.01, max: 0.3, step: 0.01, value: 0.1, fmt: v => v.toFixed(2) });
    const again = document.createElement("button");
    again.className = "btn";
    again.textContent = "Run again";
    again.addEventListener("click", () => { seed += 1; render(); });
    controls.append(eps.wrap, again);
    const W_ = 640, H = 240, L = 50, R = 110, T = 12, B = 40;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Cumulative regret over time for three policies" });
    const legend = document.createElement("div");
    legend.className = "widget-note";
    legend.innerHTML = `<span style="color:var(--s2)">━</span> greedy &nbsp; <span style="color:var(--s4)">━</span> ε-greedy &nbsp; <span style="color:var(--s1)">━</span> Thompson sampling. Lower is better. Averaged over 30 runs.`;
    const r = readout([["g", "greedy: shows the best item"], ["e", "ε-greedy: shows the best item"], ["t", "Thompson: shows the best item"]]);
    body.append(controls, chart, legend, r.box);

    const P = [0.04, 0.05, 0.03, 0.06, 0.045, 0.09];   // item 6 is best but unknown at the start
    const T_ = 4000, RUNS = 30, best = Math.max(...P);
    function betaSample(a, b, rng) {
      const gam = k => { let x = 0; for (let i = 0; i < k; i++) x -= Math.log(rng() + 1e-12); return x; };
      // Integer shape parameters: a Gamma(k) is a sum of k exponentials. Fall back to the mean for large counts.
      if (a + b > 400) { const m = a / (a + b), sd = Math.sqrt((m * (1 - m)) / (a + b + 1)); return m + sd * Math.sqrt(-2 * Math.log(rng() + 1e-12)) * Math.cos(2 * Math.PI * rng()); }
      const x = gam(a), y = gam(b); return x / (x + y);
    }
    function simulate(policy, rng) {
      const n = new Array(P.length).fill(0), s = new Array(P.length).fill(0);
      const regret = new Float64Array(T_);
      let cum = 0, bestPulls = 0;
      for (let t = 0; t < T_; t++) {
        let a;
        if (t < P.length) a = t;
        else if (policy === "thompson") { let bv = -1; for (let i = 0; i < P.length; i++) { const v = betaSample(1 + s[i], 1 + n[i] - s[i], rng); if (v > bv) { bv = v; a = i; } } }
        else if (policy === "eps" && rng() < eps.value) a = Math.floor(rng() * P.length);
        else { let bv = -1; for (let i = 0; i < P.length; i++) { const v = s[i] / n[i]; if (v > bv) { bv = v; a = i; } } }
        n[a]++; if (rng() < P[a]) s[a]++;
        cum += best - P[a]; regret[t] = cum;
        if (P[a] === best) bestPulls++;
      }
      return { regret, share: bestPulls / T_ };
    }
    function render() {
      const out = {};
      for (const pol of ["greedy", "eps", "thompson"]) {
        const avg = new Float64Array(T_); let share = 0;
        for (let k = 0; k < RUNS; k++) {
          const res = simulate(pol, mulberry32(seed * 1000 + k));
          for (let t = 0; t < T_; t++) avg[t] += res.regret[t] / RUNS;
          share += res.share / RUNS;
        }
        out[pol] = { avg, share };
      }
      const maxR = Math.max(...Object.values(out).map(o => o.avg[T_ - 1]));
      const x = t => L + ((W_ - L - R) * t) / T_;
      const y = v => T + (H - T - B) * (1 - v / maxR);
      chart.innerHTML = "";
      for (const v of [0, maxR / 2, maxR]) {
        svg("line", { x1: L, x2: W_ - R, y1: y(v), y2: y(v), class: v ? "grid" : "axis" }, chart);
        const t = svg("text", { x: L - 8, y: y(v) + 4, "font-size": 11, "text-anchor": "end" }, chart);
        t.textContent = v.toFixed(0);
      }
      for (const tt of [0, 1000, 2000, 3000, 4000]) {
        const t = svg("text", { x: x(tt), y: H - B + 18, "font-size": 11, "text-anchor": "middle" }, chart);
        t.textContent = fmtInt(tt);
      }
      const xl = svg("text", { x: (W_ - R + L) / 2, y: H - 6, "font-size": 12, "text-anchor": "middle" }, chart);
      xl.textContent = "impressions (lost clicks on the y axis)";
      const cols = { greedy: "var(--s2)", eps: "var(--s4)", thompson: "var(--s1)" };
      const names = { greedy: "greedy", eps: "ε-greedy", thompson: "Thompson" };
      for (const pol of Object.keys(out)) {
        const pts = []; for (let t = 0; t < T_; t += 40) pts.push(`${x(t)},${y(out[pol].avg[t])}`);
        svg("polyline", { points: pts.join(" "), fill: "none", stroke: cols[pol], "stroke-width": 2 }, chart);
        const lt = svg("text", { x: x(T_) + 6, y: y(out[pol].avg[T_ - 1]) + 4, "font-size": 11.5, "font-weight": 600 }, chart);
        lt.textContent = names[pol];
      }
      r.set("g", `${Math.round(100 * out.greedy.share)}% of the time`);
      r.set("e", `${Math.round(100 * out.eps.share)}% of the time`);
      r.set("t", `${Math.round(100 * out.thompson.share)}% of the time`);
    }
    eps.input.addEventListener("change", render);
    render();
  };

  /* ======================================================================
   * M8.3 Feedback loop: a greedy recommender trains on its own exposure
   * ==================================================================== */
  W.feedbackLoop = node => {
    const body = frame(node, "Simulate", "A recommender that learns only from what it shows");
    const controls = document.createElement("div");
    controls.className = "w-controls";
    const eps = slider("Exploration slots in the top 10", { min: 0, max: 4, step: 1, value: 0 });
    controls.append(eps.wrap);
    const W_ = 640, H = 220, L = 50, R = 16, T = 12, B = 40;
    const chart = svg("svg", { viewBox: `0 0 ${W_} ${H}`, class: "w-svg", role: "img", "aria-label": "Average true quality of the shown slate per round" });
    const legend = document.createElement("div");
    legend.className = "widget-note";
    legend.innerHTML = `<span style="color:var(--s1)">━</span> true CTR of what the system shows &nbsp; <span style="color:var(--ink-3)">┄</span> best possible slate`;
    const r = readout([["found", "true top-10 items in the final slate"], ["ever", "items ever shown"], ["ctr", "slate CTR in the last round"]]);
    const note = document.createElement("p");
    note.className = "widget-note";
    note.textContent = "200 items. 20 start with history (popular yesterday); the rest have none and get a cautious prior estimate. Each round the system shows its 10 best estimates (minus exploration slots, filled at random) and learns only from those impressions. Averaged over 20 runs.";
    body.append(controls, chart, r.box, note);

    const N = 200, K = 10, ROUNDS = 60, IMPS = 200, RUNS = 20, PRIOR_N = 50, PRIOR_MEAN = 0.02;
    function run(e, rng) {
      const q = Array.from({ length: N }, (_, i) => (i < 20 ? 0.035 + 0.01 * rng() : i % 17 === 0 ? 0.07 + 0.03 * rng() : 0.01 + 0.04 * rng()));
      const imp = q.map((_, i) => (i < 20 ? 2000 : 0)), clk = q.map((v, i) => (i < 20 ? Math.round(2000 * v) : 0));
      const est = () => q.map((_, i) => (clk[i] + PRIOR_MEAN * PRIOR_N) / (imp[i] + PRIOR_N));
      const oracle = [...q].sort((a, b) => b - a).slice(0, K).reduce((s, v) => s + v, 0) / K;
      const curve = [], ever = new Set();
      let slate = [];
      for (let t = 0; t < ROUNDS; t++) {
        const s = est();
        const ranked = [...q.keys()].sort((a, b) => s[b] - s[a]);
        slate = ranked.slice(0, K - e);
        while (slate.length < K) { const c = Math.floor(rng() * N); if (!slate.includes(c)) slate.push(c); }
        for (const i of slate) {
          ever.add(i);
          let c = 0; for (let k = 0; k < IMPS; k++) if (rng() < q[i]) c++;
          imp[i] += IMPS; clk[i] += c;
        }
        curve.push(slate.reduce((acc, i) => acc + q[i], 0) / K);
      }
      const s = est();
      const final = [...q.keys()].sort((a, b) => s[b] - s[a]).slice(0, K);
      const topTrue = new Set([...q.keys()].sort((a, b) => q[b] - q[a]).slice(0, K));
      return { curve, oracle, found: final.filter(i => topTrue.has(i)).length, ever: ever.size };
    }
    function render() {
      const curve = new Array(ROUNDS).fill(0); let oracle = 0, found = 0, ever = 0;
      for (let k = 0; k < RUNS; k++) {
        const res = run(eps.value, mulberry32(500 + k));
        res.curve.forEach((v, t) => (curve[t] += v / RUNS));
        oracle += res.oracle / RUNS; found += res.found / RUNS; ever += res.ever / RUNS;
      }
      const x = t => L + ((W_ - L - R) * t) / (ROUNDS - 1);
      const y = v => T + (H - T - B) * (1 - v / 0.1);
      chart.innerHTML = "";
      for (const v of [0, 0.025, 0.05, 0.075, 0.1]) {
        svg("line", { x1: L, x2: W_ - R, y1: y(v), y2: y(v), class: v ? "grid" : "axis" }, chart);
        const t = svg("text", { x: L - 8, y: y(v) + 4, "font-size": 11, "text-anchor": "end" }, chart);
        t.textContent = `${(v * 100).toFixed(1)}%`;
      }
      const xl = svg("text", { x: (W_ + L) / 2, y: H - 6, "font-size": 12, "text-anchor": "middle" }, chart);
      xl.textContent = "round";
      for (const t of [0, 20, 40, 59]) {
        const tt = svg("text", { x: x(t), y: H - B + 18, "font-size": 11, "text-anchor": "middle" }, chart);
        tt.textContent = t + 1;
      }
      svg("line", { x1: L, x2: W_ - R, y1: y(oracle), y2: y(oracle), stroke: "var(--ink-3)", "stroke-dasharray": "4 4" }, chart);
      svg("polyline", { points: curve.map((v, t) => `${x(t)},${y(v)}`).join(" "), fill: "none", stroke: "var(--s1)", "stroke-width": 2 }, chart);
      r.set("found", `${found.toFixed(1)} / 10`);
      r.set("ever", `${Math.round(ever)} of ${N}`);
      r.set("ctr", `${(100 * curve[ROUNDS - 1]).toFixed(2)}%`);
    }
    eps.input.addEventListener("input", render);
    render();
  };
})();
