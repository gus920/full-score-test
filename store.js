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
  const SCHEMA = 1;
  const MARKER = 'full-score';
  const OLD_MARKERS = ['gus-game-plan'];
  /* Big enough for every list the app allows, including long notes in several languages.
     Export and restore both use this same byte count. 64 MiB. */
  const MAX_BACKUP_BYTES = 64 * 1048576;
  const LIMITS = { title: 120, name: 40, note: 1000, short: 60, tasks: 3000, events: 3000, cases: 3000, reviews: 300, skips: 400, minutes: 1440 };
  const DEMO = new URLSearchParams(location.search).get('demo') === '1' && isPrivateHost(location.hostname);
  const KEY = DEMO ? 'gusgameplan.demo' : 'gusgameplan';
  const BACKUP_KEY = 'gusgameplan.corrupt';
  const ID_RE = /^[A-Za-z0-9-]{1,40}$/;
  const BLOCKED_KEYS = ['__proto__', 'constructor', 'prototype'];
  /* Control characters and text direction tricks. Tab and new line are handled separately. */
  /* Study tab: the "My thing" picker. Flags that may be saved. */
  const THINGS = ['basketball', 'hockey', 'track', 'volleyball', 'soccer', 'golf', 'tennis', 'music', 'other'];
  const FLAG_KEYS = ['offlineToast', 'sportPrompts', 'age13'];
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
      profile: { name: '', sports: '', welcomed: false, thing: '', thingOther: '', calendar: 'google', lang: 'en' },
      tasks: [],
      events: [],
      cases: [],
      reviews: {},
      activeCase: null,
      flags: { offlineToast: false, sportPrompts: false, age13: false }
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
      doneOn: done && Dates.valid(doneOn) ? doneOn : ''
    };
  }

  function cleanEvent(e) {
    const title = str(own(e, 'title'), LIMITS.title);
    const date = own(e, 'date');
    if (!title || !Dates.valid(date)) return null;
    const typeIn = own(e, 'type');
    const type = typeIn === 'practice' || typeIn === 'game' ? typeIn : 'other';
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
      location: str(own(e, 'location'), LIMITS.short)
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

    const out = defaults();
    const p = own(raw, 'profile');
    out.profile = {
      name: str(own(p, 'name'), LIMITS.name),
      sports: str(own(p, 'sports'), LIMITS.short),
      welcomed: own(p, 'welcomed') === true,
      thing: THINGS.indexOf(own(p, 'thing')) >= 0 ? own(p, 'thing') : '',
      thingOther: str(own(p, 'thingOther'), 30),
      calendar: own(p, 'calendar') === 'apple' ? 'apple' : 'google',
      lang: own(p, 'lang') === 'es' ? 'es' : 'en'
    };
    out.tasks = cleanList(tasks, LIMITS.tasks, cleanTask);
    out.events = cleanList(events, LIMITS.events, cleanEvent);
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
      age13: !needMarker && own(f, 'sportPrompts') === true && own(f, 'age13') === true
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

  function pullExternal() {
    if (memoryOnly) return false;
    let text = null;
    try {
      text = localStorage.getItem(KEY);
    } catch (err) {
      return false;
    }
    if (!text) return false;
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
    d.profile = { name: 'Jordan', sports: 'Basketball', welcomed: true, thing: 'basketball', thingOther: '', calendar: 'google', lang: 'en' };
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
        start: '16:00', end: '17:30', repeat: true, days: [0, 2, 4], skips: [], home: 'home', location: ''
      },
      {
        id: uid(), type: 'game', title: 'Game vs Lakeview', sport: 'Basketball', date: Dates.add(mon, 5),
        start: '10:00', end: '11:30', repeat: false, days: [], skips: [], home: 'home', location: 'Main gym'
      }
    ];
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
      practices: d.events.filter(function (e) { return e.type === 'practice'; }).length,
      games: d.events.filter(function (e) { return e.type === 'game'; }).length,
      other: d.events.filter(function (e) { return e.type === 'other'; }).length,
      cases: d.cases.length,
      reviews: Object.keys(d.reviews).length
    };
  }

  return {
    DEMO: DEMO,
    LIMITS: LIMITS,
    MAX_BACKUP_BYTES: MAX_BACKUP_BYTES,
    init(errorCallback) {
      onSaveError = errorCallback;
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
    clean: str,

    /* tasks. Save methods return the clean item, or null if it was invalid or the list is full. */
    saveTask(task) {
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
      const clean = cleanEvent(ev);
      if (!clean) return null;
      const i = data.events.findIndex(function (e) { return e.id === clean.id; });
      if (i >= 0) data.events[i] = clean;
      else if (data.events.length >= LIMITS.events) return null;
      else data.events.push(clean);
      save();
      return clean;
    },
    event(id) { return data.events.find(function (e) { return e.id === id; }) || null; },
    removeEvent(id) {
      data.events = data.events.filter(function (e) { return e.id !== id; });
      save();
    },
    skipEventDay(id, day) {
      const e = Store.event(id);
      if (e && Dates.valid(day) && e.skips.indexOf(day) < 0 && e.skips.length < LIMITS.skips) { e.skips.push(day); save(); }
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
    /* True only when the old copy was removed from browser storage. */
    eraseAll() {
      try {
        localStorage.removeItem(KEY);
        localStorage.removeItem(BACKUP_KEY);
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
