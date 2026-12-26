'use strict';
/* Study tab: the "My thing" picker, the study guide library, and "Make it my sport" (13 and older, parent switch). */

const THING_NAMES = {
  basketball: 'Basketball', hockey: 'Hockey', track: 'Track', volleyball: 'Volleyball',
  soccer: 'Soccer', golf: 'Golf', tennis: 'Tennis', music: 'Music or band', other: 'Other'
};
const VERSION_NAMES = {
  plain: 'Plain', basketball: 'Basketball', hockey: 'Hockey', track: 'Track', volleyball: 'Volleyball',
  soccer: 'Soccer', golf: 'Golf', tennis: 'Tennis', music: 'Music'
};

/* ---------- Guides. Files in ./guides are treated like untrusted data: checked, trimmed, shown as text only. ---------- */

const Guides = (function () {
  const FILE_RE = /^[a-z0-9-]{1,60}\.json$/;
  const VERSIONS = ['plain', 'basketball', 'hockey', 'track', 'volleyball', 'soccer', 'golf', 'tennis', 'music'];
  const CAP = { title: 120, line: 600, sections: 12, paras: 8, tryIt: 10, guides: 200 };
  let cache = null;

  function s(v, max) { return Store.clean(v, max || CAP.line); }
  function own(o, k) { return o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined; }

  function cleanVersion(v) {
    if (!v || typeof v !== 'object') return null;
    const sections = [];
    const rawS = own(v, 'sections');
    (Array.isArray(rawS) ? rawS : []).slice(0, CAP.sections).forEach(function (sec) {
      const heading = s(own(sec, 'heading'), CAP.title);
      const rawB = own(sec, 'body');
      const body = (Array.isArray(rawB) ? rawB : []).slice(0, CAP.paras).map(function (p) { return s(p); }).filter(Boolean);
      const key = s(own(sec, 'key'));
      if (heading || body.length) sections.push({ heading: heading, body: body, key: key });
    });
    const tryIt = [];
    const rawT = own(v, 'tryIt');
    (Array.isArray(rawT) ? rawT : []).slice(0, CAP.tryIt).forEach(function (t) {
      const q = s(own(t, 'q'));
      const a = s(own(t, 'a'));
      if (q && a) tryIt.push({ q: q, a: a });
    });
    if (!sections.length) return null;
    return { intro: s(own(v, 'intro')), sections: sections, tryIt: tryIt };
  }

  function cleanGuide(raw) {
    if (!raw || typeof raw !== 'object' || own(raw, 'format') !== 'full-score-guide-1') return null;
    const id = own(raw, 'id');
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,60}$/.test(id)) return null;
    const rawV = own(raw, 'versions');
    const versions = {};
    VERSIONS.forEach(function (k) {
      const v = cleanVersion(own(rawV, k));
      if (v) versions[k] = v;
    });
    if (!versions.plain) return null;
    return {
      id: id,
      subject: s(own(raw, 'subject'), 60),
      title: s(own(raw, 'title'), CAP.title),
      level: s(own(raw, 'level'), 60),
      sample: own(raw, 'status') === 'sample',
      note: s(own(raw, 'note'), 300),
      versions: versions
    };
  }

  const GUIDE_TIMEOUT_MS = 8000;
  function getJson(path) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(function () { if (controller) controller.abort(); }, GUIDE_TIMEOUT_MS);
    return fetch(path, {
      credentials: 'same-origin',
      cache: 'no-cache',
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (!res.ok) throw new Error('missing');
      return res.text();
    }).then(function (text) {
      if (text.length > 300000) throw new Error('size');
      return JSON.parse(text);
    }).finally(function () { clearTimeout(timer); });
  }

  /* Resolves a list of clean guides. A failed load is not cached, so Retry can try again. */
  function load() {
    if (cache) return Promise.resolve(cache);
    return getJson('./guides/index.json').then(function (idx) {
      const files = (Array.isArray(own(idx, 'guides')) ? own(idx, 'guides') : []).filter(function (f) {
        return typeof f === 'string' && FILE_RE.test(f);
      }).slice(0, CAP.guides);
      return Promise.all(files.map(function (f) {
        return getJson('./guides/' + f).then(cleanGuide).catch(function () { return null; });
      }));
    }).then(function (list) {
      const missing = list.some(function (g) { return !g; });
      const guides = list.filter(Boolean);
      if (missing) {
        if (!guides.length) throw new Error('guides');
        return guides;
      }
      cache = guides;
      return cache;
    });
  }

  function reset() { cache = null; }

  return { load: load, reset: reset, cleanGuide: cleanGuide, VERSIONS: VERSIONS, GUIDE_TIMEOUT_MS: GUIDE_TIMEOUT_MS };
})();

const StudyUI = { guides: null, error: false };

function thingPicker(onPick) {
  const p = Store.data.profile;
  let otherText = p.thingOther;
  const kids = [chipGroup('My thing', Store.THINGS.map(function (t) {
    return chip(THING_NAMES[t], p.thing === t, function () {
      Store.setThing(p.thing === t ? '' : t, otherText);
      onPick('th-' + t);
    }, 'th-' + t);
  }))];
  if (p.thing === 'other') {
    kids.push(field('What is your thing?', h('input', {
      class: 'input', type: 'text', maxlength: 30, value: otherText, placeholder: 'Soccer, dance, art', autocomplete: 'off',
      oninput: function (e) { otherText = e.target.value; },
      onchange: function () { Store.setThing('other', otherText); }
    }), 'Study guides use the plain version for this one.'));
  }
  return h('section', { class: 'card' }, kids);
}

function versionFor(guide, thing) {
  return guide.versions[thing] ? thing : 'plain';
}

function renderStudy(root) {
  const redraw = function (focusKey) {
    App.refresh();
    if (focusKey) {
      const el = document.querySelector('#view [data-k="' + focusKey + '"]');
      if (el) el.focus();
    }
  };
  root.appendChild(h('p', { class: 'block-note study-intro' }, 'Pick your thing. Open a guide to read, flip cards, take a quiz, and clear mistakes.'));
  root.appendChild(thingPicker(redraw));

  const listBox = h('div', { class: 'list' });
  root.appendChild(h('section', { class: 'block' }, h('h2', { class: 'block-title' }, 'Study guides'), listBox));
  function drawList() {
    clear(listBox);
    if (StudyUI.error) {
      listBox.appendChild(h('p', { class: 'empty small' }, 'The study guides could not load. Check your internet and try again.'));
      listBox.appendChild(h('button', {
        class: 'btn btn-secondary', type: 'button', 'data-k': 'guides-retry',
        onclick: function () {
          StudyUI.error = false;
          StudyUI.guides = null;
          Guides.reset();
          drawList();
          loadGuides();
        }
      }, 'Retry'));
      return;
    }
    if (!StudyUI.guides) { listBox.appendChild(h('p', { class: 'block-note' }, 'Loading guides...')); return; }
    if (!StudyUI.guides.length) { listBox.appendChild(h('p', { class: 'block-note' }, 'No guides yet. Coach Gus is adding them.')); return; }
    StudyUI.guides.forEach(function (g) {
      const cards = Plan.cardsFromGuide(g, versionFor(g, Store.data.profile.thing));
      const quiz = Plan.quizFromGuide(g, versionFor(g, Store.data.profile.thing));
      const ready = Plan.readiness(g.id, cards.length, quiz.length);
      listBox.appendChild(h('button', { class: 'row event', type: 'button', 'data-guide': g.id, onclick: function () { openGuide(g); } },
        h('span', { class: 'event-icon' }, icon('book', 26)),
        h('span', { class: 'row-main-static' },
          h('span', { class: 'row-title' }, g.title),
          h('span', { class: 'row-sub' },
            g.subject ? h('span', { class: 'tag blue' }, g.subject) : null,
            g.level ? h('span', { class: 'tag' }, g.level) : null,
            h('span', { class: 'tag good' }, ready.pct + '% ready')))));
    });
  }
  function loadGuides() {
    Guides.load().then(function (list) {
      StudyUI.guides = list;
      StudyUI.error = false;
    }).catch(function () {
      StudyUI.error = true;
      StudyUI.guides = null;
    }).then(function () {
      if (App.tab === 'study' && document.contains(listBox)) drawList();
    });
  }
  drawList();
  if (!StudyUI.guides && !StudyUI.error) loadGuides();

  root.appendChild(sportPromptCard());
}

function openGuide(guide) {
  const thing = Store.data.profile.thing;
  const s = { version: versionFor(guide, thing), tab: 'read', card: 0, flipped: false, quiz: 0, picked: '', revealed: false, quizScore: 0 };
  Store.saveGuideProgress(guide.id, { read: true });
  openSheet({
    title: guide.title,
    page: true,
    docTitle: guide.title + ' | ' + APP_NAME,
    build: function (body) {
      const box = h('div');
      body.appendChild(box);
      function progressNow() {
        const cards = Plan.cardsFromGuide(guide, s.version);
        const quiz = Plan.quizFromGuide(guide, s.version);
        return Plan.readiness(guide.id, cards.length, quiz.length);
      }
      function draw(focusKey) {
        clear(box);
        const v = guide.versions[s.version];
        const ready = progressNow();
        box.appendChild(h('div', { class: 'chips static' },
          guide.subject ? h('span', { class: 'tag blue' }, guide.subject) : null,
          guide.level ? h('span', { class: 'tag' }, guide.level) : null,
          h('span', { class: 'tag good' }, ready.pct + '% ready')));
        box.appendChild(h('div', { class: 'ready-bar', 'aria-label': 'Study progress' },
          ['1 Read', '2 Cards', '3 Quiz', '4 Clear'].map(function (label, i) {
            return h('span', { class: 'ready-step' + (ready.steps[i] ? ' on' : '') }, label);
          })));
        box.appendChild(h('div', { class: 'meter' }, h('div', { class: 'meter-fill', style: null })));
        const fill = box.querySelector('.meter-fill');
        if (fill) fill.style.width = ready.pct + '%';
        box.appendChild(chipGroup('Explain it with', Guides.VERSIONS.filter(function (k) { return guide.versions[k]; }).map(function (k) {
          return chip(VERSION_NAMES[k], s.version === k, function () { s.version = k; s.card = 0; s.quiz = 0; draw('v-' + k); }, 'v-' + k);
        })));
        box.appendChild(h('div', { class: 'segmented study-tabs', role: 'group', 'aria-label': 'Study tools' }, [
          ['read', 'Read'], ['cards', 'Cards'], ['quiz', 'Quiz'], ['mistakes', 'Mistakes']
        ].map(function (k) {
          return h('button', {
            class: 'seg' + (s.tab === k[0] ? ' on' : ''), type: 'button', 'data-k': 'st-' + k[0],
            onclick: function () { s.tab = k[0]; draw('st-' + k[0]); }
          }, k[1]);
        })));
        if (s.tab === 'read') drawRead(v);
        else if (s.tab === 'cards') drawCards();
        else if (s.tab === 'quiz') drawQuiz();
        else drawMistakes();
        box.appendChild(h('p', { class: 'small-note' }, 'Check your class notes too. Your teacher’s way is the one on the test.'));
        if (focusKey) {
          const el = box.querySelector('[data-k="' + focusKey + '"]');
          if (el) el.focus();
        }
      }
      function drawRead(v) {
        if (v.intro) box.appendChild(h('p', { class: 'guide-intro' }, v.intro));
        v.sections.forEach(function (sec, i) {
          box.appendChild(h('section', { class: 'card guide-sec' },
            h('h2', { class: 'card-title' }, (i + 1) + '. ' + sec.heading),
            sec.body.map(function (p) { return h('p', { class: 'sheet-text' }, p); }),
            sec.key ? h('p', { class: 'key-box' }, sec.key) : null));
        });
        if (v.tryIt.length) {
          box.appendChild(h('section', { class: 'card guide-sec' },
            h('h2', { class: 'card-title' }, 'Try it'),
            v.tryIt.map(function (t, i) {
              return h('div', { class: 'try' },
                h('p', { class: 'sheet-text' }, h('strong', null, (i + 1) + '. '), t.q),
                h('details', null, h('summary', null, 'Show the answer'), h('p', { class: 'sheet-text' }, t.a)));
            })));
        }
      }
      function drawCards() {
        const cards = Plan.cardsFromGuide(guide, s.version);
        if (!cards.length) { box.appendChild(h('p', { class: 'sheet-text' }, 'No flashcards for this guide yet.')); return; }
        if (s.card >= cards.length) s.card = 0;
        const card = cards[s.card];
        const prog = Store.guideProgress(guide.id);
        box.appendChild(h('p', { class: 'block-note' }, 'Card ' + (s.card + 1) + ' of ' + cards.length + '. Tap the card to flip it.'));
        box.appendChild(h('button', {
          class: 'flashcard' + (s.flipped ? ' flipped' : ''), type: 'button',
          onclick: function () { s.flipped = !s.flipped; draw(); }
        }, h('span', { class: 'flash-kicker' }, s.flipped ? 'Answer' : 'Term'), h('span', { class: 'flash-text' }, s.flipped ? card.back : card.front)));
        box.appendChild(h('div', { class: 'btn-row' },
          h('button', {
            class: 'btn btn-primary', type: 'button',
            onclick: function () {
              const cardsMap = Object.assign({}, prog.cards);
              cardsMap[card.id] = 'got';
              const mistakes = (prog.mistakes || []).filter(function (m) { return m.id !== 'card:' + card.id; });
              Store.saveGuideProgress(guide.id, { cards: cardsMap, mistakes: mistakes });
              Store.markTonight('card:' + guide.id);
              s.flipped = false;
              s.card = (s.card + 1) % cards.length;
              draw();
            }
          }, 'Got it'),
          h('button', {
            class: 'btn btn-secondary', type: 'button',
            onclick: function () {
              const cardsMap = Object.assign({}, prog.cards);
              cardsMap[card.id] = 'learning';
              const mistakes = (prog.mistakes || []).filter(function (m) { return m.id !== 'card:' + card.id; });
              mistakes.push({ id: 'card:' + card.id, kind: 'card', prompt: card.front, answer: card.back });
              Store.saveGuideProgress(guide.id, { cards: cardsMap, mistakes: mistakes });
              s.flipped = false;
              s.card = (s.card + 1) % cards.length;
              draw();
            }
          }, 'Still learning')));
      }
      function drawQuiz() {
        const quiz = Plan.quizFromGuide(guide, s.version);
        if (!quiz.length) { box.appendChild(h('p', { class: 'sheet-text' }, 'No quiz questions for this guide yet.')); return; }
        if (s.quiz >= quiz.length) {
          const prog = Store.guideProgress(guide.id);
          box.appendChild(h('section', { class: 'card' },
            h('h2', { class: 'card-title' }, 'Quiz done'),
            h('p', { class: 'big-stat' }, (prog.quizCorrect || 0) + ' of ' + (prog.quizTotal || quiz.length)),
            h('p', { class: 'sheet-text' }, (prog.quizCorrect || 0) === (prog.quizTotal || quiz.length) ? 'All correct. You can still try the quiz again.' : 'Missed questions are saved so you can redo just those.'),
            h('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { s.quiz = 0; s.picked = ''; s.revealed = false; s.quizScore = 0; draw(); } }, 'Try the quiz again')));
          return;
        }
        const q = quiz[s.quiz];
        box.appendChild(h('p', { class: 'block-note' }, 'Question ' + (s.quiz + 1) + ' of ' + quiz.length));
        box.appendChild(h('p', { class: 'guide-intro' }, q.q));
        q.choices.forEach(function (choice, i) {
          const picked = s.picked === choice;
          let cls = 'quiz-choice';
          if (s.revealed && choice === q.a) cls += ' good';
          else if (s.revealed && picked && choice !== q.a) cls += ' bad';
          box.appendChild(h('button', {
            class: cls, type: 'button', 'data-k': 'qc-' + i,
            onclick: function () {
              if (s.revealed) return;
              s.picked = choice;
              s.revealed = true;
              const ok = choice === q.a;
              if (ok) s.quizScore += 1;
              const prog = Store.guideProgress(guide.id);
              let mistakes = (prog.mistakes || []).slice();
              if (!ok) {
                mistakes = mistakes.filter(function (m) { return m.id !== 'quiz:' + q.id; });
                mistakes.push({ id: 'quiz:' + q.id, kind: 'quiz', prompt: q.q, answer: q.full || q.a });
              } else {
                mistakes = mistakes.filter(function (m) { return m.id !== 'quiz:' + q.id; });
              }
              const last = s.quiz === quiz.length - 1;
              Store.saveGuideProgress(guide.id, {
                mistakes: mistakes,
                quizCorrect: last ? s.quizScore : prog.quizCorrect,
                quizTotal: last ? quiz.length : prog.quizTotal,
                quizDone: last ? true : prog.quizDone
              });
              if (last) Store.markTonight('quiz:' + guide.id);
              draw();
            }
          }, choice));
        });
        if (s.revealed) {
          box.appendChild(h('p', { class: s.picked === q.a ? 'safe-note' : 'form-error' }, s.picked === q.a ? 'Yes. That is right.' : 'Not yet. The answer is: ' + (q.full || q.a)));
          box.appendChild(h('button', {
            class: 'btn btn-primary', type: 'button',
            onclick: function () { s.quiz += 1; s.picked = ''; s.revealed = false; draw(); }
          }, s.quiz === quiz.length - 1 ? 'See my score' : 'Next question'));
        }
      }
      function drawMistakes() {
        const prog = Store.guideProgress(guide.id);
        const mistakes = prog.mistakes || [];
        if (!mistakes.length) {
          box.appendChild(h('p', { class: 'sheet-text' }, 'No saved mistakes. Nice. Cards marked Still learning and missed quiz questions show up here.'));
          return;
        }
        mistakes.forEach(function (m) {
          box.appendChild(h('section', { class: 'card' },
            h('p', { class: 'sheet-text' }, m.prompt),
            h('details', null, h('summary', null, 'Show the answer'), h('p', { class: 'sheet-text' }, m.answer)),
            h('button', {
              class: 'btn btn-secondary', type: 'button',
              onclick: function () {
                Store.saveGuideProgress(guide.id, { mistakes: mistakes.filter(function (x) { return x.id !== m.id; }) });
                Store.markTonight('mistake:' + m.id);
                draw();
              }
            }, 'I got this now')));
        });
      }
      draw();
    }
  });
}

/* ---------- Make it my sport. Builds a prompt the kid copies into their own chatbot. The app never sends it. ---------- */

const SportPrompt = (function () {
  const MAX_TOPIC = 300;
  const NAME_WORDS = '[A-Z\\u00C0-\\u00DE][A-Za-z\\u00C0-\\u024F\'.]{1,30}';
  const RULES = [
    { kind: 'email', re: /[A-Za-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[A-Za-z0-9-]+(?:\s*(?:\.|\(dot\)|\[dot\])\s*[A-Za-z0-9-]+)+/gi, put: '' },
    { kind: 'link', re: /\b(?:https?:\/\/|www\.)\S+/gi, put: '' },
    { kind: 'handle', re: /(^|\s)@[A-Za-z0-9_.]{2,30}\b/g, put: '$1' },
    { kind: 'phone', re: /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\b\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g, put: '' },
    { kind: 'phone', re: /\b\d{3}[\s.-]\d{4}\b/g, put: '' },
    { kind: 'number', re: /\b\d{7,}\b/g, put: '' },
    { kind: 'address', re: /\b\d{1,6}\s+(?:[A-Za-z][A-Za-z.'-]*\s+){0,3}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Ln|Lane|Dr|Drive|Ct|Court|Way|Pl|Place|Ter|Terrace|Pkwy|Parkway)\b\.?/gi, put: '' },
    { kind: 'school', re: /\b(?:PS|MS|IS|JHS|HS|P\.S\.|M\.S\.|I\.S\.)\s*\d{1,4}\b/g, put: 'my school' },
    { kind: 'name', re: new RegExp('\\b(?:my name is|my name\'s|me llamo|mi nombre es|i am called|call me|name:|nombre:)\\s*' + NAME_WORDS + '(?:\\s+' + NAME_WORDS + ')?', 'gi'), put: '' },
    { kind: 'name', re: new RegExp('\\b(?:I\'m|I am|soy)\\s+(?=[A-Z])' + NAME_WORDS + '(?:\\s+' + NAME_WORDS + ')?', 'g'), put: '' },
    { kind: 'name', re: new RegExp('\\b(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Coach|Sr|Sra|Srta)\\.?\\s+' + NAME_WORDS + '(?:\\s+' + NAME_WORDS + ')?', 'g'), put: 'my teacher' },
    { kind: 'school', re: new RegExp('\\b(?:' + NAME_WORDS + '\\s+){1,3}(?:High School|Middle School|Elementary|Academy|Prep|School)\\b', 'g'), put: 'my school' }
  ];

  const NAME_SKIP = {
    law: 1, laws: 1, gas: 1, ideal: 1, street: 1, avenue: 1, road: 1, school: 1, high: 1, middle: 1,
    theory: 1, principle: 1, equation: 1, theorem: 1, force: 1, energy: 1, chapter: 1, unit: 1,
    test: 1, quiz: 1, practice: 1, monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1,
    saturday: 1, sunday: 1, january: 1, february: 1, march: 1, april: 1, may: 1, june: 1, july: 1,
    august: 1, september: 1, october: 1, november: 1, december: 1, math: 1, english: 1, science: 1,
    history: 1, reading: 1, spanish: 1, french: 1, art: 1, music: 1, band: 1, newton: 1, boyle: 1,
    charles: 1, dalton: 1, court: 1, park: 1, field: 1, home: 1, game: 1, team: 1, coach: 1,
    combined: 1, algebra: 1, geometry: 1, biology: 1, chemistry: 1, physics: 1
  };

  /* Two capitalized words after "with" (and similar) are treated as a name. School words are left alone. */
  function stripNamePairs(t, removed) {
    return t.replace(/\b(with|for|see|meet)\s+([A-Z][a-z]{1,20})\s+([A-Z][a-z]{1,20})\b/g, function (all, lead, a, b) {
      if (NAME_SKIP[a.toLowerCase()] || NAME_SKIP[b.toLowerCase()]) return all;
      removed.name = (removed.name || 0) + 1;
      return lead;
    });
  }

  /* Tries to take out common personal details. It can miss some. */
  function scrub(text) {
    let t = Store.clean(typeof text === 'string' ? text : '', 2000, false);
    const removed = {};
    RULES.forEach(function (r) {
      t = t.replace(r.re, function () {
        removed[r.kind] = (removed[r.kind] || 0) + 1;
        const args = arguments;
        return r.put.replace('$1', typeof args[1] === 'string' ? args[1] : '');
      });
    });
    t = stripNamePairs(t, removed);
    /* The kid's own saved name, if it shows up. */
    const own = Store.data && Store.data.profile ? Store.data.profile.name.trim() : '';
    if (own.length >= 2) {
      own.split(/\s+/).filter(function (w) { return w.length >= 2; }).forEach(function (w) {
        const re = new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
        t = t.replace(re, function () { removed.name = (removed.name || 0) + 1; return ''; });
      });
    }
    /* Words left hanging after a removal, like "email" or "call me at". */
    t = t.replace(/\bwith\s+at\b/gi, 'at');
    t = t.replace(/\b(?:my\s+)?(?:e-?mail(?: address)?|phone(?: number)?|cell|call(?: me)?|text(?: me)?|number|tel|address|username)\b\s*(?:is|at|:)?\s*(?=[,.;!?]|$)/gi, '');
    t = t.replace(/[<>{}`]/g, ' ').replace(/\s{2,}/g, ' ').replace(/\s+([,.!?;:])/g, '$1');
    t = t.replace(/([,;:])(?:\s*[,;:.])+/g, '$1').replace(/[,;:]\s*\./g, '.').replace(/^[\s,.;:!?]+/, '').replace(/[\s,;:]+$/g, '').replace(/\.{2,}/g, '.').trim();
    if (t.length > MAX_TOPIC) t = t.slice(0, MAX_TOPIC).replace(/\s+\S*$/, '').trim();
    return { text: t, removed: removed };
  }

  function who(thing, other) {
    if (thing === 'basketball') return { as: 'a basketball player', ex: 'basketball' };
    if (thing === 'hockey') return { as: 'a hockey player', ex: 'hockey' };
    if (thing === 'track') return { as: 'a track runner', ex: 'track and field' };
    if (thing === 'volleyball') return { as: 'a volleyball player', ex: 'volleyball' };
    if (thing === 'soccer') return { as: 'a soccer player', ex: 'soccer' };
    if (thing === 'golf') return { as: 'a golfer', ex: 'golf' };
    if (thing === 'tennis') return { as: 'a tennis player', ex: 'tennis' };
    if (thing === 'music') return { as: 'a musician in band', ex: 'music and band' };
    const o = scrub(other || '').text.replace(/[^A-Za-z\u00C0-\u024F &]/g, '').trim().slice(0, 30);
    if (o) return { as: 'someone who loves ' + o, ex: o };
    return { as: 'a student athlete', ex: 'sports' };
  }

  function build(topic, thing, other) {
    const clean = scrub(topic);
    const w = who(thing, other);
    const prompt = 'Explain this to me like I am ' + w.as + ': ' + (clean.text ? '"' + clean.text.replace(/"/g, '\'') + '". ' : 'a topic I will type next. ') +
      'I am a student. Use ' + w.ex + ' examples and plain words. ' +
      'Keep the facts exactly right, and tell me if a comparison stops matching the real idea. ' +
      'Give me: 1. A short explanation. 2. One ' + w.ex + ' comparison. 3. Three practice questions, with the answers at the very end. ' +
      'Do not ask me for my name or any personal information.';
    return { prompt: prompt, topic: clean.text, removed: clean.removed };
  }

  function allowed() {
    if (Labels.college()) return true;
    return !!(Store.data && Store.data.flags.sportPrompts && Store.data.flags.age13);
  }

  return { scrub: scrub, build: build, allowed: allowed, MAX_TOPIC: MAX_TOPIC };
})();

function removedText(removed) {
  const names = { email: 'email', link: 'link', handle: 'username', phone: 'phone number', number: 'ID number', address: 'address', name: 'name', school: 'school name' };
  const parts = Object.keys(removed).map(function (k) { return plural(removed[k], names[k] || 'item'); });
  return parts.length ? 'I tried to take out: ' + listText(parts) + '. Read the question before you copy it. I can miss things.' : '';
}

function sportPromptCard() {
  const f = Store.data.flags;
  const card = h('section', { class: 'card sport-card' }, h('h2', { class: 'card-title' }, Labels.t('sportPrompt')));
  if (Labels.college()) {
    card.appendChild(h('p', { class: 'sheet-text' }, 'Turn any topic into a question for your own AI helper, explained with your sport, club, or style. Full Score never sends it.'));
    card.appendChild(h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: function () { openSportPrompt(''); } }, icon('spark', 22), Labels.t('sportPrompt'))));
    return card;
  }
  if (!f.sportPrompts) {
    card.appendChild(h('p', { class: 'sheet-text' }, 'Turn any topic into a question for your own AI helper, explained with your sport or music. This is for ages 13 and up.'));
    card.appendChild(h('p', { class: 'sheet-text muted' }, 'A parent or guardian can turn this on in Settings.'));
    return card;
  }
  if (!f.age13) {
    let checked = false;
    const go = h('button', {
      class: 'btn btn-primary', type: 'button',
      onclick: function () {
        if (!checked) { toast('Check the box first.'); return; }
        Store.setFlag('age13', true);
        App.refresh();
        openSportPrompt('');
      }
    }, 'Continue');
    card.appendChild(h('p', { class: 'sheet-text' }, 'Turn any topic into a question for your own AI helper, explained with your sport or music.'));
    card.appendChild(h('p', { class: 'small-note' }, 'The box below is your own check. This app cannot tell how old you are.'));
    card.appendChild(h('label', { class: 'switch-line' },
      h('input', { type: 'checkbox', class: 'box', onchange: function (e) { checked = e.target.checked; } }),
      h('span', null, 'I am 13 or older')));
    card.appendChild(h('div', { class: 'btn-row' }, go));
    return card;
  }
  card.appendChild(h('p', { class: 'sheet-text' }, 'Type a topic. I write the question. You paste it into your own ChatGPT or Gemini.'));
  card.appendChild(h('div', { class: 'btn-row' },
    h('button', { class: 'btn btn-primary', type: 'button', onclick: function () { openSportPrompt(''); } }, icon('spark', 22), 'Make it my sport')));
  return card;
}

function copyText(text, fallbackEl) {
  const done = function () { toast('Copied. Paste it into your own ChatGPT or Gemini.'); };
  const manual = function () {
    if (fallbackEl) { fallbackEl.focus(); fallbackEl.select(); }
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (ok) done(); else toast('Press and hold the text to copy it.');
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, manual);
  else manual();
}

function openSportPrompt(startText) {
  if (!SportPrompt.allowed()) { toast(Labels.t('sportPrompt') + ' is turned off.'); return; }
  const p = Store.data.profile;
  const s = { topic: SportPrompt.scrub(startText || '').text, thing: p.thing || 'basketball', other: p.thingOther };
  openSheet({
    title: Labels.t('sportPrompt'),
    page: true,
    docTitle: 'Make it my sport | ' + APP_NAME,
    build: function (body) {
      const out = h('textarea', { class: 'input prompt-out', rows: 8, readonly: true, 'aria-label': 'Your question, ready to copy' });
      const removedLine = h('p', { class: 'sheet-text safe-note', role: 'status', 'aria-live': 'polite' });
      function update() {
        const r = SportPrompt.build(s.topic, s.thing, s.other);
        out.value = r.prompt;
        removedLine.textContent = removedText(r.removed);
        removedLine.hidden = !removedLine.textContent;
        return r;
      }
      body.appendChild(h('p', { class: 'sheet-text' }, 'Type or paste what you are studying. I turn it into a question you can paste into your own AI helper.'));
      body.appendChild(field('What are you studying?', h('textarea', {
        class: 'input', rows: 3, maxlength: SportPrompt.MAX_TOPIC, placeholder: 'Boyle’s law, or how to find the slope of a line', 'data-k': 'topic',
        oninput: function (e) { s.topic = e.target.value; update(); }
      }, s.topic), 'Do not type your name, school, or anything private.'));
      body.appendChild(chipGroup('Explain it like I play', Store.THINGS.map(function (t) {
        return chip(THING_NAMES[t], s.thing === t, function () {
          s.thing = t;
          body.querySelectorAll('[data-k^="pt-"]').forEach(function (b) {
            const on = b.getAttribute('data-k') === 'pt-' + t;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          otherBox.hidden = t !== 'other';
          update();
        }, 'pt-' + t);
      })));
      const otherBox = field('Your thing', h('input', {
        class: 'input', type: 'text', maxlength: 30, value: s.other, placeholder: 'Soccer, dance, art', autocomplete: 'off',
        oninput: function (e) { s.other = e.target.value; update(); }
      }));
      otherBox.hidden = s.thing !== 'other';
      body.appendChild(otherBox);
      body.appendChild(field('Your question', out));
      body.appendChild(removedLine);
      body.appendChild(h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: function () { const r = update(); copyText(r.prompt, out); } }, icon('copy', 22), 'Copy my question')));
      body.appendChild(h('p', { class: 'sheet-text' }, 'Next: open your own ChatGPT or Gemini and paste it in. Full Score does not send anything. It stays on your phone until you paste it.'));
      body.appendChild(h('p', { class: 'small-note' }, 'Read the question before you copy it. The app tries to remove common personal details, but it can miss some. Do not send names, addresses, or your school. AI helpers can be wrong. Check the answer with your notes or your teacher.'));
      update();
    }
  });
}
