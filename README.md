# Recommender Systems, from first principles to production

An interactive course on recommender systems: the funnel, offline evaluation, retrieval, ranking, multi-task and sequential models, semantic IDs, serving, and system design. Each lesson has widgets that compute in the browser, short PyTorch code, a self-check quiz and exercises with hidden solutions.

Examples come from the companion project [yambda-recsys](https://github.com/natalipivnitskaya/yambda-recsys), which runs these methods on the [Yambda](https://huggingface.co/datasets/yandex/yambda) music dataset under one evaluation protocol.

## Run locally

It is a static site with no build step.

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

Opening `index.html` directly from disk also works. Progress and the theme choice are stored in the browser's `localStorage`.

## Layout

```
index.html              home page and curriculum
lessons/
  module.html           module overview, rendered from the curriculum (?m=m2)
  m0-1-funnel.html      one file per lesson
  ...
assets/
  css/course.css        design tokens (light and dark), layout, components
  js/course.js          curriculum manifest, sidebar, progress, quizzes, code blocks
  js/widgets.js         interactive widgets, mounted on [data-widget="…"]
  data/yambda.js        measured results quoted in the lessons
```

## Adding a lesson

1. Copy an existing lesson file, set `data-page` on `<body>`, and write the content inside `<article class="page">`.
2. Add `file: "your-file.html"` to the lesson's entry in `COURSE` in `assets/js/course.js`. Lessons without a `file` show as "coming soon".
3. Building blocks:
   * `<div class="prose">` for running text; math uses `\( … \)` and `$$ … $$` (KaTeX);
   * `<div class="callout takeaway|yambda|catch|interview">` for callouts;
   * `<div class="code" data-src="label" data-href="$REPO/blob/main/…">` for code (`$REPO` links to the companion project);
   * `<div data-widget="name">` for a widget from `widgets.js`;
   * `<div class="quiz-q" data-answer="N">` for a quiz question (N is the zero-based index of the right option).

## Deploy

Any static host works. For GitHub Pages: push the repository and enable Pages on the `main` branch, root folder.
