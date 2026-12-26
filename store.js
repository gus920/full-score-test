'use strict';
/* Dates and the single data store. All dates are LOCAL "YYYY-MM-DD" strings. */

const Dates = {
  MONTHS: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  MONTHS_LONG: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  DAYS: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  DAYS_LONG: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  pad(n) { return String(n).padStart(2, '0'); },
  ymd(d) { return d.getFullYear() + '-' + Dates.pad(d.getMonth() + 1) + '-' + Dates.pad(d.getDate()); },
  parse(s) {
    const p = String(s).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  },
  valid(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const year = Number(s.slice(0, 4));
    if (year < 2000 || year > 2100) return false;
    return Dates.ymd(Dates.parse(s)) === s;
  },
  validTime(t) { return typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t); },
  today() { return Dates.ymd(new Date()); },
  add(s, n) {
    const d = Dates.parse(s);
    d.setDate(d.getDate() + n);
    return Dates.ymd(d);
  },
  /* Monday = 0 ... Sunday = 6 */
  weekday(s) { return (Dates.parse(s).getDay() + 6) % 7; },
  monday(s) { return Dates.add(s, -Dates.weekday(s)); },
  diff(a, b) {
    const da = Dates.parse(a);
    const db = Dates.parse(b);
    return Math.round((db - da) / 86400000);
  },
  short(s) {
    const d = Dates.parse(s);
    return Dates.MONTHS[d.getMonth()] + ' ' + d.getDate();
  },
  long(s) {
    const d = Dates.parse(s);
    return Dates.DAYS_LONG[Dates.weekday(s)] + ', ' + Dates.MONTHS_LONG[d.getMonth()] + ' ' + d.getDate();
  },
  time(t) {
    if (!Dates.validTime(t)) return '';
    const h = Number(t.slice(0, 2));
    const m = t.slice(3);
    const suffix = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + m + ' ' + suffix;
  },
  range(start, end) {
    const a = Dates.time(start);
    const b = Dates.time(end);
    if (a && b) {
      if (a.slice(-2) === b.slice(-2)) return a.slice(0, -3) + ' to ' + b;
      return a + ' to ' + b;
    }
    return a || '';
  },
  /* "Today", "Tomorrow", "Fri Dec 11" relative to a given today */
  label(s, today) {
    const n = Dates.diff(today, s);
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n === -1) return 'Yesterday';
    return Dates.DAYS[Dates.weekday(s)] + ' ' + Dates.short(s);
  }
};

/* Demo mode only works on this computer or a home or school network, never on the public site. */
function isPrivateHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '::1' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const o = m.slice(1).map(Number);
  if (o.some(function (n) { return n > 255; })) return false;
  return o[0] === 127 || o[0] === 10 || (o[0] === 192 && o[1] === 168) || (o[0] === 172 && o[1] >= 16 && o[1] <= 31);
}

const Store = (function () {
  const SCHEMA = 2;
  const MARKER = 'full-score';
  const OLD_MARKERS = ['gus-game-plan'];
  /* Phone-safe restore cap. Export and restore both use this same byte count. 5 MiB. */
  const MAX_BACKUP_BYTES = 5 * 1048576;
  const LIMITS = { title: 120, name: 40, note: 1000, short: 60, tasks: 3000, events: 3000, tests: 400, cases: 3000, reviews: 300, skips: 400, minutes: 1440, mistakes: 80, guides: 200, links: 20, url: 500 };
  const DEMO = new URLSearchParams(location.search).get('demo') === '1' && isPrivateHost(location.hostname);
  const LEGACY_KEY = 'gusgameplan';
  const LEGACY_DEMO_KEY = 'gusgameplan.demo';
  const LEGACY_BACKUP_KEY = 'gusgameplan.corrupt';

  /* Scope keys by this install path so other pages on the same GitHub Pages host cannot collide. */
  function installPath() {
    try {
      const path = String((location && location.pathname) || '/');
      if (!path || path === '/') return '/';
      if (path.charAt(path.length - 1) === '/') return path;
      const cut = path.lastIndexOf('/');
      return cut >= 0 ? path.slice(0, cut + 1) : '/';
    } catch (err) {
      return '/';
    }
  }
  const PATH_PREFIX = 'full-score::' + installPath() + '::';
  const KEY = PATH_PREFIX + (DEMO ? 'demo' : 'data');
  const BACKUP_KEY = PATH_PREFIX + 'corrupt';
  const DEMO_KEY = PATH_PREFIX + 'demo';
  const ID_RE = /^[A-Za-z0-9-]{1,40}$/;
  const BLOCKED_KEYS = ['__proto__', 'constructor', 'prototype'];
  /* Control characters and text direction tricks. Tab and new line are handled separately. */
  /* Study tab: the "My thing" picker. Flags that may be saved. */
  const THINGS = ['basketball', 'hockey', 'track', 'volleyball', 'soccer', 'golf', 'tennis', 'music', 'other'];
  const LEVELS = ['middle', 'high', 'college'];
  const THEMES = ['navy', 'forest', 'sunset'];
  const FLAG_KEYS = ['offlineToast', 'sportPrompts', 'age13', 'sampleWeek'];
  const SESSION_STEPS = [
    { step: 1, kind: 'learn', title: 'Learn' },
    { step: 2, kind: 'practice', title: 'Practice' },
    { step: 3, kind: 'fix', title: 'Fix mistakes' },
    { step: 4, kind: 'review', title: 'Final review' }
  ];
  const EVENT_TYPES = ['practice', 'game', 'other', 'tutor', 'club', 'job'];
  const REPEAT_TYPES = ['practice', 'other', 'tutor', 'club', 'job'];
  const STUDY_MINUTES = 45;
  const BAD_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200E\u200F\u2028-\u202E\u2066-\u2069]/g;

  let data = null;
  let memoryOnly = false;
  let saveWarned = false;
  let onSaveError = null;
  let recovered = false;
  let loadedRev = null;
  let conflict = false;
  let stale = false;
  let lastWriteOk = true;

  function defaults() {
    return {
      schema: SCHEMA,
      profile: { name: '', sports: '', welcomed: false, thing: '', thingOther: '', calendar: 'google', lang: 'en', level: 'high', theme: 'navy', parentShare: true },
      tasks: [],
      events: [],
      tests: [],
      cases: [],
      reviews: {},
      activeCase: null,
      flags: { offlineToast: false, sportPrompts: false, age13: false, sampleWeek: false },
      streak: { count: 0, lastDay: '', longest: 0 },
      tonight: { date: '', done: [] },
      guides: {},
      focus: null,
      links: [],
      sampleFill: { name: '', sports: '', thing: '' }
    };
  }

  let uidCount = 0;
  function uid() {
    uidCount += 1;
    return Date.now().toString(36) + uidCount.toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* Reads only a real own property, so nothing comes from the prototype chain. */
  function own(obj, key) {
    if (!obj || typeof obj !== 'object' || BLOCKED_KEYS.indexOf(key) >= 0) return undefined;
    return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
  }

  function str(v, max, multiline) {
    if (typeof v !== 'string') return '';
    let s = v.replace(BAD_CHARS, '');
    if (!multiline) s = s.replace(/[\t\r\n]+/g, ' ');
    s = s.trim();
    if (s.length > max) {
      s = s.slice(0, max);
      const last = s.charCodeAt(s.length - 1);
      if (last >= 0xD800 && last <= 0xDBFF) s = s.slice(0, -1);
      s = s.trim();
    }
    return s;
  }

  function cleanId(v) { return typeof v === 'string' && ID_RE.test(v) ? v : ''; }

  function whole(v, min, max, fallback) {
    if (typeof v !== 'number' || !isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, Math.round(v)));
  }

  /* Four study days from the day the plan is made through the day before the test.
     A test today or tomorrow keeps every session on today so the student can still start. */
  function sessionDates(from, testDate) {
    const start = Dates.valid(from) ? from : Dates.today();
    if (!Dates.valid(testDate)) return [start, start, start, start];
    const until = Dates.diff(start, testDate);
    if (until <= 0) return [start, start, start, start];
    const last = until === 1 ? start : Dates.add(testDate, -1);
    const span = Math.max(0, Dates.diff(start, last));
    const offs = [0, Math.round(span / 3), Math.round(2 * span / 3), span];
    for (let i = 1; i < 4; i++) if (offs[i] < offs[i - 1]) offs[i] = offs[i - 1];
    return offs.map(function (n) { return Dates.add(start, n); });
  }

  function buildSessions(testDate, from, previous) {
    const dates = sessionDates(from, testDate);
    const prev = Array.isArray(previous) ? previous : [];
    return SESSION_STEPS.map(function (meta, i) {
      const old = prev.filter(function (s) { return s && s.step === meta.step; })[0];
      const done = !!(old && old.done);
      const startIn = old ? own(old, 'start') : '';
      const endIn = old ? own(old, 'end') : '';
      const start = Dates.validTime(startIn) ? startIn : '';
      const end = start && Dates.validTime(endIn) && endIn > start ? endIn : '';
      return {
        id: old && cleanId(old.id) ? old.id : uid(),
        step: meta.step,
        kind: meta.kind,
        title: meta.title,
        date: dates[i],
        start: start,
        end: end,
        done: done,
        doneOn: done && Dates.valid(old.doneOn) ? old.doneOn : (done ? Dates.today() : '')
      };
    });
  }

  function cleanTask(t) {
    const title = str(own(t, 'title'), LIMITS.title);
    const due = own(t, 'due');
    if (!title || !Dates.valid(due)) return null;
    const doneOn = own(t, 'doneOn');
    const done = own(t, 'done') === true;
    return {
      id: cleanId(own(t, 'id')) || uid(),
      title: title,
      subject: str(own(t, 'subject'), LIMITS.short),
      due: due,
      est: whole(own(t, 'est'), 0, LIMITS.minutes, 0),
      notes: str(own(t, 'notes'), LIMITS.note, true),
      done: done,
      doneOn: done && Dates.valid(doneOn) ? doneOn : '',
      sample: own(t, 'sample') === true
    };
  }

  function cleanEvent(e) {
    const title = str(own(e, 'title'), LIMITS.title);
    const date = own(e, 'date');
    if (!title || !Dates.valid(date)) return null;
    const typeIn = own(e, 'type');
    const type = EVENT_TYPES.indexOf(typeIn) >= 0 ? typeIn : 'other';
    const rawDays = own(e, 'days');
    const days = [];
    if (Array.isArray(rawDays)) {
      rawDays.slice(0, 14).forEach(function (d) {
        if (Number.isInteger(d) && d >= 0 && d <= 6 && days.indexOf(d) < 0) days.push(d);
      });
    }
    const repeat = own(e, 'repeat') === true && days.length > 0;
    const startIn = own(e, 'start');
    const endIn = own(e, 'end');
    const start = Dates.validTime(startIn) ? startIn : '';
    const end = start && Dates.validTime(endIn) && endIn > start ? endIn : '';
    const skips = [];
    const rawSkips = own(e, 'skips');
    if (Array.isArray(rawSkips)) {
      rawSkips.slice(0, LIMITS.skips).forEach(function (d) {
        if (Dates.valid(d) && skips.indexOf(d) < 0) skips.push(d);
      });
    }
    return {
      id: cleanId(own(e, 'id')) || uid(),
      type: type,
      title: title,
      sport: str(own(e, 'sport'), LIMITS.short),
      date: date,
      start: start,
      end: end,
      repeat: repeat,
      days: repeat ? days.sort() : [],
      skips: skips,
      home: own(e, 'home') === 'away' ? 'away' : 'home',
      location: str(own(e, 'location'), LIMITS.short),
      sample: own(e, 'sample') === true
    };
  }

  function cleanSession(s, fallbackDate) {
    const step = whole(own(s, 'step'), 1, 4, 0);
    if (step < 1) return null;
    const meta = SESSION_STEPS[step - 1];
    const date = Dates.valid(own(s, 'date')) ? own(s, 'date') : fallbackDate;
    if (!Dates.valid(date)) return null;
    const done = own(s, 'done') === true;
    const doneOn = own(s, 'doneOn');
    const startIn = own(s, 'start');
    const endIn = own(s, 'end');
    const start = Dates.validTime(startIn) ? startIn : '';
    const end = start && Dates.validTime(endIn) && endIn > start ? endIn : '';
    return {
      id: cleanId(own(s, 'id')) || uid(),
      step: step,
      kind: meta.kind,
      title: meta.title,
      date: date,
      start: start,
      end: end,
      done: done,
      doneOn: done && Dates.valid(doneOn) ? doneOn : ''
    };
  }

  function minutesOf(t) {
    if (!Dates.validTime(t)) return null;
    return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  }

  function timeOf(min) {
    const n = Math.max(0, Math.min((24 * 60) - 1, Math.round(min)));
    return Dates.pad(Math.floor(n / 60)) + ':' + Dates.pad(n % 60);
  }

  function spanOf(start, end) {
    const a = minutesOf(start);
    if (a == null) return null;
    let b = end ? minutesOf(end) : a + 60;
    if (b == null || b <= a) b = a + 60;
    return { start: a, end: b };
  }

  function rangesOverlap(a, b) {
    return !!(a && b && a.start < b.end && b.start < a.end);
  }

  function occursOnEvent(e, day) {
    if (!e || !Dates.valid(day)) return false;
    if (e.repeat) {
      return day >= e.date && e.days.indexOf(Dates.weekday(day)) >= 0 && e.skips.indexOf(day) < 0;
    }
    return e.date === day;
  }

  function eventDays(e, horizon) {
    const days = [];
    if (!e || !Dates.valid(e.date)) return days;
    if (e.repeat && e.days && e.days.length) {
      const limit = horizon || 56;
      for (let i = 0; i < limit; i++) {
        const d = Dates.add(e.date, i);
        if (e.days.indexOf(Dates.weekday(d)) >= 0 && (!e.skips || e.skips.indexOf(d) < 0)) days.push(d);
      }
      return days;
    }
    days.push(e.date);
    return days;
  }

  function busyOnDay(day, skip) {
    const busy = [];
    const skipEvent = skip && skip.eventId;
    const skipSession = skip && skip.sessionId;
    (data && data.events ? data.events : []).forEach(function (e) {
      if (skipEvent && e.id === skipEvent) return;
      if (!occursOnEvent(e, day) || !e.start) return;
      const span = spanOf(e.start, e.end);
      if (span) busy.push(span);
    });
    (data && data.tests ? data.tests : []).forEach(function (t) {
      if (t.done) return;
      if (t.date === day && t.start) {
        const exam = spanOf(t.start, '');
        if (exam) busy.push(exam);
      }
      (t.sessions || []).forEach(function (s) {
        if (skipSession && s.id === skipSession) return;
        if (s.date !== day || !s.start) return;
        const span = spanOf(s.start, s.end);
        if (span) busy.push(span);
      });
    });
    return busy;
  }

  function slotFree(span, busy) {
    for (let i = 0; i < busy.length; i++) {
      if (rangesOverlap(span, busy[i])) return false;
    }
    return true;
  }

  function findFreeSlot(day, duration, skip) {
    const busy = busyOnDay(day, skip);
    const length = duration || STUDY_MINUTES;
    const preferred = [16 * 60, 15 * 60, 17 * 60, 18 * 60, 14 * 60, 19 * 60, 13 * 60, 20 * 60];
    for (let i = 0; i < preferred.length; i++) {
      const span = { start: preferred[i], end: preferred[i] + length };
      if (span.end <= 21 * 60 && slotFree(span, busy)) return { start: timeOf(span.start), end: timeOf(span.end) };
    }
    for (let start = 8 * 60; start + length <= 21 * 60; start += 15) {
      const span = { start: start, end: start + length };
      if (slotFree(span, busy)) return { start: timeOf(span.start), end: timeOf(span.end) };
    }
    return null;
  }

  function placeSessionTimes(sessions) {
    (sessions || []).forEach(function (s) {
      if (!s || s.done) return;
      const slot = findFreeSlot(s.date, STUDY_MINUTES, { sessionId: s.id });
      if (slot) {
        s.start = slot.start;
        s.end = slot.end;
      } else {
        s.start = '';
        s.end = '';
      }
    });
  }

  function replaceTimedStudyTimes() {
    if (!data || !Array.isArray(data.tests)) return;
    data.tests.forEach(function (t) {
      if (t.done) return;
      placeSessionTimes((t.sessions || []).filter(function (s) { return s && !s.done && s.start; }));
    });
  }

  function findEventConflicts(candidate, ignoreId) {
    const hits = [];
    if (!candidate || !candidate.start) return hits;
    const span = spanOf(candidate.start, candidate.end);
    if (!span) return hits;
    eventDays(candidate).forEach(function (day) {
      (data && data.events ? data.events : []).forEach(function (other) {
        if (ignoreId && other.id === ignoreId) return;
        if (!occursOnEvent(other, day) || !other.start) return;
        if (rangesOverlap(span, spanOf(other.start, other.end))) {
          hits.push({ day: day, title: other.title, type: other.type, start: other.start, end: other.end });
        }
      });
      (data && data.tests ? data.tests : []).forEach(function (t) {
        if (t.done || t.date !== day || !t.start) return;
        if (rangesOverlap(span, spanOf(t.start, ''))) {
          hits.push({ day: day, title: t.title, type: 'test', start: t.start, end: '' });
        }
      });
    });
    return hits;
  }

  function durationHours(start, end) {
    const span = spanOf(start, end);
    if (!span) return 0;
    return Math.max(0, span.end - span.start) / 60;
  }

  function weekHours(weekStart) {
    const start = Dates.valid(weekStart) ? Dates.monday(weekStart) : Dates.monday(Dates.today());
    const hours = { classItem: 0, study: 0, tutor: 0, practice: 0, club: 0, job: 0, game: 0, other: 0 };
    for (let i = 0; i < 7; i++) {
      const day = Dates.add(start, i);
      (data.events || []).forEach(function (e) {
        if (!occursOnEvent(e, day) || !e.start) return;
        const h = durationHours(e.start, e.end);
        if (e.type === 'tutor') hours.tutor += h;
        else if (e.type === 'practice') hours.practice += h;
        else if (e.type === 'club') hours.club += h;
        else if (e.type === 'job') hours.job += h;
        else if (e.type === 'game') hours.game += h;
        else if (e.type === 'other' && data.profile.level === 'college') hours.classItem += h;
        else hours.other += h;
      });
      (data.tests || []).forEach(function (t) {
        if (t.done) return;
        (t.sessions || []).forEach(function (s) {
          if (s.date !== day) return;
          hours.study += s.start ? durationHours(s.start, s.end) : STUDY_MINUTES / 60;
        });
      });
    }
    return hours;
  }

  function cleanTest(t) {
    const title = str(own(t, 'title'), LIMITS.title);
    const date = own(t, 'date');
    if (!title || !Dates.valid(date)) return null;
    const done = own(t, 'done') === true;
    const doneOn = own(t, 'doneOn');
    const startIn = own(t, 'start');
    const rawSessions = own(t, 'sessions');
    let sessions = [];
    if (Array.isArray(rawSessions)) {
      rawSessions.slice(0, 8).forEach(function (s) {
        const clean = cleanSession(s, date);
        if (clean && !sessions.some(function (x) { return x.step === clean.step; })) sessions.push(clean);
      });
    }
    if (sessions.length < 4) sessions = buildSessions(date, Dates.today(), sessions);
    sessions.sort(function (a, b) { return a.step - b.step; });
    return {
      id: cleanId(own(t, 'id')) || uid(),
      title: title,
      subject: str(own(t, 'subject'), LIMITS.short),
      date: date,
      start: Dates.validTime(startIn) ? startIn : '',
      notes: str(own(t, 'notes'), LIMITS.note, true),
      done: done,
      doneOn: done && Dates.valid(doneOn) ? doneOn : '',
      sample: own(t, 'sample') === true,
      sessions: sessions
    };
  }

  function cleanStreak(s) {
    return {
      count: whole(own(s, 'count'), 0, 4000, 0),
      lastDay: Dates.valid(own(s, 'lastDay')) ? own(s, 'lastDay') : '',
      longest: whole(own(s, 'longest'), 0, 4000, 0)
    };
  }

  function cleanTonight(t) {
    const date = Dates.valid(own(t, 'date')) ? own(t, 'date') : '';
    const done = [];
    const raw = own(t, 'done');
    if (Array.isArray(raw)) {
      raw.slice(0, 40).forEach(function (id) {
        const clean = str(id, 80);
        if (clean && done.indexOf(clean) < 0) done.push(clean);
      });
    }
    return { date: date, done: date ? done : [] };
  }

  function cleanMistake(m) {
    const id = str(own(m, 'id'), 80);
    const prompt = str(own(m, 'prompt'), LIMITS.note, true);
    if (!id || !prompt) return null;
    const kind = own(m, 'kind') === 'card' ? 'card' : 'quiz';
    return { id: id, kind: kind, prompt: prompt, answer: str(own(m, 'answer'), LIMITS.note, true) };
  }

  function cleanGuideProgress(g) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
    const cards = {};
    const rawCards = own(g, 'cards');
    if (rawCards && typeof rawCards === 'object' && !Array.isArray(rawCards)) {
      Object.keys(rawCards).slice(0, 40).forEach(function (k) {
        const key = str(k, 40);
        const val = own(rawCards, k);
        if (key && (val === 'got' || val === 'learning')) cards[key] = val;
      });
    }
    const mistakes = [];
    const seen = Object.create(null);
    const rawM = own(g, 'mistakes');
    if (Array.isArray(rawM)) {
      rawM.slice(0, LIMITS.mistakes).forEach(function (m) {
        const clean = cleanMistake(m);
        if (!clean || seen[clean.id]) return;
        seen[clean.id] = true;
        mistakes.push(clean);
      });
    }
    return {
      read: own(g, 'read') === true,
      cards: cards,
      quizCorrect: whole(own(g, 'quizCorrect'), 0, 40, 0),
      quizTotal: whole(own(g, 'quizTotal'), 0, 40, 0),
      quizDone: own(g, 'quizDone') === true,
      mistakes: mistakes
    };
  }

  function cleanUrl(v) {
    const raw = str(v, LIMITS.url);
    if (!raw) return '';
    try {
      const u = new URL(raw);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      if (u.username || u.password) return '';
      return u.href;
    } catch (err) {
      return '';
    }
  }

  function cleanLink(item) {
    const label = str(own(item, 'label'), LIMITS.short);
    const url = cleanUrl(own(item, 'url'));
    if (!label || !url) return null;
    return { id: cleanId(own(item, 'id')) || uid(), label: label, url: url };
  }

  function cleanFocus(f) {
    if (!f || typeof f !== 'object') return null;
    const mode = own(f, 'mode') === 'break' ? 'break' : 'focus';
    let state = own(f, 'state');
    state = state === 'running' || state === 'paused' ? state : 'ready';
    const startedAt = whole(own(f, 'startedAt'), 0, 8.64e15, 0);
    if (state === 'running' && !startedAt) state = 'paused';
    const totalMs = mode === 'break' ? 5 * 60000 : 25 * 60000;
    return {
      mode: mode,
      state: state,
      startedAt: state === 'running' ? startedAt : 0,
      accumMs: whole(own(f, 'accumMs'), 0, totalMs, 0),
      breakOn: own(f, 'breakOn') === true,
      logged: own(f, 'logged') === true
    };
  }

  function cleanCase(c) {
    const title = str(own(c, 'title'), LIMITS.title);
    const date = own(c, 'date');
    const guess = whole(own(c, 'guess'), 0, LIMITS.minutes, 0);
    const actual = whole(own(c, 'actual'), 0, LIMITS.minutes, 0);
    if (!title || !Dates.valid(date) || guess < 1 || actual < 1) return null;
    return {
      id: cleanId(own(c, 'id')) || uid(),
      taskId: cleanId(own(c, 'taskId')),
      title: title,
      subject: str(own(c, 'subject'), LIMITS.short),
      guess: guess,
      actual: actual,
      note: str(own(c, 'note'), LIMITS.note),
      date: date,
      at: whole(own(c, 'at'), 0, 8.64e15, 0)
    };
  }

  function cleanReview(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
    const mood = own(r, 'mood');
    return {
      worked: str(own(r, 'worked'), LIMITS.note, true),
      longer: str(own(r, 'longer'), LIMITS.note, true),
      change: str(own(r, 'change'), LIMITS.note, true),
      mood: Number.isInteger(mood) && mood >= 1 && mood <= 5 ? mood : 0,
      savedAt: whole(own(r, 'savedAt'), 0, 8.64e15, 0)
    };
  }

  function cleanActive(a) {
    const title = str(own(a, 'title'), LIMITS.title);
    const guess = whole(own(a, 'guess'), 0, LIMITS.minutes, 0);
    if (!title || guess < 1) return null;
    const stateIn = own(a, 'state');
    let state = stateIn === 'running' || stateIn === 'paused' ? stateIn : 'ready';
    const startedAt = whole(own(a, 'startedAt'), 0, 8.64e15, 0);
    if (state === 'running' && !startedAt) state = 'paused';
    return {
      taskId: cleanId(own(a, 'taskId')),
      title: title,
      subject: str(own(a, 'subject'), LIMITS.short),
      guess: guess,
      state: state,
      startedAt: state === 'running' ? startedAt : 0,
      accumMs: whole(own(a, 'accumMs'), 0, LIMITS.minutes * 60000, 0)
    };
  }

  function cleanList(list, cap, cleaner) {
    const out = [];
    const seen = Object.create(null);
    if (!Array.isArray(list)) return out;
    for (let i = 0; i < list.length && out.length < cap; i++) {
      const item = cleaner(list[i]);
      if (!item || seen[item.id] === true) continue;
      seen[item.id] = true;
      out.push(item);
    }
    return out;
  }

  /* Builds a brand new, clean data object from untrusted input, or returns null.
     Nothing is copied from the input except values that passed a check above. */
  function normalize(raw, needMarker) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (needMarker) {
      const mark = own(raw, 'app');
      if (mark !== MARKER && OLD_MARKERS.indexOf(mark) === -1) return null;
    }
    const schema = own(raw, 'schema');
    if (!Number.isInteger(schema) || schema < 1 || schema > SCHEMA) return null;
    const tasks = own(raw, 'tasks');
    const events = own(raw, 'events');
    const cases = own(raw, 'cases');
    if (!Array.isArray(tasks) || !Array.isArray(events) || !Array.isArray(cases)) return null;
    const tests = own(raw, 'tests');
    if (tests !== undefined && !Array.isArray(tests)) return null;

    const out = defaults();
    const p = own(raw, 'profile');
    const level = LEVELS.indexOf(own(p, 'level')) >= 0 ? own(p, 'level') : 'high';
    const parentShareIn = own(p, 'parentShare');
    out.profile = {
      name: str(own(p, 'name'), LIMITS.name),
      sports: str(own(p, 'sports'), LIMITS.short),
      welcomed: own(p, 'welcomed') === true,
      thing: THINGS.indexOf(own(p, 'thing')) >= 0 ? own(p, 'thing') : '',
      thingOther: str(own(p, 'thingOther'), 30),
      calendar: own(p, 'calendar') === 'apple' ? 'apple' : 'google',
      lang: own(p, 'lang') === 'es' ? 'es' : 'en',
      level: level,
      theme: THEMES.indexOf(own(p, 'theme')) >= 0 ? own(p, 'theme') : 'navy',
      parentShare: parentShareIn === true ? true : parentShareIn === false ? false : level !== 'college'
    };
    out.tasks = cleanList(tasks, LIMITS.tasks, cleanTask);
    out.events = cleanList(events, LIMITS.events, cleanEvent);
    out.tests = cleanList(Array.isArray(tests) ? tests : [], LIMITS.tests, cleanTest);
    out.cases = cleanList(cases, LIMITS.cases, cleanCase);

    const reviews = own(raw, 'reviews');
    if (reviews && typeof reviews === 'object' && !Array.isArray(reviews)) {
      Object.keys(reviews).filter(Dates.valid).sort().reverse().slice(0, LIMITS.reviews).forEach(function (k) {
        const r = cleanReview(own(reviews, k));
        if (r) out.reviews[k] = r;
      });
    }
    out.activeCase = cleanActive(own(raw, 'activeCase'));
    const f = own(raw, 'flags');
    /* The parent switch and the 13 or older check are never taken from a backup file.
       After a restore, a parent turns the switch on again in Settings. */
    out.flags = {
      offlineToast: own(f, 'offlineToast') === true,
      sportPrompts: !needMarker && own(f, 'sportPrompts') === true,
      age13: !needMarker && own(f, 'sportPrompts') === true && own(f, 'age13') === true,
      sampleWeek: own(f, 'sampleWeek') === true
    };
    out.streak = cleanStreak(own(raw, 'streak'));
    out.tonight = cleanTonight(own(raw, 'tonight'));
    out.guides = {};
    const guides = own(raw, 'guides');
    if (guides && typeof guides === 'object' && !Array.isArray(guides)) {
      Object.keys(guides).slice(0, LIMITS.guides).forEach(function (k) {
        if (!/^[a-z0-9-]{1,60}$/.test(k)) return;
        const g = cleanGuideProgress(own(guides, k));
        if (g) out.guides[k] = g;
      });
    }
    out.focus = cleanFocus(own(raw, 'focus'));
    const links = own(raw, 'links');
    out.links = cleanList(Array.isArray(links) ? links : [], LIMITS.links, cleanLink);
    const fill = own(raw, 'sampleFill');
    out.sampleFill = {
      name: str(own(fill, 'name'), LIMITS.name),
      sports: str(own(fill, 'sports'), LIMITS.short),
      thing: THINGS.indexOf(own(fill, 'thing')) >= 0 ? own(fill, 'thing') : ''
    };
    return out;
  }

  /* Storage. Every call is wrapped so a blocked or full browser never breaks the app. */
  function byteLength(text) {
    if (typeof text !== 'string') return 0;
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
    return text.length;
  }

  /* null: nothing stored. number: the revision. 'blocked' or 'unreadable' otherwise. */
  function readStoredRev() {
    let text;
    try {
      text = localStorage.getItem(KEY);
    } catch (err) {
      return 'blocked';
    }
    if (text === null) return null;
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'unreadable';
      return Number.isInteger(parsed.rev) && parsed.rev >= 0 ? parsed.rev : 0;
    } catch (err) {
      return 'unreadable';
    }
  }

  /* force overwrites another tab or an unreadable copy. Otherwise a newer revision wins. */
  function writeNow(force) {
    const remoteRev = readStoredRev();
    if (remoteRev === 'blocked') return false;
    if (!force && (remoteRev === 'unreadable' || (typeof remoteRev === 'number' && loadedRev !== null && remoteRev !== loadedRev))) {
      return 'conflict';
    }
    const base = typeof remoteRev === 'number' ? remoteRev : (typeof loadedRev === 'number' ? loadedRev : 0);
    data.rev = base + 1;
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      loadedRev = data.rev;
      return true;
    } catch (err) {
      return false;
    }
  }

  function warnOnce() {
    if (!saveWarned && onSaveError) {
      saveWarned = true;
      onSaveError('blocked');
    }
  }

  function save() {
    const result = writeNow(false);
    if (result === true) {
      memoryOnly = false;
      conflict = false;
      lastWriteOk = true;
      return true;
    }
    lastWriteOk = false;
    if (result === 'conflict') {
      conflict = true;
      if (onSaveError) onSaveError('conflict');
      return false;
    }
    memoryOnly = true;
    warnOnce();
    return false;
  }

  function keepCorruptCopy(text) {
    try {
      if (localStorage.getItem(BACKUP_KEY) === null) localStorage.setItem(BACKUP_KEY, text);
    } catch (err) { /* no room for a copy, nothing more to do */ }
  }

  function read() {
    let text = null;
    try {
      text = localStorage.getItem(KEY);
    } catch (err) {
      memoryOnly = true;
      return null;
    }
    if (!text) return null;
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      parsed = null;
    }
    const clean = parsed ? normalize(parsed, false) : null;
    if (!clean) {
      recovered = true;
      keepCorruptCopy(text);
      return null;
    }
    const rev = Number.isInteger(parsed.rev) && parsed.rev >= 0 ? parsed.rev : 0;
    clean.rev = rev;
    loadedRev = rev;
    return clean;
  }

  function migrateLegacyKeys() {
    try {
      const legacyMain = DEMO ? LEGACY_DEMO_KEY : LEGACY_KEY;
      if (localStorage.getItem(KEY) === null) {
        const legacy = localStorage.getItem(legacyMain);
        if (legacy !== null) localStorage.setItem(KEY, legacy);
      }
      if (localStorage.getItem(KEY) !== null && localStorage.getItem(legacyMain) !== null) {
        localStorage.removeItem(legacyMain);
      }
      if (localStorage.getItem(BACKUP_KEY) === null) {
        const legacyBackup = localStorage.getItem(LEGACY_BACKUP_KEY);
        if (legacyBackup !== null) localStorage.setItem(BACKUP_KEY, legacyBackup);
      }
      if (localStorage.getItem(BACKUP_KEY) !== null && localStorage.getItem(LEGACY_BACKUP_KEY) !== null) {
        localStorage.removeItem(LEGACY_BACKUP_KEY);
      }
    } catch (err) { /* blocked storage is handled by the later read */ }
  }

  function pullExternal() {
    if (memoryOnly) return false;
    let text = null;
    try {
      text = localStorage.getItem(KEY);
    } catch (err) {
      return false;
    }
    /* Another tab erased the plan. Load a blank copy and do not write it back. */
    if (!text) {
      data = defaults();
      loadedRev = null;
      conflict = false;
      stale = false;
      lastWriteOk = true;
      return true;
    }
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      return false;
    }
    const clean = normalize(parsed, false);
    if (!clean) return false;
    const rev = Number.isInteger(parsed.rev) && parsed.rev >= 0 ? parsed.rev : 0;
    if (rev === loadedRev) return false;
    data = clean;
    data.rev = rev;
    loadedRev = rev;
    conflict = false;
    stale = false;
    lastWriteOk = true;
    return true;
  }

  function seedDemo() {
    const d = defaults();
    const today = Dates.today();
    const mon = Dates.monday(today);
    d.profile = { name: 'Jordan', sports: 'Basketball', welcomed: true, thing: 'basketball', thingOther: '', calendar: 'google', lang: 'en', level: 'high', theme: 'navy', parentShare: true };
    d.flags.offlineToast = true;
    const T = function (title, subject, offset, est, done) {
      return {
        id: uid(),
        title: title,
        subject: subject,
        due: Dates.add(today, offset),
        est: est,
        notes: '',
        done: !!done,
        doneOn: done ? Dates.add(today, Math.min(offset, 0)) : ''
      };
    };
    d.tasks = [
      T('Math worksheet 4.2', 'Math', 0, 30, false),
      T('English essay outline', 'English', 0, 45, true),
      T('Reading log, 20 pages', 'Reading', 0, 20, false),
      T('History chapter 7 questions', 'History', -1, 20, false),
      T('Science lab questions', 'Science', 1, 30, false),
      T('Math quiz review', 'Math', 3, 45, false),
      T('Science vocab cards', 'Science', -2, 15, true)
    ];
    d.events = [
      {
        id: uid(), type: 'practice', title: 'Practice', sport: 'Basketball', date: mon,
        start: '16:00', end: '17:30', repeat: true, days: [0, 2, 4], skips: [], home: 'home', location: '', sample: false
      },
      {
        id: uid(), type: 'game', title: 'Game vs Lakeview', sport: 'Basketball', date: Dates.add(mon, 5),
        start: '10:00', end: '11:30', repeat: false, days: [], skips: [], home: 'home', location: 'Main gym', sample: false
      }
    ];
    d.tests = [cleanTest({
      id: uid(), title: 'Science test: Gas laws', subject: 'Science', date: Dates.add(today, 5),
      start: '', notes: '', done: false, doneOn: '', sample: false,
      sessions: buildSessions(Dates.add(today, 5), today, [])
    })];
    const C = function (title, subject, daysAgo, guess, actual, note) {
      return {
        id: uid(),
        taskId: '', title: title, subject: subject, guess: guess, actual: actual, note: note,
        date: Dates.add(today, -daysAgo), at: Date.now() - daysAgo * 86400000
      };
    };
    d.cases = [
      C('Math worksheet 4.1', 'Math', 6, 20, 34, 'Word problems took a while.'),
      C('English paragraph', 'English', 5, 30, 45, ''),
      C('Math practice set', 'Math', 3, 15, 22, 'I kept checking my work.'),
      C('Science reading', 'Science', 2, 25, 24, ''),
      C('History notes', 'History', 1, 20, 31, 'Phone breaks.')
    ];
    d.reviews[Dates.add(mon, -7)] = {
      worked: 'Starting homework before practice.',
      longer: 'Math word problems.',
      change: 'Guess a little higher on math.',
      mood: 4,
      savedAt: Date.now() - 7 * 86400000
    };
    return d;
  }

  function summarize(d) {
    return {
      homework: d.tasks.length,
      tests: (d.tests || []).length,
      practices: d.events.filter(function (e) { return e.type === 'practice'; }).length,
      games: d.events.filter(function (e) { return e.type === 'game'; }).length,
      tutors: d.events.filter(function (e) { return e.type === 'tutor'; }).length,
      clubs: d.events.filter(function (e) { return e.type === 'club'; }).length,
      jobs: d.events.filter(function (e) { return e.type === 'job'; }).length,
      other: d.events.filter(function (e) { return e.type === 'other'; }).length,
      cases: d.cases.length,
      reviews: Object.keys(d.reviews).length,
      links: (d.links || []).length
    };
  }

  return {
    DEMO: DEMO,
    LIMITS: LIMITS,
    MAX_BACKUP_BYTES: MAX_BACKUP_BYTES,
    init(errorCallback) {
      onSaveError = errorCallback;
      migrateLegacyKeys();
      if (DEMO) {
        data = seedDemo();
        loadedRev = null;
        if (writeNow(true) !== true) {
          memoryOnly = true;
          lastWriteOk = false;
          warnOnce();
        }
        return data;
      }
      const existing = read();
      if (existing) {
        data = existing;
        if (memoryOnly) {
          lastWriteOk = false;
          warnOnce();
        } else {
          /* Rewrite the same text so a blocked browser is noticed without changing the revision. */
          try {
            localStorage.setItem(KEY, localStorage.getItem(KEY));
          } catch (err) {
            memoryOnly = true;
            lastWriteOk = false;
            warnOnce();
          }
        }
      } else {
        data = defaults();
        loadedRev = null;
        if (memoryOnly) {
          lastWriteOk = false;
          warnOnce();
        } else if (writeNow(!!recovered) !== true) {
          memoryOnly = true;
          lastWriteOk = false;
          warnOnce();
        }
      }
      if (recovered && onSaveError) onSaveError('recovered');
      return data;
    },
    get data() { return data; },
    uid: uid,
    save: save,
    memoryOnly() { return memoryOnly; },
    lastWriteOk() { return lastWriteOk; },
    hasConflict() { return conflict; },
    isStale() { return stale; },
    markStale() { stale = true; },
    storageKey() { return KEY; },
    storageKeys() { return [KEY, BACKUP_KEY, DEMO_KEY, LEGACY_KEY, LEGACY_DEMO_KEY, LEGACY_BACKUP_KEY]; },
    installPath: installPath,
    linkHost(url) {
      try { return new URL(String(url || '')).hostname || ''; } catch (err) { return ''; }
    },
    linkIsHttp(url) {
      try { return new URL(String(url || '')).protocol === 'http:'; } catch (err) { return false; }
    },
    bytes: byteLength,
    pullExternal: pullExternal,
    remoteNewer() {
      if (memoryOnly) return false;
      const rev = readStoredRev();
      return typeof rev === 'number' && loadedRev !== null && rev !== loadedRev;
    },
    keepMine() {
      const result = writeNow(true);
      if (result === true) {
        memoryOnly = false;
        conflict = false;
        stale = false;
        lastWriteOk = true;
        return true;
      }
      memoryOnly = true;
      lastWriteOk = false;
      warnOnce();
      return false;
    },

    updateProfile(name, sports) {
      data.profile.name = str(name, LIMITS.name);
      data.profile.sports = str(sports, LIMITS.short);
      data.profile.welcomed = true;
      save();
    },
    setFlag(key, value) {
      if (FLAG_KEYS.indexOf(key) < 0) return;
      data.flags[key] = value === true;
      /* Turning the parent switch off also clears the 13 or older check. */
      if (key === 'sportPrompts' && value !== true) data.flags.age13 = false;
      if (key === 'age13' && !data.flags.sportPrompts) data.flags.age13 = false;
      save();
    },
    THINGS: THINGS,
    LEVELS: LEVELS,
    THEMES: THEMES,
    SESSION_STEPS: SESSION_STEPS,
    EVENT_TYPES: EVENT_TYPES,
    REPEAT_TYPES: REPEAT_TYPES,
    sessionDates: sessionDates,
    buildSessions: buildSessions,
    findEventConflicts: findEventConflicts,
    weekHours: weekHours,
    canRepeat(type) { return REPEAT_TYPES.indexOf(type) >= 0; },
    setCalendar(value) {
      data.profile.calendar = value === 'apple' ? 'apple' : 'google';
      save();
    },
    calendarPref() {
      return data && data.profile && data.profile.calendar === 'apple' ? 'apple' : 'google';
    },
    setLang(value) {
      data.profile.lang = value === 'es' ? 'es' : 'en';
      save();
    },
    langPref() {
      return data && data.profile && data.profile.lang === 'es' ? 'es' : 'en';
    },
    setThing(thing, other) {
      data.profile.thing = THINGS.indexOf(thing) >= 0 ? thing : '';
      data.profile.thingOther = data.profile.thing === 'other' ? str(other, 30) : '';
      save();
    },
    setLevel(value) {
      const level = LEVELS.indexOf(value) >= 0 ? value : 'high';
      data.profile.level = level;
      if (level === 'college') data.profile.parentShare = false;
      else data.profile.parentShare = true;
      save();
    },
    levelPref() {
      return data && data.profile && LEVELS.indexOf(data.profile.level) >= 0 ? data.profile.level : 'high';
    },
    setTheme(value) {
      data.profile.theme = THEMES.indexOf(value) >= 0 ? value : 'navy';
      save();
    },
    themePref() {
      return data && data.profile && THEMES.indexOf(data.profile.theme) >= 0 ? data.profile.theme : 'navy';
    },
    setParentShare(value) {
      data.profile.parentShare = value === true;
      save();
    },
    parentShareOn() {
      if (!data || !data.profile) return true;
      if (data.profile.parentShare === true) return true;
      if (data.profile.parentShare === false) return false;
      return data.profile.level !== 'college';
    },
    clean: str,

    /* tasks. Save methods return the clean item, or null if it was invalid or the list is full. */
    saveTask(task) {
      const prev = task && cleanId(task.id) ? Store.task(task.id) : null;
      if (prev && task.sample !== true && task.sample !== false) task = Object.assign({}, task, { sample: prev.sample });
      const clean = cleanTask(task);
      if (!clean) return null;
      const i = data.tasks.findIndex(function (t) { return t.id === clean.id; });
      if (i >= 0) data.tasks[i] = clean;
      else if (data.tasks.length >= LIMITS.tasks) return null;
      else data.tasks.push(clean);
      save();
      return clean;
    },
    task(id) { return data.tasks.find(function (t) { return t.id === id; }) || null; },
    removeTask(id) {
      data.tasks = data.tasks.filter(function (t) { return t.id !== id; });
      save();
    },
    setTaskDone(id, done) {
      const t = Store.task(id);
      if (!t) return;
      t.done = done === true;
      t.doneOn = t.done ? Dates.today() : '';
      save();
    },

    /* events */
    saveEvent(ev) {
      const prev = ev && cleanId(ev.id) ? Store.event(ev.id) : null;
      if (prev && ev.sample !== true && ev.sample !== false) ev = Object.assign({}, ev, { sample: prev.sample });
      const clean = cleanEvent(ev);
      if (!clean) return null;
      const i = data.events.findIndex(function (e) { return e.id === clean.id; });
      if (i >= 0) data.events[i] = clean;
      else if (data.events.length >= LIMITS.events) return null;
      else data.events.push(clean);
      replaceTimedStudyTimes();
      save();
      return clean;
    },
    event(id) { return data.events.find(function (e) { return e.id === id; }) || null; },
    removeEvent(id) {
      data.events = data.events.filter(function (e) { return e.id !== id; });
      replaceTimedStudyTimes();
      save();
    },
    skipEventDay(id, day) {
      const e = Store.event(id);
      if (e && Dates.valid(day) && e.skips.indexOf(day) < 0 && e.skips.length < LIMITS.skips) {
        e.skips.push(day);
        replaceTimedStudyTimes();
        save();
      }
    },

    /* tests and the 4-session study plan */
    saveTest(test) {
      const incoming = test && typeof test === 'object' ? test : {};
      const prev = cleanId(own(incoming, 'id')) ? Store.test(incoming.id) : null;
      const dateChanged = !prev || prev.date !== incoming.date;
      const sessions = dateChanged
        ? buildSessions(incoming.date, Dates.today(), prev ? prev.sessions : incoming.sessions)
        : (prev ? prev.sessions : incoming.sessions);
      const clean = cleanTest({
        id: incoming.id,
        title: incoming.title,
        subject: incoming.subject,
        date: incoming.date,
        start: incoming.start,
        notes: incoming.notes,
        done: incoming.done,
        doneOn: incoming.doneOn,
        sample: incoming.sample === true || (prev && prev.sample),
        sessions: sessions
      });
      if (!clean) return null;
      const i = data.tests.findIndex(function (t) { return t.id === clean.id; });
      if (i >= 0) data.tests[i] = clean;
      else if (data.tests.length >= LIMITS.tests) return null;
      else data.tests.push(clean);
      if (!prev || dateChanged) placeSessionTimes(clean.sessions);
      save();
      return clean;
    },
    test(id) { return data.tests.find(function (t) { return t.id === id; }) || null; },
    removeTest(id) {
      data.tests = data.tests.filter(function (t) { return t.id !== id; });
      save();
    },
    setTestDone(id, done) {
      const t = Store.test(id);
      if (!t) return;
      t.done = done === true;
      t.doneOn = t.done ? Dates.today() : '';
      save();
    },
    setSessionDone(testId, sessionId, done) {
      const t = Store.test(testId);
      if (!t) return null;
      const s = t.sessions.filter(function (x) { return x.id === sessionId; })[0];
      if (!s) return null;
      s.done = done === true;
      s.doneOn = s.done ? Dates.today() : '';
      save();
      if (s.done) Store.markStudyDay();
      return s;
    },
    testsOn(day) {
      return data.tests.filter(function (t) { return t.date === day; });
    },
    sessionsOn(day) {
      const out = [];
      data.tests.forEach(function (t) {
        if (t.done) return;
        t.sessions.forEach(function (s) {
          if (s.date === day) out.push({ test: t, session: s });
        });
      });
      return out;
    },
    upcomingTests(from) {
      const day = Dates.valid(from) ? from : Dates.today();
      return data.tests.filter(function (t) { return !t.done && t.date >= day; }).sort(function (a, b) {
        return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
      });
    },

    /* streak and tonight */
    tonightState() {
      const today = Dates.today();
      if (!data.tonight || data.tonight.date !== today) data.tonight = { date: today, done: [] };
      return data.tonight;
    },
    markTonight(id) {
      const key = str(id, 80);
      if (!key) return;
      const tonight = Store.tonightState();
      if (tonight.done.indexOf(key) < 0) tonight.done.push(key);
      save();
      Store.markStudyDay();
    },
    tonightDone(id) {
      return Store.tonightState().done.indexOf(id) >= 0;
    },
    markStudyDay() {
      const today = Dates.today();
      const s = data.streak || { count: 0, lastDay: '', longest: 0 };
      if (s.lastDay === today) {
        data.streak = s;
        save();
        return s;
      }
      const yesterday = Dates.add(today, -1);
      s.count = s.lastDay === yesterday ? s.count + 1 : 1;
      s.lastDay = today;
      if (s.count > s.longest) s.longest = s.count;
      data.streak = s;
      save();
      return s;
    },
    streakNow() {
      const s = data.streak || { count: 0, lastDay: '', longest: 0 };
      const today = Dates.today();
      if (!s.lastDay) return { count: 0, lastDay: '', longest: s.longest || 0, alive: false };
      if (s.lastDay === today || s.lastDay === Dates.add(today, -1)) {
        return { count: s.count, lastDay: s.lastDay, longest: s.longest, alive: true };
      }
      return { count: 0, lastDay: s.lastDay, longest: s.longest, alive: false };
    },

    /* study guide progress */
    guideProgress(id) {
      return data.guides[id] || cleanGuideProgress({});
    },
    saveGuideProgress(id, patch) {
      if (!/^[a-z0-9-]{1,60}$/.test(id)) return null;
      const cur = Store.guideProgress(id);
      const next = cleanGuideProgress({
        read: patch && patch.read !== undefined ? patch.read : cur.read,
        cards: patch && patch.cards ? patch.cards : cur.cards,
        quizCorrect: patch && patch.quizCorrect !== undefined ? patch.quizCorrect : cur.quizCorrect,
        quizTotal: patch && patch.quizTotal !== undefined ? patch.quizTotal : cur.quizTotal,
        quizDone: patch && patch.quizDone !== undefined ? patch.quizDone : cur.quizDone,
        mistakes: patch && patch.mistakes ? patch.mistakes : cur.mistakes
      });
      data.guides[id] = next;
      save();
      return next;
    },

    /* 25-minute focus timer */
    setFocus(f) { data.focus = f ? cleanFocus(f) : null; save(); },

    /* saved schedule links */
    saveLink(link) {
      const clean = cleanLink(link);
      if (!clean) return null;
      if (!data.links) data.links = [];
      const i = data.links.findIndex(function (x) { return x.id === clean.id; });
      if (i >= 0) data.links[i] = clean;
      else if (data.links.length >= LIMITS.links) return null;
      else data.links.push(clean);
      save();
      return clean;
    },
    removeLink(id) {
      data.links = (data.links || []).filter(function (x) { return x.id !== id; });
      save();
    },
    cleanUrl: cleanUrl,

    /* sample week */
    clearSample() {
      data.tasks = data.tasks.filter(function (t) { return !t.sample; });
      data.events = data.events.filter(function (e) { return !e.sample; });
      data.tests = data.tests.filter(function (t) { return !t.sample; });
      const fill = data.sampleFill || { name: '', sports: '', thing: '' };
      if (fill.name && data.profile.name === fill.name) data.profile.name = '';
      if (fill.sports && data.profile.sports === fill.sports) data.profile.sports = '';
      if (fill.thing && data.profile.thing === fill.thing) data.profile.thing = '';
      data.sampleFill = { name: '', sports: '', thing: '' };
      data.flags.sampleWeek = false;
      save();
    },
    loadSample(bundle) {
      if (!bundle || typeof bundle !== 'object') return false;
      Store.clearSample();
      (bundle.tasks || []).forEach(function (t) { t.sample = true; Store.saveTask(t); });
      (bundle.events || []).forEach(function (e) { e.sample = true; Store.saveEvent(e); });
      (bundle.tests || []).forEach(function (t) { t.sample = true; Store.saveTest(t); });
      data.sampleFill = { name: '', sports: '', thing: '' };
      if (bundle.profile) {
        if (bundle.profile.name && !data.profile.name) {
          data.profile.name = str(bundle.profile.name, LIMITS.name);
          data.sampleFill.name = data.profile.name;
        }
        if (bundle.profile.sports && !data.profile.sports) {
          data.profile.sports = str(bundle.profile.sports, LIMITS.short);
          data.sampleFill.sports = data.profile.sports;
        }
        if (bundle.profile.thing && !data.profile.thing && THINGS.indexOf(bundle.profile.thing) >= 0) {
          data.profile.thing = bundle.profile.thing;
          data.sampleFill.thing = data.profile.thing;
        }
      }
      data.profile.welcomed = true;
      data.flags.sampleWeek = true;
      save();
      return true;
    },

    /* queries */
    occursOn(e, day) {
      if (e.repeat) {
        return day >= e.date && e.days.indexOf(Dates.weekday(day)) >= 0 && e.skips.indexOf(day) < 0;
      }
      return e.date === day;
    },
    eventsOn(day) {
      return data.events.filter(function (e) { return Store.occursOn(e, day); }).sort(function (a, b) {
        const sa = a.start || '99:99';
        const sb = b.start || '99:99';
        return sa < sb ? -1 : sa > sb ? 1 : 0;
      });
    },
    tasksDueOn(day) {
      return data.tasks.filter(function (t) { return t.due === day; });
    },

    /* Time Detective */
    setActive(a) { data.activeCase = a ? cleanActive(a) : null; save(); },
    addCase(c) {
      const clean = cleanCase(c);
      if (!clean) return null;
      if (data.cases.length >= LIMITS.cases) data.cases.splice(0, data.cases.length - LIMITS.cases + 1);
      data.cases.push(clean);
      save();
      return clean;
    },
    updateCaseNote(id, note) {
      const c = data.cases.find(function (x) { return x.id === id; });
      if (c) { c.note = str(note, LIMITS.note); save(); }
    },

    /* reviews */
    saveReview(weekKey, r) {
      const clean = cleanReview(r);
      if (!clean || !Dates.valid(weekKey)) return null;
      clean.savedAt = Date.now();
      data.reviews[weekKey] = clean;
      const keys = Object.keys(data.reviews).sort().reverse();
      keys.slice(LIMITS.reviews).forEach(function (k) { delete data.reviews[k]; });
      save();
      return clean;
    },

    /* backup, restore, erase */
    exportJson() {
      const out = { app: MARKER };
      Object.keys(data).forEach(function (k) {
        if (k === 'rev') return;
        out[k] = data[k];
      });
      out.activeCase = null;
      return JSON.stringify(out, null, 2);
    },
    /* Returns {ok: true, data} or {ok: false, reason}. The text is only ever parsed as data.
       Size is UTF-8 bytes, the same number a file picker reports. */
    parseBackup(text) {
      if (typeof text !== 'string' || byteLength(text) > MAX_BACKUP_BYTES) return { ok: false, reason: 'size' };
      let raw;
      try { raw = JSON.parse(text); } catch (err) { return { ok: false, reason: 'format' }; }
      if (raw && typeof raw === 'object' && Number.isInteger(own(raw, 'schema')) && own(raw, 'schema') > SCHEMA) return { ok: false, reason: 'newer' };
      const clean = normalize(raw, true);
      return clean ? { ok: true, data: clean } : { ok: false, reason: 'format' };
    },
    summarize: summarize,
    /* All or nothing. Success means the browser stored the new copy. */
    replaceAll(clean) {
      const previous = data;
      const previousRev = loadedRev;
      const previousMemory = memoryOnly;
      const previousConflict = conflict;
      data = clean;
      data.profile.welcomed = true;
      data.activeCase = null;
      const result = writeNow(false);
      if (result !== true) {
        data = previous;
        loadedRev = previousRev;
        memoryOnly = previousMemory;
        conflict = result === 'conflict' ? true : previousConflict;
        lastWriteOk = false;
        if (result === 'conflict') {
          if (onSaveError) onSaveError('conflict');
        } else {
          memoryOnly = true;
          warnOnce();
        }
        return false;
      }
      memoryOnly = false;
      conflict = false;
      stale = false;
      lastWriteOk = true;
      return true;
    },
    /* Drop this app's Cache Storage entries. Other projects on the same host are left alone. */
    clearOwnedCaches() {
      if (typeof caches === 'undefined' || !caches.keys) return Promise.resolve(true);
      const path = installPath();
      return caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (name) {
          if (typeof name !== 'string' || name.indexOf('full-score-') !== 0) return false;
          const split = name.indexOf('::');
          if (split < 0) return /^full-score-(ocr-)?v\d+$/.test(name);
          return name.slice(split + 2) === path;
        }).map(function (name) { return caches.delete(name); }));
      }).then(function () { return true; }, function () { return false; });
    },
    /* True only when the old copy was removed from browser storage. */
    eraseAll() {
      try {
        localStorage.removeItem(KEY);
        localStorage.removeItem(BACKUP_KEY);
        localStorage.removeItem(DEMO_KEY);
        localStorage.removeItem(LEGACY_KEY);
        localStorage.removeItem(LEGACY_DEMO_KEY);
        localStorage.removeItem(LEGACY_BACKUP_KEY);
      } catch (err) {
        memoryOnly = true;
        lastWriteOk = false;
        warnOnce();
        return false;
      }
      data = defaults();
      loadedRev = null;
      conflict = false;
      stale = false;
      const result = writeNow(true);
      if (result === true) {
        memoryOnly = false;
        lastWriteOk = true;
      } else {
        memoryOnly = true;
        lastWriteOk = false;
        warnOnce();
      }
      return true;
    }
  };
})();
