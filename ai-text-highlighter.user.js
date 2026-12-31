// ==UserScript==
// @name         AI-text highlighter
// @namespace    local.emdash-highlighter
// @version      8.6.0
// @description  Highlights common signs of AI writing and shows a count and score for the page.
// @match        *://*/*
// @match        file:///*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_addValueChangeListener
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  // --- Settings ---

  // [group title, [[id, label, on by default], ...]]
  const SETTINGS = [
    ['Strong signs (3 points)', [
      ['emdash', 'Em-dash \u2014'],
      ['endash', 'Spaced en-dash \u2013'],
      ['notx', '"Not X but Y"'],
      ['chatbot', 'Chatbot leftovers'],
      ['openers', 'Stock openers'],
      ['traces', 'Copy-paste traces'],
      ['selfanswer', 'Self-answered questions'],
      ['emoji', 'Emoji bullets'],
      ['boldlabels', 'Bold-label bullet points']]],
    ['Medium signs (2 points)', [
      ['triple', 'Three items in a sentence'],
      ['fragments', 'Three very short sentences in a row'],
      ['bullets3', 'Bulleted list with three entries'],
      ['endings', 'Trailing -ing endings']]],
    ['Low signs (1 point)', [
      ['petwords', 'Pet words'],
      ['filler', 'Filler phrases']]],
    ['Display', [
      ['marks', 'Sentence highlights'],
      ['counter', 'Count and score in the corner'],
      ['history', 'Remember high scores (stores page addresses)']]],
  ];

  // One colour per criterion (red, green, blue).
  const COLOURS = {
    emdash: '255, 70, 70', endash: '255, 70, 70', notx: '255, 150, 0',
    chatbot: '160, 80, 255', openers: '255, 70, 190', traces: '0, 80, 170',
    selfanswer: '90, 100, 255', emoji: '255, 215, 0', boldlabels: '0, 180, 160',
    triple: '40, 150, 255', fragments: '0, 215, 240', bullets3: '150, 190, 20',
    endings: '140, 20, 80', petwords: '40, 190, 70', filler: '130, 130, 130',
  };
  // Soft on light pages, much stronger on dark ones.
  let dark = false;
  const soft = (id) => `rgba(${COLOURS[id]}, ${dark ? 0.7 : id.endsWith('dash') ? 0.2 : 0.3})`;

  const on = {};
  const defaults = {};
  for (const [, entries] of SETTINGS) {
    for (const [id, , value = true] of entries) {
      defaults[id] = value;
      on[id] = GM_getValue(id, value);
    }
  }

  // --- Patterns ---

  const toRegExps = (sources) => sources.map((source) => new RegExp(source, 'gi'));

  const GAP = '[^.!?]{1,100}?';
  const BREAK = '\\s*(?:[,;:.\u2014]|\\s\u2013|\\s-)\\s*';
  const NOT = "(?:\\bnot|n't)";

  // Criteria that are found by matching text. `group` decides colour and weight.
  const TEXT_CRITERIA = [
    { id: 'notx', group: 'strong', patterns: toRegExps([
      `${NOT} (?:just|only|merely|simply)\\b${GAP}\\bbut\\b`,
      `${NOT} (?:just|only|merely|simply)\\b${GAP}${BREAK}(?:it|this|that|they)(?:'s|'re| is| are| was)\\b`,
      `(?:\\b(?:it|this|that)(?:'s| is| was| isn't| wasn't)|\\b(?:isn't|wasn't|aren't))(?: not)?\\b${GAP}${BREAK}(?:it|this|that|they)(?:'s|'re| is| are| was)\\b`,
      `${NOT} (?:about|because)\\b${GAP}\\b(?:but|it's (?:about|because))\\b`,
      `\\bless (?:about|of)\\b${GAP}\\bmore (?:about|of)\\b`,
      `, not (?:a|an|the|just|because)\\b`,
      `\\b(?:nicht|kein(?:e|en|em|er)?)\\b${GAP}\\bsondern\\b`,
      `\\bgeht (?:es )?nicht (?:nur )?um\\b${GAP}${BREAK}(?:es geht|sondern)\\b`,
    ]) },
    { id: 'chatbot', group: 'strong', patterns: toRegExps([
      "\\bgreat question\\b",
      "\\bi hope this helps\\b",
      "\\bas an ai\\b",
      "\\bcertainly! here(?:'s| is| are)\\b",
      "\\bwould you like me to\\b",
      "\\bgute frage\\b",
      "\\bich hoffe, (?:das|dies) hilft\\b",
      "\\bals (?:ki|ki-sprachmodell)\\b",
    ]) },
    { id: 'openers', group: 'strong', patterns: toRegExps([
      "\\bin today's (?:fast-paced |digital |modern |ever-changing )+(?:world|age|era|landscape)\\b",
      "\\bin der heutigen (?:schnelllebigen |digitalen |modernen )+(?:welt|zeit)\\b",
    ]) },
    { id: 'traces', group: 'strong', patterns: toRegExps([
      "oaicite|contentReference|\\bturn\\d+(?:search|view|news)\\d+",
    ]) },
    { id: 'petwords', group: 'low', patterns: toRegExps([
      "\\b(?:delv(?:e|es|ed|ing)|tapestry|seamless(?:ly)?|leverag(?:e|es|ed|ing)|testament to|game[- ]changer)\\b",
      "\\b(?:nahtlos|ma\u00dfgeschneidert)(?:e|en|em|er|es)?(?![a-z\u00e4\u00f6\u00fc])",
    ]) },
    { id: 'filler', group: 'low', patterns: toRegExps([
      "\\bit(?:'s| is) (?:important to note|worth noting)\\b",
      "\\b(?:in conclusion|ultimately|letztendlich)\\b",
      "\\bes ist wichtig zu (?:beachten|erw\u00e4hnen)\\b",
      "\\bzusammenfassend l\u00e4sst sich sagen\\b",
    ]) },
    { id: 'selfanswer', group: 'strong', patterns: toRegExps([
      "\\b(?:the (?:result|catch|best part|answer)|das ergebnis)\\? [^.!?]+[.!]",
    ]) },
    { id: 'endings', group: 'medium', patterns: toRegExps([
      // A trailing participial clause: ", <verb>ing ..." running to the end
      // of the sentence, e.g. "..., highlighting the importance of ...".
      ", (?:highlighting|underscoring|emphasizing|showcasing|reflecting|illustrating|demonstrating|revealing|capturing|embodying|symbolizing|representing|exemplifying|encapsulating|conveying|evoking|suggesting|indicating|signaling)\\b[^,;.!?]+[.!?]",
      ", (?:hervorhebend|widerspiegelnd|reflektierend|verdeutlichend|darstellend|symbolisierend|repr\\u00e4sentierend|illustrierend)\\b[^,;.!?]+[.!?]",
    ]) },
  ];

  const TRACE_LINKS = 'a[href*="utm_source=chatgpt.com"], a[href*="utm_source=openai"]';

  // Groups of three
  const CONJ = /^(?:and|or|und|oder|sowie|as well as)\s/i;
  const INNER_CONJ = /^\S+(?:\s+\S+)?\s+(?:and|or|und|oder|sowie)\s+\S/i;
  const CLAUSE = /^(?:indem|weil|dass|damit|wenn|wobei|w\u00e4hrend|sobald|bevor|nachdem|obwohl|um|da|which|who|that|because|while|when|where|if|so|as|by|although)\s/i;
  const OPENER = /^(?:however|also|so|but|yes|no|now|today|instead|indeed|finally|for example|for instance|in short|aber|doch|jedoch|ja|nein|heute|au\u00dferdem|zum beispiel)$/i;
  const countWords = (s) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const isShort = (s) => countWords(s) >= 1 && countWords(s) <= 3;

  // "a, b and c" / "a, b, and c" / "Fast, simple, secure." with exactly three items.
  function hasTriple(sentence) {
    const body = sentence.replace(/[.!?:\u2026"\u201c\u201d]+$/, '');
    const parts = body.split(/[,;](?!\d)/).map((p) => p.trim());
    if (parts.length < 2) return false;
    if (parts.length === 3 && parts.every((p) => countWords(p) >= 1 && countWords(p) <= 2 && !CONJ.test(p) && !OPENER.test(p))) {
      return true;
    }
    for (let i = 1; i < parts.length; i++) {
      const oxford = CONJ.test(parts[i]);
      if (CLAUSE.test(parts[i]) || (!oxford && !INNER_CONJ.test(parts[i]))) continue;
      let j = i - 1;
      while (j >= 0 && isShort(parts[j]) && !OPENER.test(parts[j])) j--;
      const short = i - 1 - j;
      if (!short) continue;
      const first = j >= 0 && !OPENER.test(parts[j]) ? 1 : 0;
      if (short + first + (oxford ? 1 : 2) === 3) return true;
    }
    return false;
  }

  // --- Page reading ---

  const BASE_SKIP = 'script, style, noscript, template, textarea, input, select, svg, math, canvas, iframe, .ai-ui, ' +
    '[contenteditable]:not([contenteditable="false"]), .emdash-mark';
  const DASH_SKIP = `${BASE_SKIP}, .emdash-hl`;
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' });
  const isBlock = (el) => !/^(inline|contents|ruby)/.test(getComputedStyle(el).display);

  // Runs of text nodes that read as one paragraph, list item, heading...
  function collectRuns(root, skip) {
    const runs = [];
    let run = [];
    const flush = () => {
      if (run.length) runs.push(run);
      run = [];
    };
    (function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        run.push(node);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.matches(skip)) {
        if (isBlock(node)) flush();
        return;
      }
      const boundary = node.tagName === 'BR' || isBlock(node);
      if (boundary) flush();
      node.childNodes.forEach(walk);
      if (boundary) flush();
    })(root);
    flush();
    return runs;
  }

  // Joins a run into one string that keeps the offsets of the original nodes.
  function joinRun(nodes) {
    let text = '';
    const parts = nodes.map((node) => {
      const start = text.length;
      text += node.data.replace(/\s/g, ' ').replace(/\u2019/g, "'");
      return { node, start, end: text.length };
    });
    return { text, parts };
  }

  function rangeAt(parts, start, end) {
    const first = parts.find((p) => start < p.end);
    const last = parts.find((p) => end <= p.end);
    const range = new Range();
    range.setStart(first.node, start - first.start);
    range.setEnd(last.node, end - last.start);
    return range;
  }

  const words = []; // ranges of the pet words themselves

  function sentences(nodes) {
    const { text, parts } = joinRun(nodes);
    const found = [];
    for (const { segment, index } of segmenter.segment(text)) {
      const trimmed = segment.trim();
      if (!trimmed) continue;
      const start = index + segment.length - segment.trimStart().length;
      const end = index + segment.trimEnd().length;
      found.push({ text: trimmed, start, end, range: rangeAt(parts, start, end) });
    }
    return found;
  }

  // One entry per occurrence: the sentences that it touches. Overlapping
  // matches of different patterns are the same occurrence.
  function occurrences(text, found, patterns) {
    const hits = patterns.flatMap((re) =>
      [...text.matchAll(re)].map((m) => [m.index, m.index + m[0].length]))
      .sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [from, to] of hits) {
      const last = merged[merged.length - 1];
      if (last && from < last[1]) last[1] = Math.max(last[1], to);
      else merged.push([from, to]);
    }
    return merged.map(([from, to]) => found.filter((s) => from < s.end && to > s.start));
  }

  function wholeElement(el) {
    const range = new Range();
    range.selectNodeContents(el);
    return range;
  }

  const lists = (selector) => [...document.body.querySelectorAll(selector)]
    .filter((list) => !list.closest('nav, header, footer, [role="navigation"], [role="menu"]'));
  const entries = (list) => [...list.children].filter((c) => c.tagName === 'LI' && c.textContent.trim());

  const isNumbered = (li) =>
    /decimal|roman|alpha|latin/.test(getComputedStyle(li).listStyleType) ||
    ['::before', '::marker'].some((p) => getComputedStyle(li, p).content.includes('counter'));

  function boldLabels(list) {
    const items = entries(list);
    const labels = items.map((li) => {
      const first = [...li.childNodes].find((n) => n.textContent.trim());
      return first?.nodeName === 'STRONG' || first?.nodeName === 'B' ? first : null;
    });
    const all = items.length >= 3 && labels.every((l) => l &&
      (/:\s*$/.test(l.textContent) || /^\s*:/.test(l.nextSibling?.textContent ?? '')));
    return all ? labels : [];
  }

  // Every sign on the page: { group (strength), colour, ranges }.
  function findSigns(runs) {
    const signs = [];
    const add = (id, group, ranges) => signs.push({ id, group, ranges });
    const all = [];
    const dash = dashPattern();
    words.length = 0;

    for (const run of runs) {
      const parent = run[0].parentElement;
      if (parent.closest('pre, code')) continue;
      const { text, parts } = joinRun(run);
      const found = sentences(run);
      const numbered = Boolean(parent.closest('ol'));
      for (const s of found) all.push({ ...s, numbered });

      // Dashes are painted by scanDashes; their ranges are only used for the popup.
      for (const f of dash ? found.filter((x) => dash.test(x.text)) : []) {
        add(on.emdash && f.text.includes('\u2014') ? 'emdash' : 'endash', 'strong', [f.range]);
      }
      for (const c of TEXT_CRITERIA) {
        if (!on[c.id]) continue;
        for (const hit of occurrences(text, found, c.patterns)) {
          add(c.id, c.group, hit.map((h) => h.range));
        }
        if (c.id !== 'petwords') continue;
        for (const re of c.patterns) {
          for (const m of text.matchAll(re)) words.push(rangeAt(parts, m.index, m.index + m[0].length));
        }
      }
      if (on.triple) {
        for (const s of found.filter((f) => hasTriple(f.text))) add('triple', 'medium', [s.range]);
      }
    }

    if (on.fragments) {
      let group = [];
      for (const s of [...all, { text: '' }]) {
        if (!s.numbered && isShort(s.text) && /[.!?]$/.test(s.text)) {
          group.push(s);
          continue;
        }
        if (group.length === 3) add('fragments', 'medium', group.map((g) => g.range));
        group = [];
      }
    }

    if (on.bullets3) {
      for (const list of lists('ul')) {
        const items = entries(list);
        if (items.length === 3 && !items.some(isNumbered)) {
          add('bullets3', 'medium', items.map(wholeElement));
        }
      }
    }
    if (on.traces) {
      for (const a of document.body.querySelectorAll(TRACE_LINKS)) add('traces', 'strong', [wholeElement(a)]);
    }
    if (on.boldlabels) {
      for (const list of lists('ul, ol')) {
        for (const label of boldLabels(list)) add('boldlabels', 'strong', [wholeElement(label)]);
      }
    }
    if (on.emoji) {
      for (const list of lists('ul, ol')) {
        for (const li of entries(list)) {
          if (/^\s*\p{Extended_Pictographic}/u.test(li.textContent)) add('emoji', 'strong', [wholeElement(li)]);
        }
      }
    }
    return signs;
  }

  // --- Dashes (these insert elements, for the warning signs) ---

  function dashPattern() {
    const sources = [];
    if (on.emdash) sources.push('\\u2014');
    if (on.endash) sources.push('(?<=\\s)\\u2013(?=\\s)');
    return sources.length ? new RegExp(sources.join('|')) : null;
  }

  function makeMark() {
    const mark = document.createElement('span');
    mark.className = 'emdash-mark';
    mark.textContent = '\u26a0\ufe0f';
    return mark;
  }

  function highlightRun(nodes, dash) {
    let text = '';
    const parts = nodes.map((node) => {
      const start = text.length;
      // Line breaks in the HTML source are not sentence ends. Inside <pre> they are.
      const keepNewlines = /^(pre|break-spaces)/.test(getComputedStyle(node.parentElement).whiteSpace);
      text += keepNewlines ? node.data : node.data.replace(/[\r\n\t]/g, ' ');
      return { node, start, end: text.length };
    });

    const ranges = [];
    for (const { segment, index } of segmenter.segment(text)) {
      if (!dash.test(segment)) continue;
      const start = index + segment.length - segment.trimStart().length;
      const id = on.emdash && segment.includes('\u2014') ? 'emdash' : 'endash';
      ranges.push([start, index + segment.trimEnd().length, id]);
    }

    // Work backwards so that splitting a node never shifts offsets still needed.
    for (const [start, end, id] of ranges.reverse()) {
      const spans = [];
      for (let i = parts.length - 1; i >= 0; i--) {
        const part = parts[i];
        const from = Math.max(start, part.start) - part.start;
        const to = Math.min(end, part.end) - part.start;
        if (from >= to) continue;
        let target = part.node;
        if (to < target.length) target.splitText(to);
        if (from > 0) target = target.splitText(from);
        if (!target.data.trim()) continue;
        const span = document.createElement('span');
        span.className = 'emdash-hl';
        span.dataset.dash = id;
        target.replaceWith(span);
        span.append(target);
        spans.unshift(span);
      }
      if (!spans.length) continue;
      spans[0].before(makeMark());
      spans[spans.length - 1].after(makeMark());
    }
  }

  function scanDashes(root) {
    if (!root.isConnected || root.closest(DASH_SKIP)) return;
    root.querySelectorAll('.emdash-mark').forEach((m) => m.remove());
    root.querySelectorAll('.emdash-hl').forEach((s) => s.replaceWith(...s.childNodes));
    const dash = dashPattern();
    if (!dash || !on.marks) return;
    collectRuns(root, DASH_SKIP)
      .filter((run) => dash.test(run.map((n) => n.data).join('')))
      .forEach((run) => highlightRun(run, dash));
  }

  // --- Count and score ---

  const POINTS = { strong: 3, medium: 2, low: 1 };

  // Highest score per page, kept in the userscript manager's own storage.
  const SECRET = /token|key|auth|session|sid|code|mail|pass|sig/i;

  function pageAddress() {
    const url = new URL(location.href);
    url.hash = '';
    url.username = '';
    url.password = '';
    for (const name of [...url.searchParams.keys()]) {
      if (SECRET.test(name)) url.searchParams.delete(name);
    }
    return url.href;
  }

  // The site name of a URL, without the "www." prefix.
  function hostname(url) {
    return new URL(url).hostname.replace(/^www\./, '');
  }

  // The five highest scores, one per website. Everything else is dropped.
  function topFive(scores) {
    const sites = new Set();
    return [...scores]
      .sort((a, b) => b.score - a.score)
      .filter((entry) => {
        const site = hostname(entry.url);
        return !sites.has(site) && sites.add(site);
      })
      .slice(0, 5);
  }

  // Trims what an earlier version stored.
  if (window === window.top) {
    const stored = GM_getValue('highscores', []);
    const trimmed = topFive(stored);
    if (trimmed.length !== stored.length) GM_setValue('highscores', trimmed);
  }

  function record(score) {
    if (!on.history || !score || window !== window.top || !/^https?:$/.test(location.protocol)) return;
    const url = pageAddress();
    const scores = GM_getValue('highscores', []);
    const old = scores.find((entry) => entry.url === url);
    if (old && old.score >= score) return;
    const entry = { url, title: document.title.slice(0, 120), score };
    const best = topFive([entry, ...scores.filter((e) => e !== old)]);
    if (best.includes(entry)) GM_setValue('highscores', best);
  }

  function showScore(signs) {
    document.querySelectorAll('.ai-ui.ai-dock').forEach((el) => el.remove());
    if (window !== window.top) return;
    const totals = { strong: 0, medium: 0, low: 0 };
    for (const sign of signs) totals[sign.group] += 1;
    const score = Object.keys(totals).reduce((sum, k) => sum + totals[k] * POINTS[k], 0);
    record(score);
    if (!on.counter) return;

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.addEventListener('click', () => toggleList('matches'));
    pill.className = `ai-pill ${score === 0 ? 'green' : score <= 5 ? 'yellow' : 'red'}`;
    pill.textContent = `${signs.length} | ${score}`;
    pill.title = `AI signs found | score\nstrong: ${totals.strong}, medium: ${totals.medium}, low: ${totals.low}\nClick for the list`;
    const crown = document.createElement('button');
    crown.type = 'button';
    crown.className = 'ai-crown';
    crown.textContent = '\ud83d\udc51';
    crown.title = 'High scores';
    crown.addEventListener('click', () => toggleList('scores'));

    const dock = document.createElement('div');
    dock.className = 'ai-ui ai-dock';
    dock.append(crown, pill);
    document.body.append(dock);
  }

  // --- List of matches ---

  let found = []; // every sign of the last scan
  let list = null;
  let view = 'matches';

  function element(tag, css, text) {
    const el = document.createElement(tag);
    el.style.cssText = css;
    if (text) el.textContent = text;
    return el;
  }

  const BUTTON = 'all: initial; display: block; box-sizing: border-box; width: 100%; cursor: pointer; ' +
    'color: #1f2328; font: 12px/1.5 sans-serif; padding: 4px 6px; border-radius: 5px;';

  function jumpTo(sign) {
    const range = sign.ranges[0];
    if (!range?.startContainer.isConnected) return;
    range.startContainer.parentElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
    flash?.clear();
    sign.ranges.forEach((r) => flash?.add(r));
    setTimeout(() => flash?.clear(), 2000);
  }

  // Based on the score in the pill. A dash skips the two lowest verdicts.
  function verdict() {
    const score = found.reduce((sum, sign) => sum + POINTS[sign.group], 0);
    const dashed = found.some((sign) => sign.id === 'emdash' || sign.id === 'endash');
    if (!dashed && score <= 3) return 'Likely human made';
    if (!dashed && score <= 5) return 'Likely AI assisted';
    if (score <= 15) return 'A bit of AI help';
    if (score <= 30) return 'Thank you, Claude';
    return 'AI Slop = \u2705';
  }

  const BADGES = [[100, 'Slop Master 3000'], [75, 'Professional Slop'], [50, 'Slop Overload']];
  const GOLD = '#d9b45b';
  const IVORY = '#f7eed8';
  const SERIF = 'font-family: Didot, "Bodoni 72", "Playfair Display", Georgia, serif;';
  const METALS = ['#f4d27a', '#d5dbe6', '#d99a6c']; // gold, silver, bronze

  function closeButton() {
    const close = element('button', `${BUTTON} background: #eceef1; text-align: center;`, 'Close');
    close.type = 'button';
    close.addEventListener('click', closeList);
    return close;
  }

  // Drawings are built node by node: some sites forbid setting markup as text.
  function svg(width, viewBox, shapes, css = '') {
    const make = (tag, attributes) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
      return el;
    };
    const root = make('svg', { viewBox, width, style: `display: block; flex: none; ${css}` });
    root.append(...shapes.map(([tag, attributes]) => make(tag, attributes)));
    return root;
  }

  const crown = (width, colour) => svg(width, '0 0 64 46', [
    ['path', { d: 'M8 36 L3 10 L19 21 L32 4 L45 21 L61 10 L56 36 Z', fill: colour }],
    ['rect', { x: 8, y: 38, width: 48, height: 6, rx: 2, fill: colour }],
    ...[[3, 9], [32, 4], [61, 9]].map(([cx, cy]) => ['circle', { cx, cy, r: 3, fill: IVORY }]),
    ['circle', { cx: 32, cy: 29, r: 4, fill: '#b3264a' }],
    ...[19, 45].map((cx) => ['circle', { cx, cy: 30, r: 2.6, fill: '#3552a8' }]),
  ]);

  // A herald's trumpet with its hanging banner.
  const trumpet = (css) => svg(78, '0 0 90 62', [
    ['path', { d: 'M4 17 H60 C70 17 76 11 86 4 V36 C76 29 70 23 60 23 H4 Z', fill: GOLD }],
    ['rect', { x: 2, y: 14, width: 5, height: 12, rx: 2, fill: GOLD }],
    ['path', { d: 'M20 22 H52 V54 L36 45 L20 54 Z', fill: '#8e1f3f', stroke: GOLD, 'stroke-width': 2 }],
    ['path', { d: 'M29 36 L27 29 L32 32 L36 27 L40 32 L45 29 L43 36 Z', fill: GOLD }],
    ['ellipse', { cx: 86, cy: 20, rx: 3, ry: 16, fill: '#f4d27a' }],
  ], css);

  function confetti() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const layer = element('div', 'position: absolute; inset: 0; overflow: hidden; pointer-events: none;');
    const colours = ['#f4d27a', '#d9b45b', '#b3264a', '#6f86e8', IVORY];
    for (let i = 0; i < 90; i++) {
      const size = 4 + Math.random() * 6;
      const piece = element('span', `position: absolute; top: -14px; left: ${Math.random() * 100}%; ` +
        `width: ${size}px; height: ${size * 1.6}px; background: ${colours[i % colours.length]}; border-radius: 1px;`);
      layer.append(piece);
      piece.animate([
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${Math.random() * 120 - 60}px, ${list.clientHeight + 30}px) ` +
          `rotate(${Math.random() * 900 - 450}deg) rotateX(${Math.random() * 720}deg)`, opacity: 0.7 },
      ], { duration: 1800 + Math.random() * 1800, delay: Math.random() * 500, easing: 'ease-in', fill: 'both' });
    }
    list.append(layer);
    setTimeout(() => layer.remove(), 4300);
  }

  function fillScores() {
    const scores = GM_getValue('highscores', []);
    const board = element('div', 'position: relative; margin: -8px; padding: 14px; box-sizing: border-box; ' +
      'background: radial-gradient(120% 70% at 50% 0%, #4a2166 0%, #24123f 55%, #140b26 100%);');
    const frame = element('div', `position: absolute; inset: 6px; border: 1px solid ${GOLD}88; border-radius: 6px; ` +
      `outline: 1px solid ${GOLD}33; outline-offset: -5px; pointer-events: none;`);

    const close = element('button', `all: initial; position: absolute; right: 14px; top: 12px; width: 24px; ` +
      `height: 24px; border: 1px solid ${GOLD}; border-radius: 50%; text-align: center; cursor: pointer; ` +
      `color: ${GOLD}; font: 12px/24px sans-serif; z-index: 1;`, '\u2715');
    close.type = 'button';
    close.title = 'Close';
    close.addEventListener('click', closeList);

    const herald = element('div', 'display: flex; justify-content: center; align-items: center; gap: 6px; ' +
      'margin-top: 14px;');
    herald.append(trumpet('transform: rotate(-16deg);'), crown(64, GOLD), trumpet('transform: scaleX(-1) rotate(-16deg);'));
    const title = element('div', `${SERIF} margin-top: 6px; text-align: center; font-size: 27px; line-height: 1.2; ` +
      'font-weight: 700; color: transparent; background: linear-gradient(#fff3c4, #d9b45b 55%, #a87c2a); ' +
      'background-clip: text; -webkit-background-clip: text;', 'Hall of Slop');
    const motto = element('div', `${SERIF} text-align: center; color: ${IVORY}aa; font-size: 11px; ` +
      'letter-spacing: 3px; text-transform: uppercase; margin-bottom: 14px;', '\u2726 by royal decree \u2726');
    board.append(frame, close, herald, title, motto);

    scores.forEach((entry, i) => {
      const champion = i === 0;
      const metal = METALS[i] ?? '#8d7bb5';
      // Each row shows the site name and, on click, the full URL of the page.
      const row = element('a', 'all: initial; position: relative; display: flex; align-items: center; gap: 12px; ' +
        `cursor: pointer; margin: 0 4px 8px; padding: ${champion ? '16px 14px' : '10px 14px'}; border-radius: 10px; ` +
        `border: 1px solid ${champion ? GOLD : `${metal}55`}; ` +
        `background: linear-gradient(100deg, ${metal}${champion ? '40' : '1f'}, #ffffff08 70%); ` +
        `${champion ? `box-shadow: 0 0 22px ${GOLD}55;` : ''} transition: transform 0.15s, border-color 0.15s;`);
      row.href = entry.url;
      row.target = '_blank';
      row.rel = 'noopener noreferrer';
      row.title = entry.url;
      let revealed = false;
      row.addEventListener('mouseenter', () => { row.style.transform = 'translateY(-2px)'; });
      row.addEventListener('mouseleave', () => {
        row.style.transform = 'none';
        if (!revealed) return;
        revealed = false;
        host.textContent = hostname(entry.url);
        row.href = entry.url;
        row.title = entry.url;
      });

      const rank = element('span', `${SERIF} flex: none; width: 32px; height: 32px; border-radius: 50%; ` +
        `text-align: center; font-size: 15px; font-weight: 700; line-height: 32px; color: #24123f; ` +
        `background: radial-gradient(circle at 35% 30%, #fff8, ${metal} 60%); ` +
        `box-shadow: 0 0 0 2px #24123f, 0 0 0 3px ${metal};`, ['I', 'II', 'III', 'IV', 'V'][i]);

      const middle = element('span', 'flex: 1; min-width: 0; overflow-wrap: anywhere;');
      const host = element('span', `${SERIF} display: block; color: ${IVORY}; font-size: ${champion ? 17 : 14}px; ` +
        'font-weight: 700;', hostname(entry.url));
      const hostStyle = host.style.cssText;
      middle.append(host);
      // First click reveals the full URL and stays on the page; the second opens it.
      row.addEventListener('click', (event) => {
        if (revealed) return;
        event.preventDefault();
        revealed = true;
        host.textContent = entry.url;
        host.style.cssText = `${hostStyle} font-size: 12px; font-weight: 400; color: ${GOLD};`;
        row.title = 'Click again to open the page';
      });
      const badge = BADGES.find(([limit]) => entry.score > limit);
      if (badge) {
        middle.append(element('span', `${SERIF} display: block; margin-top: 2px; color: ${GOLD}; font-size: 11px; ` +
          'font-style: italic; letter-spacing: 0.5px;', `\u269c ${badge[1]}`));
      }
      const points = element('span', `${SERIF} flex: none; color: ${metal}; font-size: ${champion ? 28 : 20}px; ` +
        'font-weight: 700;', `${entry.score}`);
      row.append(rank, middle, points);
      if (champion) {
        const small = crown(26, GOLD);
        small.style.cssText += 'position: absolute; left: 17px; top: -9px; transform: rotate(-12deg);';
        row.append(small);
      }
      board.append(row);
    });

    if (!scores.length) {
      board.append(element('div', `${SERIF} color: ${IVORY}; text-align: center; font-size: 13px; padding: 12px;`,
        'The throne is vacant.'));
    } else {
      const clear = element('button', `all: initial; ${SERIF} display: block; margin: 8px auto 2px; cursor: pointer; ` +
        `color: ${IVORY}88; font-size: 11px; text-decoration: underline; position: relative;`, 'Reset the records');
      clear.type = 'button';
      clear.addEventListener('click', () => {
        if (!window.confirm('Delete all saved high scores?')) return;
        GM_setValue('highscores', []);
        fillScores();
      });
      board.append(clear);
    }
    list.replaceChildren(board);
  }

  function fillList() {
    list.style.borderColor = view === 'scores' ? GOLD : '#d0d7de';
    if (view === 'scores') {
      fillScores();
      return;
    }
    const scrolled = list.scrollTop;
    list.replaceChildren(closeButton());
    let number = 0;
    for (const id of Object.keys(COLOURS)) {
      const matches = found.filter((sign) => sign.id === id);
      if (!matches.length) continue;
      const heading = element('div', 'color: #1f2328; font: bold 12px/1.5 sans-serif; margin: 10px 0 2px; ' +
        `border-left: 4px solid rgb(${COLOURS[id]}); padding-left: 6px;`,
      `${NAMES[id]} (${matches[0].group}): ${matches.length}`);
      list.append(heading);
      for (const sign of matches) {
        const text = sign.ranges.map(String).join(' ').replace(/\s+/g, ' ').trim();
        const item = element('button', `${BUTTON} display: flex; gap: 6px; width: calc(100% - 14px); ` +
          'margin-left: 14px; padding: 7px 6px; border-radius: 0; border-bottom: 1px solid #e3e5e8;');
        number += 1;
        item.append(
          element('span', 'flex: none; min-width: 22px; text-align: right; color: #6e7781;', `${number}.`),
          element('span', '', text.length > 110 ? `${text.slice(0, 110)}\u2026` : text));
        item.type = 'button';
        item.addEventListener('click', () => jumpTo(sign));
        item.addEventListener('mouseenter', () => { item.style.background = '#eceef1'; });
        item.addEventListener('mouseleave', () => { item.style.background = 'transparent'; });
        list.append(item);
      }
    }
    if (!found.length) list.append(element('div', 'color: #1f2328; font: 12px sans-serif; margin-top: 8px;', 'No matches.'));
    // Stays in view while the entries above it scroll.
    const footer = element('div', 'position: sticky; bottom: -8px; margin: 8px -8px -8px; padding: 10px 12px; ' +
      'background: #f6f8fa; border-top: 1px solid #d0d7de; text-align: center; color: #1f2328; font-family: sans-serif;');
    footer.append(
      element('div', 'font: bold 15px/1.5 sans-serif;', `Verdict: ${verdict()}`));
    list.append(footer);
    list.scrollTop = scrolled;
  }

  function closeList() {
    list?.remove();
    list = null;
  }

  function toggleList(wanted) {
    if (list) {
      if (view === wanted) {
        closeList();
      } else {
        view = wanted;
        fillList();
        list.scrollTop = 0;
        if (view === 'scores') confetti();
      }
      return;
    }
    view = wanted;
    list = element('div', 'all: initial; display: block; position: fixed; inset: auto 12px 52px auto; margin: 0; ' +
      'width: 340px; max-width: calc(100vw - 24px); max-height: calc(100vh - 64px); overflow: auto; box-sizing: border-box; ' +
      'background: #fff; color-scheme: light; border: 1px solid #d0d7de; border-radius: 10px; padding: 8px; ' +
      'box-shadow: 0 4px 18px #0004; z-index: 2147483647;');
    list.className = 'ai-ui';
    list.popover = 'manual';
    document.documentElement.append(list);
    list.showPopover();
    fillList();
    if (view === 'scores') confetti();
  }

  // --- Hover popup ---

  const NAMES = Object.fromEntries(SETTINGS.flatMap(([, items]) => items.map(([id, text]) => [id, text])));
  let shown = [];

  // Styled through element.style, because a site's security policy can block <style> tags.
  const tip = document.createElement('div');
  tip.className = 'ai-ui';
  tip.popover = 'manual';
  tip.style.cssText = 'all: initial; display: none; position: fixed; z-index: 2147483647; pointer-events: none; ' +
    'background: #222; color: #fff; border-radius: 8px; padding: 6px 10px; font: 12px/1.6 sans-serif; ' +
    'box-shadow: 0 4px 14px #0006; white-space: nowrap;';
  document.documentElement.append(tip);

  const covers = (range, x, y) => Array.from(range.getClientRects())
    .some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);

  function showTip(x, y) {
    const found = new Map();
    for (const sign of list?.matches(':hover') ? [] : shown) {
      if (sign.ranges.some((range) => covers(range, x, y))) found.set(sign.id, sign.group);
    }
    tip.style.display = found.size ? 'block' : 'none';
    if (!found.size) {
      if (tip.isConnected && tip.matches(':popover-open')) tip.hidePopover();
      return;
    }
    // Some sites remove elements that they did not create.
    if (!tip.isConnected) document.documentElement.append(tip);
    // The top layer lies above dialogs and ignores transforms on the page.
    if (!tip.matches(':popover-open')) tip.showPopover();
    tip.replaceChildren(...[...found].map(([id, group]) => {
      const row = document.createElement('div');
      row.style.color = '#fff';
      const swatch = document.createElement('span');
      swatch.style.cssText = 'display: inline-block; width: 9px; height: 9px; border-radius: 3px; margin-right: 6px;';
      swatch.style.background = `rgb(${COLOURS[id]})`;
      row.append(swatch, `${NAMES[id]} (${group})`);
      return row;
    }));
    // Stay inside the window.
    tip.style.left = `${Math.max(4, Math.min(x + 12, innerWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${y + 18 + tip.offsetHeight > innerHeight ? y - tip.offsetHeight - 10 : y + 18}px`;
  }

  let pointer = null;
  window.addEventListener('mousemove', (e) => {
    const waiting = pointer !== null;
    pointer = [e.clientX, e.clientY];
    if (waiting) return;
    requestAnimationFrame(() => {
      try {
        showTip(pointer[0], pointer[1]);
      } finally {
        pointer = null;
      }
    });
  }, { passive: true, capture: true });
  document.addEventListener('scroll', () => { tip.style.display = 'none'; }, { passive: true, capture: true });

  // --- Scanning ---

  const style = document.createElement('style');
  const css = () => `
    .emdash-hl[data-dash="emdash"] { background-color: ${soft('emdash')} !important; }
    .emdash-hl[data-dash="endash"] { background-color: ${soft('endash')} !important; }
    .emdash-mark { user-select: none; }
    ::highlight(ai-word) { background-color: rgba(${COLOURS.petwords}, ${dark ? 1 : 0.75}); color: #000; }
    ::highlight(ai-flash) { background-color: #ffe600; color: #000; }
    ${Object.keys(COLOURS).map((id) => `::highlight(ai-${id}) { background-color: ${soft(id)}; }`).join('\n')}
    .ai-dock { position: fixed; right: 12px; bottom: 12px; z-index: 2147483647; display: flex; gap: 6px; }
    .ai-crown { border: 1px solid #d4a72c; cursor: pointer; border-radius: 12px; padding: 4px 9px;
      background: #fff8c5; font: 14px/1.4 sans-serif; }
    .ai-pill { border: 0; cursor: pointer; border-radius: 12px;
      padding: 6px 12px; font: bold 12px/1.4 sans-serif; color: #fff; user-select: none; }
    .ai-pill.green { background: #1a7f37; }
    .ai-pill.yellow { background: #ffd33d; color: #000; }
    .ai-pill.red { background: #d60000; }
  `;
  (document.head || document.documentElement).append(style);

  // Light text means a dark page. Works however the background is painted.
  function isLight(color) {
    const n = color.match(/[\d.]+%?/g)?.map(parseFloat);
    if (!n) return false;
    if (color.startsWith('rgb')) return 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2] > 140;
    if (color.startsWith('ok')) return n[0] > (color.includes('%') ? 60 : 0.6);
    return /^(lab|lch)/.test(color) && n[0] > 60;
  }

  function updateColours(runs) {
    // Judge by the longer pieces of text, which are the ones being read.
    const texts = runs.filter((run) => run.map((r) => r.data).join('').trim().length > 40).slice(0, 60);
    const elements = texts.length ? texts.map((run) => run[0].parentElement) : [document.body];
    const light = elements.filter((el) => !el.closest('.emdash-hl') && isLight(getComputedStyle(el).color));
    dark = light.length > elements.length / 2;
    const text = css();
    if (style.textContent !== text) style.textContent = text;
  }

  const marks = {};
  let wordMarks = null;
  let flash = null;
  if (window.Highlight && window.CSS && CSS.highlights) {
    for (const id of Object.keys(COLOURS)) {
      if (id === 'emdash' || id === 'endash') continue; // painted by their spans
      marks[id] = new Highlight();
      CSS.highlights.set(`ai-${id}`, marks[id]);
    }
    wordMarks = new Highlight();
    wordMarks.priority = 1;
    CSS.highlights.set('ai-word', wordMarks);
    flash = new Highlight();
    flash.priority = 2;
    CSS.highlights.set('ai-flash', flash);
  }

  function scanSigns() {
    Object.values(marks).forEach((mark) => mark.clear());
    wordMarks?.clear();
    const runs = collectRuns(document.body, BASE_SKIP);
    updateColours(runs);
    const signs = findSigns(runs);
    showScore(signs);
    found = signs;
    if (list && !on.counter) closeList();
    else if (list) fillList();
    shown = on.marks ? signs : [];
    if (!shown.length) tip.style.display = 'none';
    if (!on.marks) return;
    words.forEach((range) => wordMarks?.add(range));
    for (const sign of signs) {
      sign.ranges.forEach((range) => marks[sign.id]?.add(range));
    }
  }

  const dirty = new Set();
  let timer = null;
  const observer = new MutationObserver(queue);
  const watch = () =>
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

  function queue(mutations) {
    for (const m of mutations) {
      let el = m.target.nodeType === Node.ELEMENT_NODE ? m.target : m.target.parentElement;
      while (el && el !== document.body && (el.matches('.emdash-hl') || !isBlock(el))) {
        el = el.parentElement;
      }
      if (el) dirty.add(el);
    }
    timer ??= setTimeout(rescan, 1000);
  }

  function rescan() {
    clearTimeout(timer);
    timer = null;
    observer.disconnect(); // ignore our own edits
    const roots = [...dirty];
    dirty.clear();
    roots
      .filter((el) => !roots.some((other) => other !== el && other.contains(el)))
      .forEach(scanDashes);
    scanSigns();
    watch();
  }

  function refresh() {
    dirty.add(document.body);
    rescan();
  }

  // --- Settings panel ---

  let panel = null;

  function apply(id, value) {
    const box = panel?.shadowRoot.getElementById(id);
    if (box) box.checked = value;
    if (on[id] === value) return;
    on[id] = value;
    refresh();
  }

  function togglePanel() {
    if (panel) {
      panel.remove();
      panel = null;
      return;
    }
    // A shadow root keeps the page's styles out. It sits outside <body>, so it is never scanned.
    panel = document.createElement('div');
    panel.className = 'ai-ui';
    const shadow = panel.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>
      div { position: fixed; top: 12px; right: 12px; z-index: 2147483647; max-height: calc(100vh - 48px);
        overflow: auto; background: #fff; color: #111; border: 1px solid #888; border-radius: 8px;
        padding: 10px 14px; font: 13px/1.5 sans-serif; box-shadow: 0 4px 18px #0005; }
      h4 { margin: 8px 0 2px; font-size: 12px; }
      label { display: block; white-space: nowrap; }
    </style><div><button type="button">Close</button></div>`;
    const box = shadow.querySelector('div');
    shadow.querySelector('button').addEventListener('click', togglePanel);
    for (const [title, items] of SETTINGS) {
      const heading = document.createElement('h4');
      heading.textContent = title;
      box.append(heading);
      for (const [id, text] of items) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = id;
        input.checked = on[id];
        input.addEventListener('change', () => {
          GM_setValue(id, input.checked);
          apply(id, input.checked);
        });
        label.append(input, ` ${text}`);
        if (COLOURS[id]) {
          label.style.background = soft(id);
        }
        box.append(label);
      }
    }
    document.documentElement.append(panel);
  }

  if (window === window.top) GM_registerMenuCommand('Settings', togglePanel);
  // Keeps other open tabs and frames in step.
  for (const id of Object.keys(defaults)) {
    GM_addValueChangeListener(id, (name, oldValue, newValue) => apply(id, newValue));
  }

  // A theme switch changes attributes rather than text.
  const themeObserver = new MutationObserver(() => { timer ??= setTimeout(rescan, 1000); });
  for (const el of [document.documentElement, document.body]) {
    themeObserver.observe(el, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode'] });
  }

  refresh();
})();
