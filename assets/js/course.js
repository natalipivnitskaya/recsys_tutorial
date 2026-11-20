/* Course shell: the curriculum manifest, page chrome, progress, quizzes, code blocks and widget mounting.
 * Every page is plain HTML with <body data-root="…" data-page="…"> and one <article class="page">.
 * This script wraps the article in the top bar + sidebar and wires up the interactive parts. */

const YAMBDA_REPO = "https://github.com/natalipivnitskaya/yambda-recsys";

const COURSE = [
  {
    id: "m0", num: "M0", title: "Foundations",
    blurb: "The recommendation funnel, the data recommenders learn from, and how to tell whether a model is any good before it reaches users.",
    lessons: [
      { id: "m0-1", title: "Anatomy of a recommender", file: "m0-1-funnel.html", minutes: 12,
        summary: "Why every large system is a funnel: candidate generation, ranking, reranking, and the budget each stage gets." },
      { id: "m0-2", title: "Feedback, data and splits", file: "m0-2-data.html", minutes: 14,
        summary: "Implicit vs explicit feedback, what a positive is, and why the split must follow time." },
      { id: "m0-3", title: "Offline evaluation", file: "m0-3-metrics.html", minutes: 16,
        summary: "HitRate, Recall, nDCG, coverage and pairwise accuracy: what each measures and what it hides." },
      { id: "m0-4", title: "Online experiments", file: "m0-4-experiments.html", minutes: 15,
        summary: "A/B tests, power and sample size, novelty effects, interleaving and long-term holdouts." },
    ],
  },
  {
    id: "m1", num: "M1", title: "Classic candidate generation",
    blurb: "Heuristics and factorisation that still win surprisingly often, and are the baselines every neural model must beat.",
    lessons: [
      { id: "m1-1", title: "Popularity and heuristic baselines", file: "m1-1-baselines.html", minutes: 10,
        summary: "TopPop, trending, 'more from this artist'. Cheap, strong, and the first line of every leaderboard." },
      { id: "m1-2", title: "Item-to-item collaborative filtering", file: "m1-2-item-cf.html", minutes: 15,
        summary: "Co-occurrence, cosine over the user-item matrix, TF-IDF weighting and time-decayed aggregation." },
      { id: "m1-3", title: "Matrix factorisation and ALS", file: "m1-3-als.html", minutes: 18,
        summary: "Implicit-feedback MF, confidence weights, alternating least squares and its popularity bias." },
      { id: "m1-4", title: "Item2Vec and content similarity", file: "m1-4-item2vec.html", minutes: 12,
        summary: "word2vec over sessions, and why sounding alike is not the same as being liked by the same people." },
    ],
  },
  {
    id: "m2", num: "M2", title: "Two-tower retrieval",
    blurb: "The workhorse of modern candidate generation: one encoder for users, one for items, a dot product, and a loss that decides almost everything.",
    lessons: [
      { id: "m2-1", title: "Retrieval as extreme classification", file: "m2-1-classification.html", minutes: 14,
        summary: "Next-item prediction as a softmax over the whole catalog, and why that softmax is the problem." },
      { id: "m2-2", title: "The two-tower model", file: "m2-2-two-tower.html", minutes: 15,
        summary: "Separable scoring, shared embeddings, user towers from bag-of-items to sequences, and ANN serving." },
      { id: "m2-3", title: "Loss functions", file: "m2-3-losses.html", minutes: 16,
        summary: "Pointwise BCE, pairwise BPR and listwise sampled softmax: what each optimises and how they compare." },
      { id: "m2-4", title: "Negatives and popularity bias", file: "m2-4-negatives.html", minutes: 15,
        summary: "Uniform, in-batch and mixed negatives, and the hidden popularity penalty of in-batch sampling." },
      { id: "m2-5", title: "logQ correction", file: "m2-5-logq.html", minutes: 16,
        summary: "Why subtracting log q(i) undoes the sampling bias, and how to estimate q in a streaming system." },
    ],
  },
  {
    id: "m3", num: "M3", title: "Ranking and feature interactions",
    blurb: "Scoring a few hundred candidates with every feature you have: encodings, crosses, and the architectures built around them.",
    lessons: [
      { id: "m3-1", title: "The ranking problem", file: "m3-1-ranking.html", minutes: 12, summary: "Pointwise CTR models, labels, calibration, and what a ranker sees that retrieval cannot." },
      { id: "m3-2", title: "Features: counters, ids and encodings", file: "m3-2-features.html", minutes: 16, summary: "Lagged counters, leakage, piecewise-linear encoding of numbers, hashing and multihash embeddings." },
      { id: "m3-3", title: "Wide & Deep, FM and DeepFM", file: "m3-3-wide-deep-fm.html", minutes: 15, summary: "Memorisation vs generalisation and explicit second-order interactions." },
      { id: "m3-4", title: "DCN and DCN-v2", file: "m3-4-dcn.html", minutes: 15, summary: "Cross layers, low-rank and mixture-of-experts crosses, and when they help." },
      { id: "m3-5", title: "DLRM, AutoInt, FinalMLP, MaskNet", file: "m3-5-zoo.html", minutes: 18, summary: "A tour of the interaction zoo and a practical guide to choosing." },
      { id: "m3-6", title: "Gradient boosting as a ranker", file: "m3-6-gbdt.html", minutes: 10, summary: "Where CatBoost and LightGBM still win, and how to combine them with neural models." },
    ],
  },
  {
    id: "m4", num: "M4", title: "Multi-task learning",
    blurb: "Clicks, plays, likes and purchases at once, with shared models that don't let one task drown the others.",
    lessons: [
      { id: "m4-1", title: "Shared bottoms, MMoE and PLE", file: "m4-1-mmoe.html", minutes: 15, summary: "Hard sharing, gated experts and progressive layered extraction." },
      { id: "m4-2", title: "ESMM and conditional targets", file: "m4-2-esmm.html", minutes: 12, summary: "Modelling conversion over the entire impression space." },
      { id: "m4-3", title: "Balancing losses", file: "m4-3-balancing.html", minutes: 15, summary: "Uncertainty weighting, GradNorm, PCGrad, and why fixed weights often suffice." },
      { id: "m4-4", title: "Combining heads into one score", file: "m4-4-combining.html", minutes: 12, summary: "Value models, calibration and rank fusion, and why naive log-prob sums fail." },
    ],
  },
  {
    id: "m5", num: "M5", title: "Sequential recommenders",
    blurb: "Reading the user's history in order: from GRU4Rec to SASRec, BERT4Rec and HSTU.",
    lessons: [
      { id: "m5-1", title: "Why order matters", file: "m5-1-order.html", minutes: 10, summary: "Sessions, intents, and what a bag of items throws away." },
      { id: "m5-2", title: "SASRec: causal self-attention", file: "m5-2-sasrec.html", minutes: 18, summary: "Causal masks, training at every position, and sampled softmax over sequences." },
      { id: "m5-3", title: "BERT4Rec and the cloze objective", file: "m5-3-bert4rec.html", minutes: 12, summary: "Bidirectional encoders, masking, and the replicability debate." },
      { id: "m5-4", title: "HSTU and scaling laws", file: "m5-4-hstu.html", minutes: 15, summary: "Generative recommenders at industrial scale." },
    ],
  },
  {
    id: "m6", num: "M6", title: "Semantic IDs and generative retrieval",
    blurb: "Describing each item with a short code, and generating recommendations token by token.",
    lessons: [
      { id: "m6-1", title: "Semantic IDs: RQ-VAE and residual k-means", file: "m6-1-semantic-ids.html", minutes: 15, summary: "Coarse-to-fine codes from content or collaborative embeddings." },
      { id: "m6-2", title: "Codes as shared embeddings", file: "m6-2-sid-embeddings.html", minutes: 12, summary: "Parameter sharing across similar items and cold start." },
      { id: "m6-3", title: "Generative retrieval (TIGER)", file: "m6-3-generative.html", minutes: 16, summary: "Decoding item codes with constrained beam search." },
    ],
  },
  {
    id: "m7", num: "M7", title: "Serving and infrastructure",
    blurb: "Embedding tables that don't fit in memory, approximate nearest neighbours, and latency budgets.",
    lessons: [
      { id: "m7-1", title: "Approximate nearest neighbour search", file: "m7-1-ann.html", minutes: 15, summary: "IVF, HNSW, product quantisation, and recall/latency trade-offs." },
      { id: "m7-2", title: "Embedding tables at scale", file: "m7-2-embedding-tables.html", minutes: 15, summary: "Memory arithmetic, hashing, quantisation, sharding and sparse optimisers." },
      { id: "m7-3", title: "Feature stores and training/serving skew", file: "m7-3-feature-store.html", minutes: 12, summary: "One definition of every feature, point-in-time correctness, logging served features." },
    ],
  },
  {
    id: "m8", num: "M8", title: "Beyond accuracy",
    blurb: "Reranking for diversity and freshness, exploration, and the feedback loops a recommender creates.",
    lessons: [
      { id: "m8-1", title: "Diversity and reranking", file: "m8-1-diversity.html", minutes: 14, summary: "MMR, DPP, business rules and slate constraints." },
      { id: "m8-2", title: "Exploration and bandits", file: "m8-2-exploration.html", minutes: 15, summary: "Epsilon-greedy, Thompson sampling and boosting new items." },
      { id: "m8-3", title: "Bias and feedback loops", file: "m8-3-feedback-loops.html", minutes: 14, summary: "Position bias, exposure bias, and off-policy evaluation." },
    ],
  },
  {
    id: "m9", num: "M9", title: "System design",
    blurb: "Putting it all together: designing a recommender end to end, the way interviews and real projects demand.",
    lessons: [
      { id: "m9-1", title: "A design template", file: "m9-1-template.html", minutes: 15, summary: "Requirements, metrics, data, features, models, serving, monitoring, in that order." },
      { id: "m9-2", title: "Case studies by domain", file: "m9-2-case-studies.html", minutes: 25, summary: "Music, short video, e-commerce, ads, people you may know." },
    ],
  },
];

/* ---------- small helpers ---------- */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const el = (tag, attrs = {}, html = "") => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (html) node.innerHTML = html;
  return node;
};

const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: progress just isn't saved */ }
  },
};

const allLessons = COURSE.flatMap(m => m.lessons.map(l => ({ ...l, module: m })));
const readyLessons = allLessons.filter(l => l.file);
const completed = new Set(store.get("recsys.completed", []));
const saveCompleted = () => store.set("recsys.completed", [...completed]);

const root = document.body.dataset.root || "./";
let pageId = document.body.dataset.page || "";
const href = file => `${root}lessons/${file}`;
const moduleHref = m => `${root}lessons/module.html?m=${m.id}`;

/* ---------- theme ---------- */

const ICONS = {
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
};

function currentTheme() {
  const explicit = document.documentElement.dataset.theme;
  if (explicit) return explicit;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/* ---------- chrome ---------- */

function buildTopbar() {
  const bar = el("header", { class: "topbar" });
  bar.innerHTML = `
    <button class="icon-btn menu-btn" aria-label="Open course menu">${ICONS.menu}</button>
    <a class="brand" href="${root}index.html">
      <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
        <path d="M3 5h26l-9 11v9l-8 4V16z" fill="var(--accent)" opacity=".18"/>
        <path d="M3 5h26l-9 11v9l-8 4V16z" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
      </svg>
      <span>Recommender Systems <small>from first principles</small></span>
    </a>
    <div class="topbar-spacer"></div>
    <div class="progress-pill" title="Lessons you've marked complete">
      <div class="progress-track"><div class="progress-fill"></div></div>
      <span class="progress-text"></span>
    </div>
    <button class="icon-btn theme-btn" aria-label="Toggle dark mode"></button>`;

  const themeBtn = $(".theme-btn", bar);
  const paintTheme = () => { themeBtn.innerHTML = currentTheme() === "dark" ? ICONS.sun : ICONS.moon; };
  paintTheme();
  themeBtn.addEventListener("click", () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    store.set("recsys.theme", next);
    paintTheme();
    document.dispatchEvent(new CustomEvent("themechange"));
  });
  $(".menu-btn", bar).addEventListener("click", () => document.body.classList.toggle("nav-open"));
  return bar;
}

function updateProgress() {
  const done = readyLessons.filter(l => completed.has(l.id)).length;
  const fill = $(".progress-fill");
  if (fill) fill.style.width = `${(100 * done / Math.max(readyLessons.length, 1)).toFixed(1)}%`;
  const text = $(".progress-text");
  if (text) text.textContent = `${done} / ${readyLessons.length} lessons`;
  for (const lesson of readyLessons) {
    const item = $(`.nav-lessons [data-id="${lesson.id}"]`);
    if (item) item.classList.toggle("done", completed.has(lesson.id));
  }
  for (const m of COURSE) {
    const count = $(`[data-module-count="${m.id}"]`);
    const ready = m.lessons.filter(l => l.file);
    if (count) count.textContent = ready.length ? `${ready.filter(l => completed.has(l.id)).length}/${ready.length}` : "soon";
  }
}

function buildSidebar() {
  const nav = el("nav", { class: "sidebar", "aria-label": "Course contents" });
  const currentModule = pageId.split("-")[0];
  for (const m of COURSE) {
    const details = el("details", { class: "nav-module" });
    if (m.id === currentModule || (!pageId && m.id === "m0")) details.open = true;
    details.innerHTML = `<summary><span class="nav-num">${m.num}</span><span>${m.title}</span><span class="nav-count" data-module-count="${m.id}"></span></summary>`;
    const list = el("ul", { class: "nav-lessons" });
    list.appendChild(el("li", {}, `<a class="nav-overview" href="${moduleHref(m)}"${pageId === m.id ? ' aria-current="page"' : ""}>Module overview</a>`));
    for (const l of m.lessons) {
      const li = el("li");
      if (l.file) {
        li.innerHTML = `<a data-id="${l.id}" href="${href(l.file)}"${l.id === pageId ? ' aria-current="page"' : ""}><i class="nav-dot"></i>${l.title}</a>`;
      } else {
        li.innerHTML = `<span class="planned" title="Coming soon"><i class="nav-dot"></i>${l.title}</span>`;
      }
      list.appendChild(li);
    }
    details.appendChild(list);
    nav.appendChild(details);
  }
  return nav;
}

function buildLessonHeader(lesson) {
  const kicker = el("div", { class: "lesson-kicker" });
  const index = lesson.module.lessons.indexOf(lesson.module.lessons.find(l => l.id === lesson.id)) + 1;
  kicker.innerHTML = `<span class="tag">${lesson.module.num}.${index}</span><a href="${moduleHref(lesson.module)}">${lesson.module.title}</a><span class="time">${lesson.minutes} min</span>`;
  return kicker;
}

function buildLessonFooter(lesson) {
  const foot = el("footer", { class: "lesson-foot" });
  const i = readyLessons.findIndex(l => l.id === lesson.id);
  const prev = readyLessons[i - 1];
  const next = readyLessons[i + 1];
  foot.innerHTML = `
    <div class="complete-row"><button class="btn complete-btn">Mark lesson complete</button></div>
    <nav class="pager">
      ${prev ? `<a class="prev" href="${href(prev.file)}"><small>← Previous</small>${prev.title}</a>` : "<span></span>"}
      ${next ? `<a class="next" href="${href(next.file)}"><small>Next →</small>${next.title}</a>` : ""}
    </nav>`;
  const btn = $(".complete-btn", foot);
  const paint = () => {
    const done = completed.has(lesson.id);
    btn.setAttribute("aria-pressed", String(done));
    btn.textContent = done ? "Completed" : "Mark lesson complete";
    btn.classList.toggle("primary", !done);
  };
  btn.addEventListener("click", () => {
    completed.has(lesson.id) ? completed.delete(lesson.id) : completed.add(lesson.id);
    saveCompleted(); paint(); updateProgress();
  });
  paint();
  return foot;
}

/* ---------- content enhancements ---------- */

function enhanceCode() {
  for (const block of $$(".code")) {
    const code = $("code", block);
    const head = el("div", { class: "code-head" });
    const label = block.dataset.src
      ? (block.dataset.href ? `<a href="${block.dataset.href.replace("$REPO", YAMBDA_REPO)}" target="_blank" rel="noopener">${block.dataset.src}</a>` : `<span>${block.dataset.src}</span>`)
      : `<span>${(code.className.match(/language-(\w+)/) || [, "code"])[1]}</span>`;
    head.innerHTML = `${label}<button class="copy-btn">Copy</button>`;
    $(".copy-btn", head).addEventListener("click", async e => {
      try { await navigator.clipboard.writeText(code.textContent); e.target.textContent = "Copied"; }
      catch { e.target.textContent = "Select & copy"; }
      setTimeout(() => (e.target.textContent = "Copy"), 1400);
    });
    block.prepend(head);
    if (window.hljs) window.hljs.highlightElement(code);
  }
  for (const link of $$('a[href^="$REPO"]')) link.href = link.getAttribute("href").replace("$REPO", YAMBDA_REPO);
  for (const t of $$(".prose table")) {
    if (t.parentElement.classList.contains("table-wrap")) continue;
    const wrap = el("div", { class: "table-wrap" });
    t.replaceWith(wrap); wrap.appendChild(t);
  }
}

function enhanceQuizzes() {
  for (const check of $$(".check")) {
    const questions = $$(".quiz-q", check);
    if (!questions.length) continue;
    const score = el("div", { class: "quiz-score" });
    check.appendChild(score);
    const refresh = () => {
      const answered = questions.filter(q => q.classList.contains("answered"));
      const right = answered.filter(q => q.dataset.correct === "true").length;
      score.textContent = answered.length ? `Score: ${right} / ${questions.length}${answered.length < questions.length ? ` (${questions.length - answered.length} left)` : ""}` : "";
    };
    for (const q of questions) {
      const answer = Number(q.dataset.answer);
      const opts = $$(".quiz-opt", q);
      opts.forEach((opt, i) => opt.addEventListener("click", () => {
        if (q.classList.contains("answered")) return;
        q.classList.add("answered");
        q.dataset.correct = String(i === answer);
        opts.forEach((o, j) => { o.disabled = true; if (j === answer) o.classList.add("right"); });
        if (i !== answer) opt.classList.add("wrong");
        refresh();
      }));
    }
  }
}

function renderMath() {
  if (!window.renderMathInElement) return;
  window.renderMathInElement(document.body, {
    delimiters: [{ left: "$$", right: "$$", display: true }, { left: "\\(", right: "\\)", display: false }],
    ignoredClasses: ["code", "widget"],
    throwOnError: false,
  });
}

function mountWidgets() {
  for (const node of $$("[data-widget]")) {
    const factory = (window.Widgets || {})[node.dataset.widget];
    if (factory) {
      try { factory(node); } catch (err) { node.innerHTML = `<p class="widget-note">This widget failed to load: ${err.message}</p>`; console.error(err); }
    }
  }
}

/* ---------- module overview page ---------- */

function renderModulePage(article) {
  const id = new URLSearchParams(location.search).get("m") || "m0";
  const m = COURSE.find(x => x.id === id) || COURSE[0];
  document.body.dataset.page = m.id;
  pageId = m.id;
  document.title = `${m.num} · ${m.title} · Recommender Systems`;
  const items = m.lessons.map((l, i) => l.file
    ? `<li style="border-style:solid"><a href="${href(l.file)}"><b><span class="l-num">${m.num}.${i + 1}</span>${l.title}</b></a><span>${l.summary}</span></li>`
    : `<li><b><span class="l-num">${m.num}.${i + 1}</span>${l.title} <span class="badge soon" style="display:inline-block;margin-left:6px">coming soon</span></b><span>${l.summary}</span></li>`
  ).join("");
  article.innerHTML = `
    <div class="lesson-kicker"><span class="tag">${m.num}</span><span>Module overview</span></div>
    <h1>${m.title}</h1>
    <p class="lede">${m.blurb}</p>
    <ul class="planned-list">${items}</ul>`;
}

/* ---------- home page ---------- */

function renderHome() {
  const list = $("#module-list");
  if (!list) return;
  list.innerHTML = COURSE.map(m => {
    const ready = m.lessons.filter(l => l.file).length;
    const minutes = m.lessons.reduce((a, l) => a + (l.minutes || 0), 0);
    const badge = ready === m.lessons.length ? '<span class="badge ready">ready</span>'
      : ready ? `<span class="badge ready">${ready} of ${m.lessons.length} ready</span>` : '<span class="badge soon">coming soon</span>';
    return `<a class="module-card" href="${moduleHref(m)}">
      <span class="m-num">${m.num}</span>
      <span><h3>${m.title}</h3><p>${m.blurb}</p></span>
      <span class="m-meta">${badge}<br>${m.lessons.length} lessons · ~${minutes} min</span></a>`;
  }).join("");
}

/* ---------- boot ---------- */

window.Course = { COURSE, YAMBDA_REPO, store, el, $, $$ };

document.addEventListener("DOMContentLoaded", () => {
  const article = $("article.page");
  if (document.body.dataset.kind === "module") renderModulePage(article);

  const lesson = allLessons.find(l => l.id === document.body.dataset.page);
  const main = el("main", { class: "main" });
  const shell = el("div", { class: "shell" });
  article.replaceWith(shell);
  main.appendChild(article);
  shell.append(buildSidebar(), main);
  document.body.prepend(buildTopbar());

  if (lesson && lesson.file) {
    article.prepend(buildLessonHeader(lesson));
    article.appendChild(buildLessonFooter(lesson));
    document.title = `${lesson.title} · Recommender Systems`;
  }

  main.addEventListener("click", () => document.body.classList.remove("nav-open"));
  renderHome();
  enhanceCode();
  enhanceQuizzes();
  renderMath();
  mountWidgets();
  updateProgress();
});
