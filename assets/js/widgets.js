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
})();
