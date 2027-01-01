'use strict';
/* The four main screens: Today, Week, Time Detective, Review. */

const UI = {
  weekStart: null,
  selDay: null,
  det: { mode: 'home' },
  timerId: null,
  focusTimerId: null,
  reviewDraft: null,
  reviewKey: '',
  shareAfterReview: false
};

function stopTimer() {
  if (UI.timerId) { clearInterval(UI.timerId); UI.timerId = null; }
  if (UI.focusTimerId) { clearInterval(UI.focusTimerId); UI.focusTimerId = null; }
}

/* Drops drafts that belong to the previous dataset. Call after erase or a saved restore.
   Incoming cross-tab updates pass { fromRemote: true } so this tab never writes back. */
function resetPlannerUi(opts) {
  const fromRemote = !!(opts && opts.fromRemote);
  stopTimer();
  UI.weekStart = null;
  UI.selDay = null;
  UI.det = { mode: 'home' };
  UI.reviewDraft = null;
  UI.reviewKey = '';
  UI.shareAfterReview = false;
  if (!fromRemote && typeof Store !== 'undefined' && Store.setFocus) Store.setFocus(null);
}

/* Load another tab's plan without writing localStorage. Used by storage events and tests. */
function applyRemotePlanUpdate() {
  if (typeof Store === 'undefined' || !Store.pullExternal) return false;
  const changed = Store.pullExternal();
  if (changed) resetPlannerUi({ fromRemote: true });
  return changed;
}

/* Subject names are student text, so the map cannot use Object's built-in keys. */
function groupCasesBySubject(cases) {
  const bySubject = Object.create(null);
  (cases || []).forEach(function (c) {
    if (!c || !c.subject) return;
    if (!Object.prototype.hasOwnProperty.call(bySubject, c.subject)) bySubject[c.subject] = [];
    bySubject[c.subject].push(c);
  });
  return bySubject;
}

/* ---------- Shared rows ---------- */

function taskRow(t, today) {
  const late = !t.done && t.due < today;
  const dueText = t.done ? 'Done' : late ? 'Was due ' + Dates.label(t.due, today) : 'Due ' + Dates.label(t.due, today);
  const row = h('div', { class: 'row task' + (t.done ? ' done' : '') + (late ? ' late' : '') });
  const check = h('button', {
    class: 'check' + (t.done ? ' on' : ''), type: 'button',
    'aria-label': 'Mark ' + t.title + (t.done ? ' not done' : ' done'),
    onclick: function () {
      const nowDone = !t.done;
      Store.setTaskDone(t.id, nowDone);
      if (nowDone && !reducedMotion()) {
        check.classList.add('on', 'pop');
        row.classList.add('done');
        setTimeout(App.refresh, 380);
      } else {
        App.refresh();
      }
    }
  }, icon('check', 26));
  const main = h('button', { class: 'row-main', type: 'button', onclick: function () { openTaskSheet(t.id); } },
    h('span', { class: 'row-title' }, t.title),
    h('span', { class: 'row-sub' },
      t.subject ? h('span', { class: 'tag blue' }, t.subject) : null,
      h('span', { class: 'tag' + (late ? ' warm' : '') }, dueText),
      t.est ? h('span', { class: 'tag' }, t.est + ' min') : null));
  row.appendChild(check);
  row.appendChild(main);
  return row;
}

function testRow(t, today) {
  const days = Dates.diff(today, t.date);
  return h('button', { class: 'row event test', type: 'button', onclick: function () { openTestSheet(t.id); } },
    h('span', { class: 'event-icon' }, icon('flag', 26)),
    h('span', { class: 'row-main-static' },
      h('span', { class: 'row-title' }, t.title),
      h('span', { class: 'row-sub' },
        t.subject ? h('span', { class: 'tag blue' }, t.subject) : null,
        h('span', { class: 'tag warm' }, Labels.countdown(days)),
        t.start ? h('span', { class: 'tag' }, Dates.time(t.start)) : null)));
}

function sessionRow(row, today) {
  const s = row.session;
  const time = Dates.range(s.start, s.end);
  return h('div', { class: 'row task' + (s.done ? ' done' : '') },
    h('button', {
      class: 'check' + (s.done ? ' on' : ''), type: 'button',
      'aria-label': (s.done ? 'Mark not done: ' : 'Mark done: ') + s.title,
      onclick: function () {
        const nowDone = !s.done;
        Store.setSessionDone(row.test.id, s.id, nowDone);
        if (nowDone) Store.markTonight('session:' + s.id);
        App.refresh();
      }
    }, icon('check', 26)),
    h('button', { class: 'row-main', type: 'button', onclick: function () { openTestSheet(row.test.id); } },
      h('span', { class: 'row-title' }, s.title + ': ' + row.test.title),
      h('span', { class: 'row-sub' },
        h('span', { class: 'tag blue' }, 'Study session'),
        h('span', { class: 'tag' }, time || Dates.label(s.date, today)))));
}

function eventIcon(type) {
  if (type === 'practice') return 'ball';
  if (type === 'game') return 'trophy';
  if (type === 'tutor') return 'book';
  if (type === 'club') return 'spark';
  if (type === 'job') return 'clock';
  return 'flag';
}

function eventRow(e, day) {
  const time = Dates.range(e.start, e.end);
  const bits = [Labels.eventName(e.type)];
  if (e.sport) bits.push(e.sport);
  if (e.type === 'game') bits.push(e.home === 'home' ? 'Home' : 'Away');
  if (e.location && e.location !== e.sport) bits.push(e.location);
  return h('button', { class: 'row event ' + e.type, type: 'button', onclick: function () { openEventSheet(e.id, day); } },
    h('span', { class: 'event-icon' }, icon(eventIcon(e.type), 26)),
    h('span', { class: 'row-main-static' },
      h('span', { class: 'row-title' }, e.title),
      h('span', { class: 'row-sub' },
        h('span', { class: 'tag' }, time || 'Sometime today'),
        bits.length ? h('span', { class: 'tag' }, bits.join(', ')) : null)));
}

function hoursText(n) {
  const rounded = Math.round(n * 10) / 10;
  return (rounded === 1 ? '1 hour' : rounded + ' hours');
}

function weekHoursCard(start) {
  const hours = Store.weekHours(start);
  const rows = [];
  if (Labels.college()) {
    rows.push(['Classes', hours.classItem]);
    rows.push(['Study blocks', hours.study]);
    rows.push(['Tutoring', hours.tutor]);
    rows.push(['Practice', hours.practice]);
    rows.push(['Clubs', hours.club]);
    rows.push(['Work-Study / Job', hours.job]);
    if (hours.game) rows.push(['Games', hours.game]);
  } else {
    rows.push(['Practice', hours.practice]);
    rows.push(['Games', hours.game]);
    rows.push(['Study blocks', hours.study]);
    if (hours.other) rows.push([Labels.t('other'), hours.other]);
  }
  const shown = rows.filter(function (r) { return r[1] > 0; });
  if (!shown.length) return null;
  return h('section', { class: 'card hours-card' },
    h('h2', { class: 'card-title' }, 'Hours this week'),
    h('div', { class: 'hours-list' }, shown.map(function (r) {
      return h('div', { class: 'hours-row' }, h('span', null, r[0]), h('strong', null, hoursText(r[1])));
    })));
}

function printWeekView(start) {
  const days = [];
  for (let i = 0; i < 7; i++) days.push(Dates.add(start, i));
  const box = h('section', { class: 'print-week', 'aria-hidden': 'true' },
    h('h2', null, 'Full Score week of ' + Dates.short(start)),
    h('p', null, 'Designed by GI, Gus Intelligence'));
  days.forEach(function (d) {
    const block = h('div', { class: 'print-day' }, h('h3', null, Dates.long(d)));
    Store.testsOn(d).forEach(function (t) {
      block.appendChild(h('p', null, (Labels.college() ? 'Exam: ' : 'Test: ') + t.title + (t.start ? ', ' + Dates.time(t.start) : '')));
    });
    Store.sessionsOn(d).forEach(function (row) {
      const time = Dates.range(row.session.start, row.session.end);
      block.appendChild(h('p', null, 'Study: ' + row.session.title + ': ' + row.test.title + (time ? ', ' + time : '')));
    });
    Store.eventsOn(d).forEach(function (e) {
      const time = Dates.range(e.start, e.end);
      block.appendChild(h('p', null, Labels.eventName(e.type) + ': ' + e.title + (time ? ', ' + time : '')));
    });
    Store.tasksDueOn(d).forEach(function (t) {
      block.appendChild(h('p', null, (t.done ? 'Done: ' : 'Due: ') + t.title));
    });
    box.appendChild(block);
  });
  return box;
}

function printWeekButton() {
  return h('button', {
    class: 'btn btn-secondary', type: 'button', 'data-k': 'print-week',
    onclick: function () {
      document.body.classList.add('printing-week');
      window.print();
      setTimeout(function () { document.body.classList.remove('printing-week'); }, 300);
    }
  }, 'Print this week');
}

function collegeSetupCard() {
  if (!Labels.college()) return null;
  return h('section', { class: 'card college-setup' },
    h('h2', { class: 'card-title' }, 'College week'),
    h('p', { class: 'block-note' }, 'Add classes, tutoring, practice, clubs, and Work-Study / Job so your whole week stays in one place.'),
    h('button', {
      class: 'btn btn-secondary', type: 'button', 'data-k': 'college-setup',
      onclick: function () { openCollegeSetupSheet(); }
    }, 'Set up my college week'));
}

function section(title, note, kids, cls) {
  return h('section', { class: 'block ' + (cls || '') },
    h('h2', { class: 'block-title' }, title),
    note ? h('p', { class: 'block-note' }, note) : null,
    h('div', { class: 'list' }, kids));
}

function sortTasks(list) {
  return list.slice().sort(function (a, b) {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
  });
}

/* ---------- Today ---------- */

function ring(done, total) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const pct = total ? done / total : 0;
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 84 84');
  svg.setAttribute('width', '84');
  svg.setAttribute('height', '84');
  svg.setAttribute('aria-hidden', 'true');
  const track = document.createElementNS(SVGNS, 'circle');
  const bar = document.createElementNS(SVGNS, 'circle');
  [track, bar].forEach(function (el) {
    el.setAttribute('cx', '42');
    el.setAttribute('cy', '42');
    el.setAttribute('r', String(r));
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke-width', '9');
  });
  track.setAttribute('stroke', 'rgba(255,255,255,.25)');
  bar.setAttribute('stroke', '#F58426');
  bar.setAttribute('stroke-linecap', 'round');
  bar.setAttribute('stroke-dasharray', c + ' ' + c);
  bar.setAttribute('stroke-dashoffset', String(c * (1 - pct)));
  bar.setAttribute('transform', 'rotate(-90 42 42)');
  bar.setAttribute('class', 'ring-bar');
  svg.appendChild(track);
  svg.appendChild(bar);
  return svg;
}

function coachLine(done, total) {
  const dayNum = Number(Dates.today().replace(/-/g, '')) % 3;
  const none = ['Here is your plan for today.', 'Start with the easy one. Get the first rep in.', 'Guess first, then clock it.'];
  const some = ['Nice work. One more rep.', 'You are on the board. Keep going.', 'Good pace. What is next?'];
  const all = ['Full time. Great work today.', 'All done. Take the win.', 'Clean sheet. Rest up.'];
  if (!total) return 'Here is your plan for today.';
  if (done >= total) return all[dayNum];
  return done === 0 ? none[dayNum] : some[dayNum];
}

function weekStrip(root) {
  const today = Dates.today();
  const days = Plan.weekDays();
  root.appendChild(h('section', { class: 'card week-glance' },
    h('h2', { class: 'card-title' }, 'This week'),
    h('div', { class: 'glance', role: 'list' }, days.map(function (d, i) {
      const count = Plan.dayCount(d);
      return h('button', {
        class: 'glance-day' + (d === today ? ' today' : ''), type: 'button', role: 'listitem',
        'aria-label': Dates.long(d) + ', ' + plural(count, 'item'),
        onclick: function () { UI.weekStart = Dates.monday(today); UI.selDay = d; App.go('week'); }
      }, h('span', { class: 'glance-name' }, Dates.DAYS[i]), h('span', { class: 'glance-num' }, String(count)));
    }))));
}

function tonightCard() {
  const items = Plan.tonightItems();
  const streak = Store.streakNow();
  const card = h('section', { class: 'card tonight-card' },
    h('div', { class: 'tonight-head' },
      h('h2', { class: 'card-title' }, Labels.t('tonight')),
      h('p', { class: 'streak-pill' }, streak.alive ? streak.count + '-day streak' : 'Start a streak tonight')),
    h('p', { class: 'block-note' }, 'One small doable action. Finish at least one to keep the streak.'));
  items.forEach(function (it) {
    const done = Store.tonightDone(it.id);
    card.appendChild(h('button', {
      class: 'tonight-item' + (done ? ' done' : ''), type: 'button',
      onclick: function () {
        if (it.kind === 'session') {
          Store.setSessionDone(it.testId, it.sessionId, true);
          Store.markTonight(it.id);
        } else if (it.kind === 'task') {
          Store.setTaskDone(it.taskId, true);
          Store.markTonight(it.id);
        } else if (it.kind === 'mistakes') {
          App.go('study');
          return;
        } else if (it.kind === 'focus') {
          App.go('detective');
          return;
        }
        App.refresh();
      }
    }, h('span', { class: 'check' + (done ? ' on' : '') }, icon('check', 22)), h('span', { class: 'row-main-static' },
      h('span', { class: 'row-title' }, it.title),
      h('span', { class: 'row-sub' }, h('span', { class: 'tag' }, it.note)))));
  });
  return card;
}

function comingUpList() {
  const items = Plan.comingUp(8);
  if (!items.length) return null;
  return section(Labels.t('coming'), 'Tests and major deadlines, soonest first.', items.map(function (it) {
    return h('button', {
      class: 'row event ' + (it.kind === 'test' ? 'test' : it.kind), type: 'button',
      onclick: function () {
        if (it.kind === 'test') openTestSheet(it.id);
        else if (it.kind === 'homework') openTaskSheet(it.id);
        else openEventSheet(it.id, it.date);
      }
    },
      h('span', { class: 'event-icon' }, icon(it.kind === 'game' ? 'trophy' : 'flag', 26)),
      h('span', { class: 'row-main-static' },
        h('span', { class: 'row-title' }, it.title),
        h('span', { class: 'row-sub' },
          it.subject ? h('span', { class: 'tag blue' }, it.subject) : null,
          h('span', { class: 'tag warm' }, Labels.dayCount(it.days)))));
  }));
}

function renderToday(root) {
  const today = Dates.today();
  const tasks = Store.data.tasks;
  const dueToday = tasks.filter(function (t) { return t.due === today; });
  const lateTasks = tasks.filter(function (t) { return !t.done && t.due < today; }).sort(function (a, b) { return a.due < b.due ? -1 : 1; });
  const doneEarlier = tasks.filter(function (t) { return t.done && t.due < today && t.doneOn === today; });
  const todo = sortTasks(dueToday.concat(doneEarlier));
  const total = todo.length + lateTasks.length;
  const done = todo.filter(function (t) { return t.done; }).length;
  const events = Store.eventsOn(today);
  const testsToday = Store.testsOn(today);
  const sessions = Store.sessionsOn(today);
  const next = Plan.nextTest();
  const name = Store.data.profile.name;

  root.appendChild(h('section', { class: 'hero' },
    h('div', { class: 'hero-text' },
      h('p', { class: 'hello' }, 'Hey ' + (name || 'there')),
      h('p', { class: 'hero-date' }, Dates.long(today)),
      h('p', { class: 'coach' }, coachLine(done, total))),
    h('div', { class: 'ring-wrap', 'aria-hidden': 'true' }, ring(done, total),
      h('span', { class: 'ring-num' }, done + '/' + total)),
    h('p', { class: 'hero-count' }, total ? done + ' of ' + total + ' done' : 'Nothing due today')));

  if (next) {
    root.appendChild(h('button', { class: 'countdown-banner', type: 'button', onclick: function () { openTestSheet(next.id); } },
      h('span', { class: 'countdown-kicker' }, next.title),
      h('strong', null, Plan.countdownText(next))));
  }

  if (Store.data.flags.sampleWeek) {
    root.appendChild(h('div', { class: 'sample-bar' },
      h('p', null, 'This is a sample week. Clear it when you want to start your own.'),
      h('button', {
        class: 'btn btn-secondary slim', type: 'button',
        onclick: function () { Store.clearSample(); App.refresh(true); toastIfSaved('Sample week cleared.'); }
      }, 'Clear sample data')));
  }

  weekStrip(root);
  root.appendChild(tonightCard());
  const setup = collegeSetupCard();
  if (setup) root.appendChild(setup);
  root.appendChild(shareWeekButton());
  root.appendChild(h('div', { class: 'share-week' }, uploadWeekButton(Dates.monday(today))));

  if (!total && !events.length && !testsToday.length && !sessions.length && !next) {
    root.appendChild(h('div', { class: 'empty' },
      h('p', null, 'Nothing planned yet. Try a sample week, or tap the orange + to add your first thing.'),
      h('button', {
        class: 'btn btn-primary', type: 'button',
        onclick: function () { Store.loadSample(Plan.sampleWeek(Store.levelPref())); App.refresh(true); toastIfSaved('Sample week loaded.'); }
      }, 'Try a sample week')));
    return;
  }

  if (testsToday.length) root.appendChild(section(Labels.college() ? 'Exams today' : 'Tests today', '', testsToday.map(function (t) { return testRow(t, today); })));
  if (sessions.length) root.appendChild(section('Study sessions today', '', sessions.map(function (row) { return sessionRow(row, today); })));
  if (events.length) root.appendChild(section('On the schedule', '', events.map(function (e) { return eventRow(e, today); })));
  if (todo.length) root.appendChild(section(Labels.t('dueToday'), '', todo.map(function (t) { return taskRow(t, today); })));
  if (lateTasks.length) {
    root.appendChild(section('Running late', 'Miss a day? Turn the page and keep going. Pick one and start.',
      lateTasks.map(function (t) { return taskRow(t, today); }), 'late-block'));
  }
  const coming = comingUpList();
  if (coming) root.appendChild(coming);
  if (!events.length && !todo.length && !lateTasks.length && !testsToday.length && !sessions.length) {
    root.appendChild(h('div', { class: 'empty small' }, h('p', null, 'Nothing on today. Enjoy it, or get ahead on what is coming up.')));
  }
}

/* ---------- Week ---------- */

function renderWeek(root) {
  const today = Dates.today();
  if (!UI.weekStart) { UI.weekStart = Dates.monday(today); UI.selDay = today; }
  const start = UI.weekStart;
  const days = [];
  for (let i = 0; i < 7; i++) days.push(Dates.add(start, i));
  if (days.indexOf(UI.selDay) < 0) UI.selDay = days[0];

  let nTasks = 0, nPractice = 0, nGames = 0, nOther = 0, nTutor = 0, nClub = 0, nJob = 0;
  days.forEach(function (d) {
    nTasks += Store.tasksDueOn(d).length;
    Store.eventsOn(d).forEach(function (e) {
      if (e.type === 'practice') nPractice++;
      else if (e.type === 'game') nGames++;
      else if (e.type === 'tutor') nTutor++;
      else if (e.type === 'club') nClub++;
      else if (e.type === 'job') nJob++;
      else nOther++;
    });
  });
  let nTests = 0, nSessions = 0;
  days.forEach(function (d) {
    nTests += Store.testsOn(d).length;
    nSessions += Store.sessionsOn(d).length;
  });
  const parts = [];
  if (nTests) parts.push(plural(nTests, Labels.college() ? 'exam' : 'test'));
  if (nTasks) parts.push(plural(nTasks, 'task'));
  if (nPractice) parts.push(plural(nPractice, 'practice'));
  if (nTutor) parts.push(plural(nTutor, 'tutoring block'));
  if (nClub) parts.push(plural(nClub, 'club'));
  if (nJob) parts.push(plural(nJob, 'Work-Study / Job shift'));
  if (nGames) parts.push(plural(nGames, 'game'));
  if (nOther) parts.push(plural(nOther, Labels.college() ? 'class' : 'activity', Labels.college() ? 'classes' : 'activities'));
  if (nSessions) parts.push(plural(nSessions, 'study session'));

  function go(weeks, focusKey) {
    UI.weekStart = Dates.add(UI.weekStart, weeks * 7);
    UI.selDay = Dates.add(UI.selDay, weeks * 7);
    App.refresh(false, focusKey);
  }

  root.appendChild(h('div', { class: 'week-head' },
    h('button', { class: 'icon-btn dark', type: 'button', 'aria-label': 'Previous week', 'data-k': 'week-prev', onclick: function () { go(-1, 'week-prev'); } }, icon('left')),
    h('div', { class: 'week-title' },
      h('h2', null, 'Week of ' + Dates.short(start)),
      h('p', null, parts.length ? parts.join(', ') : 'This is your week calendar. Nothing planned yet.')),
    h('button', { class: 'icon-btn dark', type: 'button', 'aria-label': 'Next week', 'data-k': 'week-next', onclick: function () { go(1, 'week-next'); } }, icon('right'))));

  const setup = collegeSetupCard();
  if (setup) root.appendChild(setup);
  const hoursCard = weekHoursCard(start);
  if (hoursCard) root.appendChild(hoursCard);
  root.appendChild(shareWeekButton());
  root.appendChild(h('div', { class: 'share-week' }, uploadWeekButton(start)));
  root.appendChild(h('div', { class: 'share-week' }, printWeekButton()));
  root.appendChild(scheduleLinksCard());
  root.appendChild(printWeekView(start));

  root.appendChild(h('div', { class: 'strip', role: 'group', 'aria-label': 'Days of the week' }, days.map(function (d, i) {
    const count = Plan.dayCount(d);
    const dots = [];
    for (let k = 0; k < Math.min(count, 4); k++) dots.push(h('span', { class: 'dot' }));
    return h('button', {
      class: 'daybtn' + (d === today ? ' today' : '') + (d === UI.selDay ? ' sel' : ''), type: 'button',
      'aria-pressed': d === UI.selDay ? 'true' : 'false',
      'aria-current': d === today ? 'date' : null,
      'aria-label': Dates.long(d) + (d === today ? ', today' : '') + ', ' + plural(count, 'item'),
      'data-k': 'day-' + d,
      onclick: function () { UI.selDay = d; App.refresh(false, 'day-' + d); }
    }, h('span', { class: 'dl', 'data-d': Dates.DAYS[i].charAt(0), 'aria-hidden': 'true' }), h('span', { class: 'dn' }, String(Dates.parse(d).getDate())), h('span', { class: 'dots' }, dots));
  })));

  if (start !== Dates.monday(today)) {
    root.appendChild(h('div', { class: 'center-row' },
      h('button', { class: 'btn btn-secondary slim', type: 'button', 'data-k': 'week-today', onclick: function () { UI.weekStart = Dates.monday(today); UI.selDay = today; App.refresh(false, 'week-today'); } }, 'This week')));
  }

  const sel = UI.selDay;
  const events = Store.eventsOn(sel);
  const tasks = sortTasks(Store.tasksDueOn(sel));
  const tests = Store.testsOn(sel);
  const sessions = Store.sessionsOn(sel);
  root.appendChild(h('h2', { class: 'block-title day-title' }, sel === today ? 'Today, ' + Dates.short(sel) : Dates.long(sel)));
  if (tests.length) root.appendChild(section(Labels.college() ? 'Exams' : 'Tests', '', tests.map(function (t) { return testRow(t, today); })));
  if (sessions.length) root.appendChild(section('Study sessions', '', sessions.map(function (row) { return sessionRow(row, today); })));
  if (events.length) root.appendChild(section('On the schedule', '', events.map(function (e) { return eventRow(e, sel); })));
  if (tasks.length) root.appendChild(section(Labels.t('dueWeek'), '', tasks.map(function (t) { return taskRow(t, today); })));
  if (!events.length && !tasks.length && !tests.length && !sessions.length) {
    root.appendChild(h('div', { class: 'empty small' }, h('p', null, Labels.college()
      ? 'Nothing on this day yet. Tap the orange + to add a class, tutoring, practice, club, Work-Study / Job, exam, or assignment.'
      : 'Nothing on this day yet. Tap the orange + to add a practice, an activity, a test, or homework.')));
  }

  const calItems = [];
  events.forEach(function (e) { calItems.push({ kind: 'event', event: e, day: sel, title: e.title }); });
  tests.forEach(function (t) { calItems.push({ kind: 'test', test: t, title: t.title }); });
  sessions.forEach(function (row) { calItems.push({ kind: 'session', test: row.test, session: row.session, title: row.session.title + ': ' + row.test.title }); });
  tasks.forEach(function (t) { calItems.push({ kind: 'task', task: t, title: t.title }); });
  if (calItems.length) {
    const googleFirst = preferGoogleCalendar();
    root.appendChild(h('section', { class: 'block cal-add' },
      h('h2', { class: 'block-title' }, 'Add to your calendar'),
      h('p', { class: 'block-note' }, googleFirst
        ? 'Upload the whole week at once, or tap Add to Google Calendar on each item.'
        : 'Upload the whole week at once, or tap an item to add it to Apple Calendar or another calendar app. Google Calendar is there too.'),
      h('p', { class: 'small-note' }, CAL_COPY_NOTE),
      h('div', { class: 'cal-add-list' }, calItems.map(function (it) {
        return h('div', { class: 'cal-add-item' },
          h('p', { class: 'row-title' }, it.title),
          h('div', { class: 'btn-row' }, calendarActionButtons(it)));
      }))));
  }
}

/* ---------- Time Detective ---------- */

function activeElapsedMs(a) {
  return a.accumMs + (a.state === 'running' ? Math.max(0, Date.now() - a.startedAt) : 0);
}

function clockText(ms) {
  const total = Math.floor(ms / 1000);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return (hrs ? hrs + ':' : '') + Dates.pad(mins) + ':' + Dates.pad(secs);
}

function diffText(c) {
  const d = c.actual - c.guess;
  if (Math.abs(d) <= 2) return 'On target';
  return d > 0 ? '+' + d + ' min' : Math.abs(d) + ' min less';
}

function caseStats(cases) {
  let g = 0, a = 0;
  cases.forEach(function (c) { g += c.guess; a += c.actual; });
  return { n: cases.length, guess: g, actual: a, avgDiff: cases.length ? (a - g) / cases.length : 0, lowPct: a ? Math.round((a - g) / a * 100) : 0 };
}

function bar(kind, fraction) {
  const el = h('div', { class: 'bar ' + kind });
  el.style.width = Math.round(Math.max(0, Math.min(1, fraction)) * 100) + '%';
  return el;
}

function patternCard() {
  const cases = Store.data.cases;
  if (cases.length < 3) {
    return h('section', { class: 'card' }, h('h2', { class: 'card-title' }, 'Your pattern'),
      h('p', { class: 'sheet-text' }, 'Finish ' + (3 - cases.length) + ' more ' + (3 - cases.length === 1 ? 'case' : 'cases') + ' and your pattern shows up here.'));
  }
  const st = caseStats(cases);
  const avg = Math.round(st.avgDiff);
  let sentence;
  if (st.lowPct >= 10) sentence = 'You usually guess about ' + st.lowPct + ' percent low. Add a few extra minutes to your next guess.';
  else if (st.lowPct <= -10) sentence = 'You usually guess about ' + Math.abs(st.lowPct) + ' percent high. You leave room, which is smart. Try trimming a few minutes.';
  else sentence = 'Your guesses are close to your real times. Keep guessing first.';

  const bySubject = groupCasesBySubject(cases);
  const subjects = Object.keys(bySubject).filter(function (k) { return bySubject[k].length >= 2; });
  let max = 1;
  const rows = subjects.map(function (k) {
    const s = caseStats(bySubject[k]);
    const g = Math.round(s.guess / s.n);
    const a = Math.round(s.actual / s.n);
    max = Math.max(max, g, a);
    return { name: k, g: g, a: a, n: s.n };
  });

  return h('section', { class: 'card' },
    h('h2', { class: 'card-title' }, 'Your pattern'),
    h('p', { class: 'big-stat' }, avg > 0 ? '+' + avg + ' min' : avg < 0 ? Math.abs(avg) + ' min less' : 'Right on'),
    h('p', { class: 'block-note' }, 'Average gap between your guess and the clock, over ' + plural(st.n, 'case') + '.'),
    h('p', { class: 'sheet-text' }, sentence),
    rows.length ? h('div', { class: 'subj' }, h('h3', null, 'By subject'), rows.map(function (r) {
      return h('div', { class: 'subj-row' },
        h('div', { class: 'subj-name' }, h('span', null, r.name), h('span', { class: 'muted' }, 'guess ' + r.g + ', actual ' + r.a + ' min')),
        bar('guess', r.g / max),
        bar('actual', r.a / max));
    }), h('p', { class: 'legend' }, h('span', { class: 'swatch guess' }), 'Guess ', h('span', { class: 'swatch actual' }), 'Actual')) : null);
}

function historyCard() {
  const cases = Store.data.cases.slice().sort(function (a, b) { return b.at - a.at; }).slice(0, 30);
  if (!cases.length) return null;
  return section('Case history', '', cases.map(function (c) {
    const d = c.actual - c.guess;
    return h('div', { class: 'row case' },
      h('div', { class: 'row-main-static' },
        h('span', { class: 'row-title' }, c.title),
        h('span', { class: 'row-sub' },
          c.subject ? h('span', { class: 'tag blue' }, c.subject) : null,
          h('span', { class: 'tag' }, 'Guess ' + c.guess + ', actual ' + c.actual),
          h('span', { class: 'tag ' + (d > 2 ? 'warm' : 'good') }, diffText(c))),
        c.note ? h('span', { class: 'case-note' }, c.note) : null));
  }));
}

function focusElapsed(f) {
  return f.accumMs + (f.state === 'running' ? Math.max(0, Date.now() - f.startedAt) : 0);
}

function focusLeft(f) {
  const total = f.mode === 'break' ? 5 * 60000 : 25 * 60000;
  return Math.max(0, total - focusElapsed(f));
}

function renderFocusCard(root) {
  let f = Store.data.focus || { mode: 'focus', state: 'ready', startedAt: 0, accumMs: 0, breakOn: false, logged: false };
  if (f.state === 'running' && focusLeft(f) <= 0) {
    f = { mode: f.mode, state: 'paused', startedAt: 0, accumMs: f.mode === 'break' ? 5 * 60000 : 25 * 60000, breakOn: f.breakOn, logged: f.logged };
    Store.setFocus(f);
  }
  const left = focusLeft(f);
  const finished = left <= 0 && f.state !== 'ready';
  const digits = h('div', { class: 'digits', role: 'timer', 'aria-label': 'Focus time left' }, clockText(left));
  const tick = function () {
    const cur = Store.data.focus || f;
    digits.textContent = clockText(focusLeft(cur));
    if (cur.state === 'running' && focusLeft(cur) <= 0) {
      Store.setFocus({ mode: cur.mode, state: 'paused', startedAt: 0, accumMs: cur.mode === 'break' ? 5 * 60000 : 25 * 60000, breakOn: cur.breakOn, logged: cur.logged });
      App.refresh();
    }
  };
  const card = h('section', { class: 'card timer-card focus-card' },
    h('h2', { class: 'card-title' }, f.mode === 'break' ? '5-minute break' : '25-minute focus'),
    h('p', { class: 'sheet-text' }, 'A short block next to Time Detective. Pause or reset any time.'),
    digits,
    h('p', { class: 'timer-state' }, finished ? (f.mode === 'break' ? 'Break is done.' : "Time's up.") : f.state === 'running' ? 'Running. You can lock your phone.' : f.state === 'paused' ? 'Paused.' : 'Ready when you are.'));
  const controls = h('div', { class: 'timer-controls' });
  if (finished) {
    /* The block is over. Resume would not add time. */
  } else if (f.state !== 'running') {
    controls.appendChild(h('button', {
      class: 'btn btn-primary big', type: 'button',
      onclick: function () {
        Store.setFocus({ mode: f.mode, state: 'running', startedAt: Date.now(), accumMs: f.accumMs, breakOn: f.breakOn, logged: f.logged });
        App.refresh();
      }
    }, icon('play', 24), f.state === 'paused' ? 'Resume' : 'Start'));
  } else {
    controls.appendChild(h('button', {
      class: 'btn btn-secondary big', type: 'button',
      onclick: function () {
        Store.setFocus({ mode: f.mode, state: 'paused', startedAt: 0, accumMs: focusElapsed(f), breakOn: f.breakOn, logged: f.logged });
        App.refresh();
      }
    }, icon('pause', 24), 'Pause'));
  }
  controls.appendChild(h('button', {
    class: 'btn btn-quiet big', type: 'button',
    onclick: function () {
      Store.setFocus({ mode: 'focus', state: 'ready', startedAt: 0, accumMs: 0, breakOn: f.breakOn, logged: false });
      App.refresh();
    }
  }, 'Reset'));
  card.appendChild(controls);
  card.appendChild(h('button', {
    class: 'switch' + (f.breakOn ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': f.breakOn ? 'true' : 'false',
    onclick: function () {
      Store.setFocus({ mode: f.mode, state: f.state, startedAt: f.startedAt, accumMs: f.accumMs, breakOn: !f.breakOn, logged: f.logged });
      App.refresh();
    }
  }, h('span', { class: 'switch-track' }, h('span', { class: 'switch-knob' })), h('span', null, 'Offer a 5-minute break after')));
  if (f.mode === 'focus' && focusElapsed(f) >= 25 * 60000 && !f.logged) {
    card.appendChild(h('button', {
      class: 'btn btn-primary', type: 'button',
      onclick: function () {
        Store.markTonight('focus');
        if (f.breakOn) Store.setFocus({ mode: 'break', state: 'ready', startedAt: 0, accumMs: 0, breakOn: true, logged: true });
        else Store.setFocus({ mode: 'focus', state: 'ready', startedAt: 0, accumMs: 0, breakOn: f.breakOn, logged: true });
        App.refresh();
        toastIfSaved('Focus session logged. Nice work.');
      }
    }, 'Log this session'));
  }
  if (f.mode === 'break' && finished) {
    card.appendChild(h('button', {
      class: 'btn btn-primary', type: 'button',
      onclick: function () {
        Store.setFocus({ mode: 'focus', state: 'ready', startedAt: 0, accumMs: 0, breakOn: true, logged: false });
        App.refresh();
      }
    }, 'Start another focus block'));
  }
  root.appendChild(card);
  tick();
  if (f.state === 'running') UI.focusTimerId = setInterval(tick, 400);
}

function renderDetectiveHome(root) {
  renderFocusCard(root);
  root.appendChild(h('div', { class: 'steps' },
    ['Guess', 'Clock', 'Compare'].map(function (s, i) {
      return h('span', { class: 'step' }, h('b', null, String(i + 1)), s);
    })));
  root.appendChild(h('p', { class: 'block-note lead' }, 'Guess first, then clock it. The gap between the two is information, not a character flaw.'));

  const open = Store.data.tasks.filter(function (t) { return !t.done; }).sort(function (a, b) { return a.due < b.due ? -1 : 1; });
  const list = open.map(function (t) {
    return h('button', { class: 'row pick', type: 'button', onclick: function () { UI.det = { mode: 'guess', taskId: t.id, title: t.title, subject: t.subject, minutes: t.est || 0, custom: '' }; App.refresh(); } },
      h('span', { class: 'row-main-static' }, h('span', { class: 'row-title' }, t.title),
        h('span', { class: 'row-sub' }, t.subject ? h('span', { class: 'tag blue' }, t.subject) : null, t.est ? h('span', { class: 'tag' }, 'You wrote ' + t.est + ' min') : null)),
      h('span', { class: 'go' }, icon('right')));
  });
  let otherName = '';
  const otherInput = h('input', { class: 'input', type: 'text', maxlength: Store.LIMITS.title, placeholder: 'Reading, studying, a project', autocomplete: 'off', oninput: function (e) { otherName = e.target.value; } });
  const otherErr = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const other = h('div', { class: 'other-case' }, field('Or name your own case', otherInput), otherErr,
    h('button', {
      class: 'btn btn-secondary', type: 'button', onclick: function () {
        const t = otherName.trim();
        if (!t) { otherErr.textContent = 'Give the case a name first.'; otherErr.hidden = false; otherInput.focus(); return; }
        UI.det = { mode: 'guess', taskId: '', title: t, subject: '', minutes: 0, custom: '' };
        App.refresh();
      }
    }, 'Start this case'));

  root.appendChild(section('Start a case', list.length ? 'Pick homework to clock.' : 'No unfinished homework. Name your own case below.', list));
  root.appendChild(other);
  root.appendChild(patternCard());
  const hist = historyCard();
  if (hist) root.appendChild(hist);
}

function renderDetectiveGuess(root) {
  const d = UI.det;
  root.appendChild(h('button', { class: 'back', type: 'button', onclick: function () { UI.det = { mode: 'home' }; App.refresh(); } }, icon('left', 20), 'Back'));
  root.appendChild(h('section', { class: 'card' },
    h('p', { class: 'step-tag' }, 'Step 1 of 3, Guess'),
    h('h2', { class: 'detail-title' }, d.title),
    h('p', { class: 'sheet-text' }, d.minutes ? 'How long will it take? Keep your guess or change it.' : 'How long will it take? Make your guess.'),
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Guess in minutes' }, EST_CHIPS.map(function (m) {
      return chip(m + ' min', d.minutes === m && !d.custom, function () { d.minutes = m; d.custom = ''; App.refresh(false, 'g-' + m); }, 'g-' + m);
    })),
    field('Or type your own guess (minutes)', h('input', {
      class: 'input', type: 'number', inputmode: 'numeric', min: 1, max: Store.LIMITS.minutes, value: d.custom,
      oninput: function (e) {
        d.custom = e.target.value;
        d.minutes = Math.max(0, Math.min(Store.LIMITS.minutes, Math.round(Number(e.target.value) || 0)));
        document.querySelectorAll('[data-k^="g-"]').forEach(function (b) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
      }
    })),
    h('p', { class: 'form-error', id: 'guess-err', role: 'alert', hidden: true }),
    h('button', {
      class: 'btn btn-primary', type: 'button', onclick: function () {
        if (!d.minutes || d.minutes < 1) {
          const err = document.getElementById('guess-err');
          err.textContent = 'Pick a guess first. Guess, then clock it.';
          err.hidden = false;
          return;
        }
        Store.setActive({ taskId: d.taskId, title: d.title, subject: d.subject, guess: d.minutes, state: 'ready', startedAt: 0, accumMs: 0 });
        UI.det = { mode: 'home' };
        App.refresh();
      }
    }, 'Lock in my guess')));
}

function renderTimer(root) {
  const a = Store.data.activeCase;
  const digits = h('div', { class: 'digits', role: 'timer', 'aria-label': 'Elapsed time' }, clockText(activeElapsedMs(a)));
  const live = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  let lastSpoken = -1;
  const tick = function () {
    const ms = activeElapsedMs(Store.data.activeCase || a);
    digits.textContent = clockText(ms);
    const bucket = Math.floor(ms / 30000);
    if (bucket !== lastSpoken) {
      lastSpoken = bucket;
      live.textContent = 'Elapsed time: ' + plural(Math.floor(ms / 60000), 'minute') + (bucket % 2 === 1 ? ' 30 seconds' : '');
    }
  };

  function begin() {
    a.state = 'running';
    a.startedAt = Date.now();
    Store.setActive(a);
    App.refresh();
  }
  function pause() {
    a.accumMs = activeElapsedMs(a);
    a.state = 'paused';
    a.startedAt = 0;
    Store.setActive(a);
    App.refresh();
  }
  function finish() {
    const ms = activeElapsedMs(a);
    const actual = Math.max(1, Math.round(ms / 60000));
    const saved = Store.addCase({
      taskId: a.taskId, title: a.title, subject: a.subject, guess: a.guess, actual: actual,
      note: '', date: Dates.today(), at: Date.now()
    });
    Store.setActive(null);
    const linked = a.taskId ? Store.task(a.taskId) : null;
    UI.det = { mode: 'result', caseId: saved ? saved.id : '', taskId: linked ? linked.id : '', markDone: !!(linked && !linked.done), note: '', guess: a.guess, actual: actual, title: a.title };
    App.refresh();
  }

  const controls = h('div', { class: 'timer-controls' });
  if (a.state === 'ready') {
    controls.appendChild(h('button', { class: 'giant-start', type: 'button', onclick: begin }, icon('play', 40), h('span', null, 'Start')));
  } else {
    controls.appendChild(h('button', { class: 'btn btn-secondary big', type: 'button', onclick: a.state === 'running' ? pause : begin },
      icon(a.state === 'running' ? 'pause' : 'play', 24), a.state === 'running' ? 'Pause' : 'Resume'));
    controls.appendChild(h('button', { class: 'btn btn-primary big', type: 'button', onclick: finish }, icon('check', 24), 'Done'));
  }

  root.appendChild(h('section', { class: 'card timer-card' },
    h('p', { class: 'step-tag' }, 'Step 2 of 3, Clock'),
    h('h2', { class: 'detail-title' }, a.title),
    h('p', { class: 'sheet-text' }, 'Your guess: ' + a.guess + ' min'),
    digits,
    live,
    h('p', { class: 'timer-state' }, a.state === 'ready' ? 'Ready when you are.' : a.state === 'running' ? 'The clock is running. You can lock your phone. It keeps counting.' : 'Paused.'),
    controls,
    h('button', {
      class: 'link-btn', type: 'button', onclick: function () {
        confirmSheet({ title: 'Drop this case?', message: 'The clock stops and nothing is saved.', confirmText: 'Drop it', danger: true }).then(function (yes) {
          if (!yes) return;
          Store.setActive(null);
          App.refresh();
        });
      }
    }, 'Drop this case')));

  tick();
  if (a.state === 'running') UI.timerId = setInterval(tick, 500);
}

function renderResult(root) {
  const d = UI.det;
  const diff = d.actual - d.guess;
  let headline, body, noteLabel;
  if (Math.abs(diff) <= 2) {
    headline = 'Right on target';
    body = 'Within 2 minutes of your guess. That is a sharp read.';
    noteLabel = 'Anything to remember? (optional)';
  } else if (diff > 0) {
    headline = '+' + diff + ' min longer than you guessed';
    body = 'That is information, not a character flaw. Next time, add a few minutes to your guess.';
    noteLabel = 'What took longer than I thought? (optional)';
  } else {
    headline = Math.abs(diff) + ' min shorter than you guessed';
    body = 'Nice. You finished faster than you thought. Trust that a little more next time.';
    noteLabel = 'What helped? (optional)';
  }

  root.appendChild(h('section', { class: 'card result' },
    h('p', { class: 'step-tag' }, 'Step 3 of 3, Compare'),
    h('h2', { class: 'detail-title' }, d.title),
    h('div', { class: 'compare' },
      h('div', { class: 'cmp' }, h('span', { class: 'cmp-label' }, 'Guess'), h('span', { class: 'cmp-num' }, d.guess + ' min')),
      h('div', { class: 'cmp actual' }, h('span', { class: 'cmp-label' }, 'Actual'), h('span', { class: 'cmp-num' }, d.actual + ' min'))),
    h('p', { class: 'result-head' + (diff > 2 ? ' warm' : '') }, headline),
    h('p', { class: 'sheet-text' }, body),
    field(noteLabel, h('input', { class: 'input', type: 'text', maxlength: Store.LIMITS.note, autocomplete: 'off', oninput: function (e) { d.note = e.target.value; } })),
    d.taskId ? h('button', {
      class: 'switch' + (d.markDone ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': d.markDone ? 'true' : 'false', 'data-k': 'mark-done',
      onclick: function () { d.markDone = !d.markDone; App.refresh(false, 'mark-done'); }
    }, h('span', { class: 'switch-track' }, h('span', { class: 'switch-knob' })), h('span', null, 'Mark homework as done')) : null,
    h('button', {
      class: 'btn btn-primary', type: 'button', onclick: function () {
        if (d.note.trim()) Store.updateCaseNote(d.caseId, d.note.trim());
        if (d.taskId && d.markDone) Store.setTaskDone(d.taskId, true);
        UI.det = { mode: 'home' };
        App.refresh();
        toastIfSaved('Case saved. Nice work.');
      }
    }, 'Save this case')));
}

function renderDetective(root) {
  if (Store.data.activeCase) { renderTimer(root); return; }
  if (UI.det.mode === 'home' || !UI.det.mode) { renderDetectiveHome(root); return; }
  if (UI.det.mode === 'guess') renderDetectiveGuess(root);
  else if (UI.det.mode === 'result') renderResult(root);
  else renderDetectiveHome(root);
}

/* ---------- Review ---------- */

function moodBalls(value, onPick) {
  const wrap = h('div', { class: 'moods', role: 'group', 'aria-labelledby': 'mood-label' });
  for (let i = 1; i <= 5; i++) {
    wrap.appendChild(h('button', {
      class: 'mood' + (i <= value ? ' on' : ''), type: 'button', 'aria-pressed': i === value ? 'true' : 'false',
      'aria-label': i + ' of 5' + (i === 1 ? ', rough' : i === 5 ? ', great' : ''), 'data-k': 'mood-' + i, onclick: function () { onPick(i); }
    }, icon('ball', 30), h('span', { class: 'mood-num', 'aria-hidden': 'true' }, String(i))));
  }
  return wrap;
}

function weekStats(start) {
  const days = [];
  for (let i = 0; i < 7; i++) days.push(Dates.add(start, i));
  const end = days[6];
  const tasks = Store.data.tasks.filter(function (t) { return t.due >= start && t.due <= end; });
  let practices = 0, games = 0;
  days.forEach(function (d) {
    Store.eventsOn(d).forEach(function (e) { if (e.type === 'practice') practices++; else if (e.type === 'game') games++; });
  });
  const cases = Store.data.cases.filter(function (c) { return c.date >= start && c.date <= end; });
  return { due: tasks.length, done: tasks.filter(function (t) { return t.done; }).length, practices: practices, games: games, cases: cases.length, gap: caseStats(cases).avgDiff };
}

function renderReview(root) {
  const key = Dates.monday(Dates.today());
  if (UI.reviewKey !== key || !UI.reviewDraft) {
    const existing = Store.data.reviews[key];
    UI.reviewKey = key;
    UI.reviewDraft = existing ? { worked: existing.worked, longer: existing.longer, change: existing.change, mood: existing.mood } : { worked: '', longer: '', change: '', mood: 0 };
  }
  const draft = UI.reviewDraft;
  const st = weekStats(key);
  const gapText = st.cases ? (Math.round(st.gap) > 0 ? '+' + Math.round(st.gap) + ' min' : Math.round(st.gap) < 0 ? Math.abs(Math.round(st.gap)) + ' min less' : 'Right on') : 'None yet';

  root.appendChild(h('p', { class: 'block-note lead' }, 'Film study for your week. Keep one thing. Change one thing.'));
  root.appendChild(h('section', { class: 'card' },
    h('h2', { class: 'card-title' }, 'Week of ' + Dates.short(key)),
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('span', { class: 'stat-num' }, st.done + ' of ' + st.due), h('span', { class: 'stat-label' }, 'homework done')),
      h('div', { class: 'stat' }, h('span', { class: 'stat-num' }, String(st.practices + st.games)), h('span', { class: 'stat-label' }, plural(st.practices, 'practice') + ', ' + plural(st.games, 'game'))),
      h('div', { class: 'stat' }, h('span', { class: 'stat-num' }, String(st.cases)), h('span', { class: 'stat-label' }, st.cases === 1 ? 'detective case' : 'detective cases')),
      h('div', { class: 'stat' }, h('span', { class: 'stat-num' }, gapText), h('span', { class: 'stat-label' }, 'average gap')))));

  const area = function (label, prop) {
    return field(label, h('textarea', { class: 'input', rows: 3, maxlength: Store.LIMITS.note, oninput: function (e) { draft[prop] = e.target.value; } }, draft[prop]));
  };
  const moodBox = h('div', { class: 'field' });
  const drawMood = function () {
    clear(moodBox);
    moodBox.appendChild(h('span', { class: 'field-label', id: 'mood-label' }, 'How did the week feel?'));
    moodBox.appendChild(moodBalls(draft.mood, function (i) {
      draft.mood = i;
      drawMood();
      const el = moodBox.querySelector('[data-k="mood-' + i + '"]');
      if (el) el.focus();
    }));
  };
  drawMood();

  root.appendChild(h('section', { class: 'card' },
    h('h2', { class: 'card-title' }, 'Your review'),
    area('What worked this week?', 'worked'),
    area('What took longer than I thought?', 'longer'),
    area('One thing I will change next week', 'change'),
    moodBox,
    h('button', {
      class: 'btn btn-primary', type: 'button', onclick: function () {
        const savedReview = Store.saveReview(key, draft);
        if (savedReview) UI.shareAfterReview = true;
        App.refresh();
        if (!savedReview) toast('Could not save.');
        else {
          toastIfSaved('Review saved. Nice film study.');
          const prompt = document.querySelector('#view .share-app-prompt');
          if (prompt && prompt.scrollIntoView) prompt.scrollIntoView({ block: 'nearest' });
        }
      }
    }, Store.data.reviews[key] ? 'Update my review' : 'Save my review')));

  if (UI.shareAfterReview) root.appendChild(shareAppPrompt());

  const past = Object.keys(Store.data.reviews).filter(function (k) { return k !== key; }).sort().reverse();
  if (past.length) {
    root.appendChild(section('Past reviews', '', past.map(function (k) {
      const r = Store.data.reviews[k];
      const qa = function (q, a) { return a ? h('div', { class: 'qa' }, h('p', { class: 'qa-q' }, q), h('p', null, a)) : null; };
      return h('details', { class: 'past' },
        h('summary', null, h('span', null, 'Week of ' + Dates.short(k)), r.mood ? h('span', { class: 'tag' }, r.mood + ' of 5') : null),
        h('div', { class: 'past-body' },
          qa('What worked', r.worked), qa('What took longer than I thought', r.longer), qa('One thing to change', r.change),
          !r.worked && !r.longer && !r.change ? h('p', { class: 'muted' }, 'No notes that week.') : null));
    })));
  }
}
