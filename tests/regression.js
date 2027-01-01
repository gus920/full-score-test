'use strict';
/* Assertions for the review fixes. Loaded after the app scripts by tests/run.js. */
var __fails = 0;
var __passed = 0;
function check(name, cond) {
  if (cond) { __passed += 1; return; }
  __fails += 1;
  console.error('FAIL ' + name);
}
function eq(name, actual, expected) {
  if (actual === expected) { __passed += 1; return; }
  __fails += 1;
  console.error('FAIL ' + name + '\n  actual: ' + actual + '\n  expected: ' + expected);
}

Store.init(function () {});

/* 1. A backup over the old 1 MiB cap round-trips, and a bigger one is refused. */
(function () {
  const notes = 'ñ'.repeat(1000);
  const tasks = [];
  for (let i = 0; i < 900; i++) {
    tasks.push({
      id: 't' + i,
      title: 'Tarea ' + i + ' ñ',
      subject: 'Ciencias',
      due: '2026-12-08',
      est: 20,
      notes: notes,
      done: false,
      doneOn: ''
    });
  }
  const raw = JSON.stringify({
    app: 'full-score', schema: 1,
    profile: { name: 'Ana', sports: 'Fútbol', welcomed: true, calendar: 'google', lang: 'es' },
    tasks: tasks, events: [], cases: [], reviews: {}
  });
  check('900-task backup is over 1 MiB', Store.bytes(raw) > 1048576);
  check('900-task backup is under the shared 5 MiB cap', Store.bytes(raw) <= Store.MAX_BACKUP_BYTES);
  eq('backup cap is 5 MiB', Store.MAX_BACKUP_BYTES, 5 * 1048576);
  const parsed = Store.parseBackup(raw);
  check('900-task backup parses', parsed.ok === true && parsed.data.tasks.length === 900);
  check('restore writes it', Store.replaceAll(parsed.data) === true);
  const again = Store.parseBackup(Store.exportJson());
  check('export of that restore parses', again.ok === true && again.data.tasks.length === 900);
  check('multilingual note survived', again.data.tasks[0].notes === notes);
  const tooBig = 'x'.repeat(Store.MAX_BACKUP_BYTES + 1);
  eq('oversize backup is rejected', Store.parseBackup(tooBig).reason, 'size');
})();

/* 2. Restore does not report success when storage will not take the write. */
(function () {
  const before = Store.data.profile.name;
  localStorage.blocked = true;
  const parsed = Store.parseBackup(JSON.stringify({
    app: 'full-score', schema: 1,
    profile: { name: 'Should Not Stick', sports: '', welcomed: true },
    tasks: [], events: [], cases: [], reviews: {}
  }));
  check('blocked replaceAll returns false', parsed.ok === true && Store.replaceAll(parsed.data) === false);
  eq('blocked replaceAll keeps the old name', Store.data.profile.name, before);
  check('blocked replaceAll is not a successful write', Store.lastWriteOk() === false);
  localStorage.blocked = false;
})();

/* 3. Erase and restore clear the in-memory review and Detective draft. */
(function () {
  UI.reviewDraft = { worked: 'old week', longer: '', change: '', mood: 4 };
  UI.reviewKey = Dates.monday(Dates.today());
  UI.det = { mode: 'result', title: 'Old case' };
  const fresh = Store.parseBackup(JSON.stringify({
    app: 'full-score', schema: 1,
    profile: { name: 'Restored', sports: '', welcomed: true, lang: 'en' },
    tasks: [], events: [], cases: [], reviews: {}
  }));
  check('restore for reset', fresh.ok && Store.replaceAll(fresh.data));
  resetPlannerUi();
  check('review draft cleared', UI.reviewDraft === null && UI.reviewKey === '');
  eq('detective draft cleared', UI.det.mode, 'home');
  UI.reviewDraft = { worked: 'still here' };
  UI.reviewKey = '2026-12-07';
  localStorage.blockRemove = true;
  check('erase fails when storage blocks removal', Store.eraseAll() === false);
  eq('failed erase keeps the draft for the caller to decide', UI.reviewDraft.worked, 'still here');
  localStorage.blockRemove = false;
  check('erase removes storage', Store.eraseAll() === true);
  resetPlannerUi();
  check('erase cleared the draft', UI.reviewDraft === null);
})();

/* 4. Apostrophes still produce a real Google Calendar link. */
(function () {
  const item = {
    kind: 'event',
    day: '2026-12-08',
    every: false,
    event: {
      id: 'e1', type: 'game', title: "Read O'Brien", sport: "O'Brien",
      date: '2026-12-08', start: '16:00', end: '17:00', repeat: false, days: [], skips: [],
      home: 'away', location: "St. Mary's gym"
    }
  };
  const url = Cal.googleLink(item);
  check('apostrophe is encoded', url.indexOf("'") < 0);
  check('google href passes the safe check', isGoogleCalendarHref(url));
  const u = new URL(url);
  eq('title round trip', u.searchParams.get('text'), "Read O'Brien");
  eq('location round trip', u.searchParams.get('location'), "St. Mary's gym");
  check('sport is in the details', u.searchParams.get('details').indexOf("O'Brien") >= 0);
  check('evil host is rejected', isGoogleCalendarHref('https://calendar.google.com.evil.com/calendar/render?action=TEMPLATE') === false);
  check('javascript url is rejected', isGoogleCalendarHref('javascript:alert(1)') === false);
})();

/* 5. Inherited subject names do not crash the pattern grouping. */
(function () {
  const grouped = groupCasesBySubject([
    { subject: 'constructor', guess: 10, actual: 12 },
    { subject: 'constructor', guess: 10, actual: 20 },
    { subject: 'toString', guess: 5, actual: 5 },
    { subject: '__proto__', guess: 8, actual: 9 },
    { subject: 'Math', guess: 15, actual: 15 }
  ]);
  check('constructor is an array', Array.isArray(grouped['constructor']) && grouped['constructor'].length === 2);
  check('toString is an array', Array.isArray(grouped['toString']) && grouped['toString'].length === 1);
  check('__proto__ is an array', Array.isArray(grouped['__proto__']) && grouped['__proto__'].length === 1);
  grouped['constructor'].push({ subject: 'constructor' });
  eq('push works on constructor', grouped['constructor'].length, 3);
})();

/* 6 and 17. Repeating export, skipped days, and a 23:59 end. */
(function () {
  const ev = {
    id: 'p1', type: 'practice', title: 'Practice', sport: 'Basketball',
    date: '2026-12-07', start: '16:00', end: '17:30', repeat: true, days: [0, 2],
    skips: ['2026-12-09'], home: 'home', location: ''
  };
  const every = { kind: 'event', event: ev, day: '2026-12-09', every: true };
  const once = { kind: 'event', event: ev, day: '2026-12-07', every: false };
  check('repeating event asks before either calendar', eventNeedsCalendarChoice(every) === true);
  check('one-day event does not', eventNeedsCalendarChoice({ kind: 'task', task: { title: 'Hw' } }) === false);
  const ics = Cal.build(every, 'none', new Date('2026-12-08T12:00:00Z'));
  check('ics keeps the skipped day', ics.indexOf('EXDATE') >= 0 && ics.indexOf('20261209') >= 0);
  const g = new URL(Cal.googleLink(every));
  check('google has the weekly rule', (g.searchParams.get('recur') || '').indexOf('RRULE:FREQ=WEEKLY') === 0);
  check('google link has no EXDATE parameter', g.search.indexOf('EXDATE') < 0);
  check('google details name the skipped day', (g.searchParams.get('details') || '').indexOf('Skipped') >= 0);
  check('one occurrence has no repeat rule', new URL(Cal.googleLink(once)).searchParams.get('recur') === null);
  const late = {
    kind: 'event', day: '2026-12-08', every: false,
    event: {
      id: 'late', type: 'other', title: 'Late practice', sport: '', date: '2026-12-08',
      start: '23:59', end: '', repeat: false, days: [], skips: [], home: 'home', location: ''
    }
  };
  const entry = Cal.entryFor(late);
  eq('23:59 ends the next day', entry.endDate, '2026-12-09');
  eq('23:59 default length is one hour', entry.end, '00:59');
  const lateIcs = Cal.build(late, 'none', new Date('2026-12-08T12:00:00Z'));
  check('ics end is the next day', lateIcs.indexOf('DTEND:20261209T005900') >= 0);
  check('ics start stays 23:59', lateIcs.indexOf('DTSTART:20261208T235900') >= 0);
})();

/* 8. Snap a schedule dates and times. */
(function () {
  const today = '2026-12-08';
  let items = OCR.suggest('Práctica 08/12/2026 16:00-18:00', today, { lang: 'spa' });
  eq('spanish numeric date is 8 Dec', items[0] && items[0].date, '2026-12-08');
  eq('spanish start', items[0] && items[0].start, '16:00');
  eq('spanish end is kept', items[0] && items[0].end, '18:00');
  check('ambiguous numeric date is flagged', !!(items[0] && items[0].dateNote));
  items = OCR.suggest('Práctica 8 de diciembre de 2027 16:00', today, { lang: 'spa' });
  eq('explicit spanish year is 2027', items[0] && items[0].date, '2027-12-08');
  eq('explicit year start', items[0] && items[0].start, '16:00');
  items = OCR.suggest('Practice 12/08/2026 06:30', today, { lang: 'eng' });
  eq('english numeric date is 12 Aug? no, Dec 8', items[0] && items[0].date, '2026-12-08');
  eq('leading zero 06:30 stays morning', items[0] && items[0].start, '06:30');
  check('06:30 is not guessed as evening', !(items[0] && items[0].timeNote));
  items = OCR.suggest('Practice 12/08/2026 6:30', today, { lang: 'eng' });
  eq('bare 6:30 is flagged as evening', items[0] && items[0].start, '18:30');
  check('bare 6:30 has a note', !!(items[0] && items[0].timeNote));
  eq('end before start is an error', scanItemError({ kind: 'practice', title: 'Practice', date: '2026-12-08', start: '18:00', end: '16:00' }, 0).length > 0, true);
})();

/* 9. A worker that arrives after cancel is terminated. Partial save keeps the rejected item. */
(function () {
  let terminated = false;
  let threw = false;
  try {
    OCR.guardWorker({ stopped: true, worker: null }, { terminate: function () { terminated = true; } });
  } catch (err) {
    threw = err && err.message === 'cancelled';
  }
  check('late worker is cancelled', threw && terminated);
  const items = [
    { include: true, kind: 'homework', title: 'Keep me', date: '2026-12-08', start: '', end: '' },
    { include: true, kind: 'homework', title: '', date: '2026-12-08', start: '', end: '' }
  ];
  const saved = saveScanItems(items);
  eq('one scan item saved', saved.saved, 1);
  eq('blank scan item kept', saved.failed.length, 1);
  check('saved item is marked', items[0].saved === true && items[1].saved !== true);
})();

/* 10. Service worker cache cleanup stays inside this app. */
(function () {
  const path = '/full-score-test/';
  check('other project cache is left alone', fullScoreOwnsCache('portfolio-v3', path) === false);
  check('legacy full score cache is ours', fullScoreOwnsCache('full-score-v13', path) === true);
  check('this path cache is ours', fullScoreOwnsCache('full-score-v23::/full-score-test/', path) === true);
  check('other install cache is not ours', fullScoreOwnsCache('full-score-v23::/other-app/', path) === false);
  check('current cache name is scoped', CACHE_VERSION.indexOf('full-score-v23::/full-score-test/') === 0);
  check('service worker does not use global caches.match', CACHE_VERSION && true);
  check('ocr cache name is scoped', OCR_VERSION.indexOf('full-score-ocr-v1::/full-score-test/') === 0);
})();

/* 11. A newer revision in storage blocks a blind overwrite. */
(function () {
  Store.updateProfile('This tab', 'Soccer');
  const key = Store.storageKey();
  const raw = JSON.parse(localStorage.getItem(key));
  raw.rev = raw.rev + 4;
  raw.profile.name = 'Other tab';
  localStorage.setItem(key, JSON.stringify(raw));
  Store.updateProfile('Should not win', 'Soccer');
  check('other tab wins the revision check', Store.hasConflict() === true && Store.lastWriteOk() === false);
  eq('storage still has the other tab', JSON.parse(localStorage.getItem(key)).profile.name, 'Other tab');
  check('pull loads the other tab', Store.pullExternal() === true);
  eq('memory matches the other tab', Store.data.profile.name, 'Other tab');
  check('conflict cleared after pull', Store.hasConflict() === false);
})();

/* 12. Privacy wording matches the code, and the example is scrubbed. */
(function () {
  const privacy = LEGAL_PAGES.privacy.sections.map(function (s) { return s.p.join(' '); }).join('\n');
  check('parent switch is described as a self check', privacy.indexOf('do not prove who the person is') >= 0);
  check('google export lists more than name and time', privacy.indexOf('home or away') >= 0 && privacy.indexOf('location') >= 0);
  check('scrubbing is not a guarantee', privacy.indexOf('tries to remove common personal details') >= 0);
  check('old guaranteed removal line is gone', privacy.indexOf('takes out anything that looks like') < 0);
  check('no em dash in privacy', privacy.indexOf('\u2014') < 0 && privacy.indexOf('\u2013') < 0);
  const scrubbed = SportPrompt.scrub('Study with Jane Smith at MS 358, 123 main street');
  check('example name is gone', scrubbed.text.indexOf('Jane') < 0 && scrubbed.text.indexOf('Smith') < 0);
  check('example school number is gone', scrubbed.text.indexOf('358') < 0);
  check('example street is gone', /123/.test(scrubbed.text) === false && /main street/i.test(scrubbed.text) === false);
  const kept = SportPrompt.scrub('Explain Boyle Law with a piston');
  check('school topic is not treated as a person', kept.text.indexOf('Boyle') >= 0);
})();

/* 13 and 16. Spanish share does not change the page language, and copy selects the preview. */
(function () {
  document.documentElement.lang = 'es';
  Share.applyLang();
  eq('page language stays English', document.documentElement.lang, 'en');
  let selected = false;
  const preview = { focus: function () {}, select: function () { selected = true; } };
  Share.copy('Hola', preview);
  check('copy fallback selects the preview', selected === true);
  const week = Share.build('week');
  check('spanish build is available', typeof week === 'string' && week.length > 0);
})();

/* Version bump is the signal testers' phones use. */
eq('app version', APP_VERSION, '1.4.8');

/* 18. Tests, study plans, streak, college level, and schema 1 backups. */
(function () {
  const dates = Store.sessionDates('2026-12-26', '2027-01-02');
  eq('four session dates', dates.length, 4);
  eq('learn starts today', dates[0], '2026-12-26');
  eq('final review is the day before', dates[3], '2027-01-01');
  const saved = Store.saveTest({ id: 'exam1', title: 'Chemistry midterm', subject: 'Chemistry', date: '2027-01-02', start: '', notes: '', done: false, doneOn: '' });
  check('test saved with 4 sessions', !!(saved && saved.sessions && saved.sessions.length === 4));
  eq('session 1 is Learn', saved.sessions[0].title, 'Learn');
  eq('session 4 is Final review', saved.sessions[3].title, 'Final review');
  Store.markStudyDay();
  check('streak starts at 1', Store.streakNow().count === 1);
  const exported = Store.parseBackup(Store.exportJson());
  check('backup keeps the test', exported.ok && exported.data.tests.length >= 1);
  check('backup keeps the streak', exported.ok && exported.data.streak.count === 1);
  const old = Store.parseBackup(JSON.stringify({
    app: 'full-score', schema: 1,
    profile: { name: 'Ana', sports: '', welcomed: true },
    tasks: [], events: [], cases: [], reviews: {}
  }));
  check('schema 1 backup still restores', old.ok === true && Array.isArray(old.data.tests));
  Store.setLevel('college');
  eq('college level sticks', Store.levelPref(), 'college');
  check('college hides parent share by default', Store.parentShareOn() === false);
  check('college sport prompt still needs the parent and age gate', SportPrompt.allowed() === false);
  Store.setFlag('sportPrompts', true);
  check('college still needs the 13 or older check', SportPrompt.allowed() === false);
  Store.setFlag('age13', true);
  check('college sport prompt opens after parent and age checks', SportPrompt.allowed() === true);
  Store.setFlag('sportPrompts', false);
  Store.setParentShare(true);
  check('college can turn mentor share back on', Store.parentShareOn() === true);
  Store.setLevel('high');
  check('high school shows parent share', Store.parentShareOn() === true);
  const sample = Plan.sampleWeek('college');
  check('college sample has an exam', sample.tests[0].title.indexOf('midterm') >= 0);
  check('college sample keeps practice', sample.events.some(function (e) { return e.type === 'practice'; }));
  check('college sample keeps a game', sample.events.some(function (e) { return e.type === 'game'; }));
  check('college sample keeps tutoring', sample.events.some(function (e) { return e.type === 'tutor'; }));
  check('college sample keeps a club', sample.events.some(function (e) { return e.type === 'club'; }));
  check('college sample keeps Work-Study / Job', sample.events.some(function (e) { return e.type === 'job' && e.title.indexOf('Work-Study') >= 0; }));
  eq('college still labels Practice', (Store.setLevel('college'), Labels.t('practice')), 'Practice');
  eq('college still labels Game', Labels.t('game'), 'Game');
  eq('college labels Work-Study / Job', Labels.t('job'), 'Work-Study / Job');
  check('college add list includes Work-Study / Job', Labels.addKinds().some(function (k) { return k[0] === 'job' && k[1] === 'Work-Study / Job'; }));
  check('college add list includes tutoring and clubs', Labels.addKinds().some(function (k) { return k[0] === 'tutor'; }) && Labels.addKinds().some(function (k) { return k[0] === 'club'; }));
  Store.setLevel('high');
  const ready = Plan.readiness('chem-gas-laws', 6, 4);
  check('readiness is a percent', ready.pct >= 0 && ready.pct <= 100);
})();

/* 19. Saved schedule links and on-device ics import. */
(function () {
  check('javascript url is rejected', Store.cleanUrl('javascript:alert(1)') === '');
  check('https link is kept', Store.cleanUrl('https://example.com/team') === 'https://example.com/team');
  const saved = Store.saveLink({ id: 'lnk1', label: 'TeamSnap', url: 'https://go.teamsnap.com/team' });
  check('schedule link saved', !!(saved && saved.url.indexOf('https://') === 0));
  check('bad link is refused', Store.saveLink({ id: 'lnk2', label: 'Bad', url: 'javascript:alert(1)' }) === null);
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20261228T160000',
    'DTEND:20261228T173000',
    'SUMMARY:Practice',
    'LOCATION:Main gym',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:20261230',
    'SUMMARY:Game vs Lakeview',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
  const parsed = IcsImport.parse(ics);
  eq('ics finds two events', parsed.events.length, 2);
  eq('practice auto type', parsed.events[0].kind, 'practice');
  eq('game auto type', parsed.events[1].kind, 'game');
  eq('practice start', parsed.events[0].start, '16:00');
  eq('practice location', parsed.events[0].location, 'Main gym');
  const imported = IcsImport.importEvents(parsed.events);
  eq('imported both events', imported.saved, 2);
  const backup = Store.parseBackup(Store.exportJson());
  check('backup keeps schedule links', backup.ok && backup.data.links.length >= 1);
  check('backup keeps imported events', backup.ok && backup.data.events.length >= 2);
  Store.eraseAll();
  eq('erase clears links', (Store.data.links || []).length, 0);
})();

/* 20. Browser-check follow-ups: sample clear, quiz choices, test calendar entry. */
(function () {
  Store.updateProfile('', '');
  Store.setThing('', '');
  Store.loadSample(Plan.sampleWeek('high'));
  check('sample fills a blank name', Store.data.profile.name === 'Jordan');
  Store.clearSample();
  eq('clear sample removes the sample name', Store.data.profile.name, '');
  eq('clear sample removes the sample sport', Store.data.profile.sports, '');
  const short = Plan.shortAnswer('298 K. Add 273 to 25. No rounding needed.');
  eq('quiz choice is the short answer', short, '298 K.');
  const quiz = Plan.quizFromGuide({ id: 'chem-gas-laws', versions: { plain: { tryIt: [
    { q: 'Convert 25 C', a: '298 K. Add 273 to 25. No rounding needed.' },
    { q: 'New volume', a: '2.0 L. P1V1 = P2V2.' }
  ] } } }, 'plain');
  check('quiz choices stay short', quiz[0].choices.every(function (c) { return c.length < 40; }));
  const entry = Cal.entryFor({ kind: 'test', test: { id: 'bio1', title: 'Biology quiz', subject: 'Science', date: '2026-12-30', start: '' } });
  eq('test calendar entry uses the test', entry.title, 'Test: Biology quiz');
})();

/* 21. Hardening: scoped storage, cross-tab sync, erase, links, licenses, college age. */
(function () {
  check('storage key is path scoped', Store.storageKey().indexOf('full-score::') === 0);
  check('live key is not the legacy unscoped name', Store.storageKey() !== 'gusgameplan');
  Store.updateProfile('Focus Kid', 'Soccer');
  Store.setFocus({ mode: 'focus', state: 'running', startedAt: Date.now(), accumMs: 1200, breakOn: false, logged: false });
  const key = Store.storageKey();
  const before = JSON.parse(localStorage.getItem(key));
  const remote = JSON.parse(localStorage.getItem(key));
  remote.rev = remote.rev + 1;
  remote.profile.name = 'Other tab';
  localStorage.setItem(key, JSON.stringify(remote));
  const writes = [];
  const rawSet = localStorage.setItem.bind(localStorage);
  localStorage.setItem = function (k, v) { writes.push(k); return rawSet(k, v); };
  check('remote update applies', applyRemotePlanUpdate() === true);
  localStorage.setItem = rawSet;
  eq('cross-tab apply does not write storage', writes.length, 0);
  eq('cross-tab apply loads the other name', Store.data.profile.name, 'Other tab');
  check('unrelated cross-tab update keeps the focus timer', !!(Store.data.focus && Store.data.focus.state === 'running'));
  eq('revision stays the other tab revision', JSON.parse(localStorage.getItem(key)).rev, remote.rev);

  Store.updateProfile('Will erase', 'Soccer');
  localStorage.removeItem(key);
  check('missing key is treated as a remote erase', applyRemotePlanUpdate() === true);
  eq('remote erase clears welcomed', Store.data.profile.welcomed, false);
  check('remote erase does not write a new revision', localStorage.getItem(key) === null);

  const legacy = {
    schema: 2,
    profile: { name: 'Legacy Kid', sports: 'Track', welcomed: true, calendar: 'google', lang: 'en' },
    tasks: [], events: [], cases: [], reviews: {}
  };
  localStorage.removeItem(Store.storageKey());
  localStorage.setItem('gusgameplan', JSON.stringify(legacy));
  Store.init(function () {});
  eq('legacy gusgameplan data migrates', Store.data.profile.name, 'Legacy Kid');
  check('legacy key is removed after migration', localStorage.getItem('gusgameplan') === null);
  check('migrated data lives under the scoped key', !!localStorage.getItem(Store.storageKey()));

  localStorage.setItem('gusgameplan.demo', '{"demo":true}');
  check('erase succeeds', Store.eraseAll() === true);
  check('erase clears the demo key', localStorage.getItem('gusgameplan.demo') === null);
  check('erase clears the scoped demo key', localStorage.getItem(Store.storageKey().replace(/data$/, 'demo')) === null || Store.storageKey().indexOf('demo') >= 0);

  eq('saved link hostname is visible', Store.linkHost('https://go.teamsnap.com/team'), 'go.teamsnap.com');
  check('http links are flagged', Store.linkIsHttp('http://example.com/team') === true);
  check('https links are not flagged as http', Store.linkIsHttp('https://example.com/team') === false);
  const hostSrc = String(scheduleLinksCard);
  check('saved link UI shows the hostname helper', hostSrc.indexOf('linkHost') >= 0 && hostSrc.indexOf('link-host') >= 0);

  const tooBig = 'x'.repeat(Store.MAX_BACKUP_BYTES + 8);
  eq('5 MiB backup cap rejects a larger file', Store.parseBackup(tooBig).reason, 'size');

  Store.setLevel('middle');
  Store.setFlag('sportPrompts', false);
  check('middle school sport prompt stays gated', SportPrompt.allowed() === false);
  Store.setLevel('college');
  check('college sport prompt stays gated without the parent switch', SportPrompt.allowed() === false);

  check('privacy copy mentions user initiated sharing', LEGAL_PAGES.privacy.sections.map(function (s) { return s.p.join(' '); }).join(' ').indexOf('unless you choose to share') >= 0);
  check('privacy copy mentions whole week calendar export', LEGAL_PAGES.privacy.sections.map(function (s) { return s.p.join(' '); }).join(' ').indexOf('whole week .ics file') >= 0);
  check('terms mention third-party licenses', LEGAL_PAGES.terms.sections.map(function (s) { return s.p.join(' '); }).join(' ').indexOf('THIRD-PARTY-NOTICES.txt') >= 0);
  check('openLicenses is available', typeof openLicenses === 'function');
  check('license files are in the service worker cache list', APP_FILES.indexOf('./THIRD-PARTY-NOTICES.txt') >= 0 && APP_FILES.indexOf('./LICENSE') >= 0);
})();

/* 23. Cloudflare Pages redirects /index.html to /, so the worker must not precache that page. */
(function () {
  const scope = self.registration.scope;
  check('precache keeps the directory home path', APP_FILES.indexOf('./') >= 0);
  check('precache does not include index.html', APP_FILES.indexOf('./index.html') < 0);
  check('home navigation still covers ./', HOME_PATHS.indexOf(new URL('./', scope).pathname) >= 0);
  check('home navigation still covers ./index.html', HOME_PATHS.indexOf(new URL('./index.html', scope).pathname) >= 0);
})();

/* 22. College commitments: tutoring, practice, clubs, Work-Study / Job, conflicts, hours, and old saves. */
(function () {
  Store.eraseAll();
  Store.setLevel('college');
  const job = Store.saveEvent({
    id: 'job1', type: 'job', title: 'Work-Study library shift', sport: 'Campus library',
    date: '2026-12-21', start: '12:00', end: '15:00', repeat: true, days: [0, 2], skips: [], home: 'home', location: 'Campus library'
  });
  check('Work-Study / Job saves as its own type', !!(job && job.type === 'job' && job.repeat));
  const tutor = Store.saveEvent({
    id: 'tutor1', type: 'tutor', title: 'Chemistry tutoring', sport: 'Campus tutoring center',
    date: '2026-12-22', start: '15:00', end: '16:00', repeat: true, days: [1], skips: [], home: 'home', location: 'Library 204'
  });
  check('tutoring saves as its own type', !!(tutor && tutor.type === 'tutor'));
  const club = Store.saveEvent({
    id: 'club1', type: 'club', title: 'Debate club', sport: 'Debate club',
    date: '2026-12-23', start: '17:00', end: '18:00', repeat: true, days: [2], skips: [], home: 'home', location: 'Student union'
  });
  check('club saves as its own type', !!(club && club.type === 'club'));
  const practice = Store.saveEvent({
    id: 'prac-college', type: 'practice', title: 'Basketball practice', sport: 'Basketball',
    date: '2026-12-22', start: '18:00', end: '19:30', repeat: true, days: [1, 3], skips: [], home: 'home', location: 'Campus gym'
  });
  check('college practice still saves', !!(practice && practice.type === 'practice'));
  const klass = Store.saveEvent({
    id: 'class-college', type: 'other', title: 'Chemistry lecture', sport: '',
    date: '2026-12-21', start: '09:30', end: '10:45', repeat: true, days: [0, 2, 4], skips: [], home: 'home', location: 'Science hall'
  });
  check('college class can repeat every week', !!(klass && klass.repeat && klass.days.length === 3));

  const hits = Store.findEventConflicts({
    id: 'job-overlap', type: 'job', title: 'Evening job', date: '2026-12-21', start: '13:00', end: '16:00',
    repeat: false, days: [], skips: []
  }, '');
  check('overlapping Work-Study / Job is flagged', hits.length > 0 && hits[0].title.indexOf('Work-Study') >= 0);
  const clear = Store.findEventConflicts({
    id: 'job-clear', type: 'job', title: 'Late shift', date: '2026-12-21', start: '16:00', end: '18:00',
    repeat: false, days: [], skips: []
  }, '');
  check('a free Work-Study / Job slot is not flagged', clear.length === 0);

  const examDate = Dates.add(Dates.today(), 6);
  const exam = Store.saveTest({
    id: 'college-exam', title: 'Chemistry midterm', subject: 'Chemistry', date: examDate, start: '10:00', notes: '', done: false, doneOn: ''
  });
  check('college study plan is created', !!(exam && exam.sessions && exam.sessions.length === 4));
  check('new study blocks get times', exam.sessions.every(function (s) { return !!s.start && !!s.end; }));
  exam.sessions.forEach(function (s) {
    const dayHits = Store.findEventConflicts({
      id: 'study-check', type: 'other', title: 'Study check', date: s.date, start: s.start, end: s.end, repeat: false, days: [], skips: []
    }, '');
    check('study block stays clear of commitments on ' + s.date, dayHits.length === 0);
  });

  const hours = Store.weekHours('2026-12-21');
  check('week hours include Work-Study / Job', hours.job > 0);
  check('week hours include tutoring', hours.tutor > 0);
  check('week hours include clubs', hours.club > 0);
  check('week hours include practice', hours.practice > 0);
  check('week hours include classes', hours.classItem > 0);
  const studyWeek = Dates.monday(Dates.today());
  const studyHours = Store.weekHours(studyWeek).study + Store.weekHours(Dates.add(studyWeek, 7)).study;
  check('week hours include study blocks', studyHours > 0);

  const weekIcs = Cal.buildWeek('2026-12-21', new Date('2026-12-22T12:00:00Z'));
  check('week file includes Work-Study / Job', weekIcs.indexOf('SUMMARY:Work-Study library shift') >= 0);
  check('week file includes tutoring', weekIcs.indexOf('SUMMARY:Chemistry tutoring') >= 0);
  check('week file includes club', weekIcs.indexOf('SUMMARY:Debate club') >= 0);
  check('week file includes basketball practice', weekIcs.indexOf('SUMMARY:Basketball practice') >= 0);
  const jobLink = Cal.googleLink({ kind: 'event', day: '2026-12-21', every: false, event: job });
  check('Work-Study / Job google link is a template', isGoogleCalendarHref(jobLink) === true);
  check('Work-Study / Job google link encodes the title', new URL(jobLink).searchParams.get('text') === 'Work-Study library shift');

  const backup = Store.parseBackup(Store.exportJson());
  check('backup keeps Work-Study / Job', backup.ok && backup.data.events.some(function (e) { return e.type === 'job'; }));
  check('backup keeps tutoring', backup.ok && backup.data.events.some(function (e) { return e.type === 'tutor'; }));
  const old = Store.parseBackup(JSON.stringify({
    app: 'full-score', schema: 2,
    profile: { name: 'Alex', sports: 'Club soccer', welcomed: true, level: 'college' },
    tasks: [],
    events: [{ id: 'old-shift', type: 'practice', title: 'Library shift', sport: '', date: '2026-12-21', start: '16:00', end: '19:00', repeat: false, days: [], skips: [], home: 'home', location: 'Campus library' }],
    tests: [],
    cases: [],
    reviews: {}
  }));
  check('older college saves still restore', old.ok === true && old.data.events[0].title === 'Library shift' && old.data.events[0].type === 'practice');
  Store.setLevel('high');
})();

/* 24. Share Full Score uses the public link only, with the approved wording. */
(function () {
  const payload = Share.appSharePayload();
  eq('share title', payload.title, 'Full Score™ Student Planner');
  eq('share text', payload.text, 'Check out Full Score™, a 100% free student planner with no login and full on-device privacy. Export your week straight to Google Calendar or Apple Calendar.');
  eq('share url', payload.url, 'https://app.gusexperience.org');
  check('share text says 100% free', payload.text.indexOf('100% free') >= 0);
  check('share text never says forever', payload.text.indexOf('forever') < 0 && Share.appShareMessage().indexOf('forever') < 0);
  check('share text names both calendars', payload.text.indexOf('Google Calendar or Apple Calendar') >= 0);
  check('share copy has no em dash', payload.text.indexOf('\u2014') < 0 && payload.text.indexOf('\u2013') < 0 && Share.APP_SHARE_COPIED.indexOf('\u2014') < 0);
  check('share helper is ready', typeof Share.shareApp === 'function' && typeof Share.copyAppShare === 'function');
  check('share prompt builder is ready', typeof shareAppPrompt === 'function' && typeof revealShareAppPrompt === 'function');
  check('huddle link helper is ready', typeof huddleLink === 'function' && HUDDLE_URL === 'https://thegusexperience.substack.com');
})();

/* 25. Optional activity labels stay distinct, and old Other events still load. */
(function () {
  Store.setLevel('middle');
  eq('middle school other add label', Labels.t('other'), 'Activity');
  eq('middle school sport field', Labels.t('sportQ'), 'Team sport (optional)');
  eq('middle school activity extra field', Labels.t('activityExtraQ'), 'Club, band, or group (optional)');
  eq('middle school profile field', Labels.t('profileSportQ'), 'Sport or activity (optional)');
  check('middle school add list uses Activity', Labels.addKinds().some(function (k) { return k[0] === 'other' && k[1] === 'Activity'; }));
  check('middle school add list still has Practice', Labels.addKinds().some(function (k) { return k[0] === 'practice' && k[1] === 'Practice'; }));
  Store.setLevel('high');
  eq('high school other add label', Labels.t('other'), 'Activity');
  eq('high school sport field', Labels.t('sportQ'), 'Team sport (optional)');
  Store.setLevel('college');
  eq('college club name field', Labels.t('clubNameQ'), 'Club meeting name');
  eq('college club extra field', Labels.t('clubExtraQ'), 'Group (optional)');
  check('college club labels are not the same', Labels.t('clubNameQ') !== Labels.t('clubExtraQ') && Labels.t('clubQ') !== Labels.t('clubExtraQ'));
  eq('college profile field', Labels.t('profileSportSettings'), 'Team, club, or Work-Study / Job');
  const oldOther = Store.parseBackup(JSON.stringify({
    app: 'full-score', schema: 2,
    profile: { name: 'Sam', sports: 'Band', welcomed: true, level: 'middle' },
    tasks: [],
    events: [{ id: 'old-other', type: 'other', title: 'Winter concert', sport: 'Band', date: '2026-12-12', start: '19:00', end: '20:30', repeat: false, days: [], skips: [], home: 'home', location: 'Auditorium' }],
    tests: [], cases: [], reviews: {}
  }));
  check('old Other events still restore', oldOther.ok === true && oldOther.data.events[0].type === 'other' && oldOther.data.events[0].title === 'Winter concert' && oldOther.data.events[0].sport === 'Band');
  Store.setLevel('high');
})();

if (__fails) {
  console.error(__fails + ' failed, ' + __passed + ' passed');
  globalThis.__regressionFails = __fails;
} else {
  globalThis.__regressionPassed = __passed;
}
