'use strict';
/* Client-side study plan helpers: countdowns, Coming Up, Tonight's 10 minutes, sample weeks, guide readiness. */

const Plan = (function () {
  function today() { return Dates.today(); }

  function nextTest() {
    const list = Store.upcomingTests(today());
    return list.length ? list[0] : null;
  }

  function countdownText(test) {
    if (!test) return '';
    return Labels.countdown(Dates.diff(today(), test.date), Labels.t('test'));
  }

  function comingUp(limit) {
    const day = today();
    const items = [];
    Store.data.tests.forEach(function (t) {
      if (t.done || t.date < day) return;
      items.push({
        kind: 'test',
        id: t.id,
        title: t.title,
        subject: t.subject,
        date: t.date,
        days: Dates.diff(day, t.date),
        major: true
      });
    });
    Store.data.tasks.forEach(function (t) {
      if (t.done || t.due < day) return;
      const major = t.est >= 45 || /\b(project|paper|essay|lab|report|midterm|final|exam|test)\b/i.test(t.title);
      if (!major && Dates.diff(day, t.due) > 7) return;
      items.push({
        kind: 'homework',
        id: t.id,
        title: t.title,
        subject: t.subject,
        date: t.due,
        days: Dates.diff(day, t.due),
        major: major
      });
    });
    Store.data.events.forEach(function (e) {
      if (e.type !== 'game') return;
      const date = e.repeat ? nextGameDay(e, day) : e.date;
      if (!date || date < day) return;
      items.push({
        kind: 'game',
        id: e.id,
        title: e.title,
        subject: e.sport,
        date: date,
        days: Dates.diff(day, date),
        major: true
      });
    });
    items.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.kind === 'test' && b.kind !== 'test') return -1;
      if (b.kind === 'test' && a.kind !== 'test') return 1;
      return (a.title || '').localeCompare(b.title || '');
    });
    return items.slice(0, limit || 8);
  }

  function nextGameDay(e, from) {
    for (let i = 0; i < 21; i++) {
      const d = Dates.add(from, i);
      if (Store.occursOn(e, d)) return d;
    }
    return '';
  }

  function tonightItems() {
    const day = today();
    const items = [];
    Store.sessionsOn(day).forEach(function (row) {
      if (row.session.done) return;
      items.push({
        id: 'session:' + row.session.id,
        kind: 'session',
        title: row.session.title + ': ' + row.test.title,
        note: Labels.t('test') + ' ' + Dates.label(row.test.date, day),
        testId: row.test.id,
        sessionId: row.session.id
      });
    });
    Store.data.tasks.filter(function (t) { return !t.done && t.due <= day; })
      .sort(function (a, b) { return (a.est || 99) - (b.est || 99); })
      .slice(0, 2)
      .forEach(function (t) {
        items.push({
          id: 'task:' + t.id,
          kind: 'task',
          title: t.title,
          note: t.est ? t.est + ' min' : 'Quick win',
          taskId: t.id
        });
      });
    const mistakes = mistakeCount();
    if (mistakes) {
      items.push({
        id: 'mistakes',
        kind: 'mistakes',
        title: 'Redo ' + mistakes + ' saved mistake' + (mistakes === 1 ? '' : 's'),
        note: 'Study tab'
      });
    }
    if (!items.length) {
      items.push({
        id: 'focus',
        kind: 'focus',
        title: 'Start a 25-minute focus block',
        note: 'Time Detective tab'
      });
    }
    return items.slice(0, 4);
  }

  function mistakeCount() {
    let n = 0;
    const guides = Store.data.guides || {};
    Object.keys(guides).forEach(function (k) {
      n += (guides[k].mistakes || []).length;
    });
    return n;
  }

  function weekDays(start) {
    const mon = start || Dates.monday(today());
    const days = [];
    for (let i = 0; i < 7; i++) days.push(Dates.add(mon, i));
    return days;
  }

  function dayCount(day) {
    return Store.tasksDueOn(day).length + Store.eventsOn(day).length + Store.testsOn(day).length + Store.sessionsOn(day).length;
  }

  function cardsFromGuide(guide, version) {
    const v = guide.versions[version] || guide.versions.plain;
    return (v.sections || []).map(function (sec, i) {
      return {
        id: 'c' + i,
        front: sec.heading || ('Point ' + (i + 1)),
        back: sec.key || (sec.body && sec.body[0]) || ''
      };
    }).filter(function (c) { return c.front && c.back; });
  }

  function shortAnswer(text) {
    const raw = String(text || '').trim();
    const first = raw.split(/(?<=[.!?])\s+/)[0] || raw;
    return first.length > 72 ? first.slice(0, 69).trim() + '...' : first;
  }

  function quizFromGuide(guide, version) {
    const v = guide.versions[version] || guide.versions.plain;
    const pool = (v.tryIt || []).map(function (t) { return shortAnswer(t.a); });
    return (v.tryIt || []).map(function (t, i) {
      const answer = shortAnswer(t.a);
      const choices = [answer];
      pool.forEach(function (a) {
        if (choices.length < 4 && a !== answer && choices.indexOf(a) < 0) choices.push(a);
      });
      while (choices.length < 2) choices.push('I need to check my notes.');
      return { id: 'q' + i, q: t.q, a: answer, full: t.a, choices: shuffle(choices, guide.id + i) };
    });
  }

  function shuffle(list, seed) {
    const out = list.slice();
    let n = 0;
    String(seed || 'x').split('').forEach(function (ch) { n = (n * 33 + ch.charCodeAt(0)) % 997; });
    for (let i = out.length - 1; i > 0; i--) {
      n = (n * 17 + 11) % 997;
      const j = n % (i + 1);
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function readiness(guideId, cardCount, quizCount) {
    const g = Store.guideProgress(guideId);
    const cards = g.cards || {};
    let reviewed = 0;
    let got = 0;
    Object.keys(cards).forEach(function (k) {
      reviewed += 1;
      if (cards[k] === 'got') got += 1;
    });
    const cardTotal = Math.max(cardCount || 0, 1);
    const flashPct = Math.min(1, reviewed / cardTotal);
    const quizPct = g.quizDone && g.quizTotal ? g.quizCorrect / g.quizTotal : 0;
    const mistakes = (g.mistakes || []).length;
    const mistakePct = g.quizDone || reviewed ? (mistakes ? Math.max(0, 1 - mistakes / Math.max(quizCount + cardCount, 1)) : 1) : 0;
    const readPct = g.read ? 1 : 0;
    const pct = Math.round((readPct * 0.2 + flashPct * 0.3 + quizPct * 0.3 + mistakePct * 0.2) * 100);
    const steps = [!!g.read, reviewed >= cardTotal && cardTotal > 0, !!g.quizDone, mistakes === 0 && (!!g.quizDone || reviewed > 0)];
    return { pct: Math.max(0, Math.min(100, pct)), steps: steps, reviewed: reviewed, got: got, mistakes: mistakes };
  }

  function sampleWeek(level) {
    const day = today();
    const mon = Dates.monday(day);
    const college = level === 'college';
    const uid = Store.uid;
    const T = function (title, subject, offset, est) {
      return { id: uid(), title: title, subject: subject, due: Dates.add(day, offset), est: est, notes: '', done: false, doneOn: '', sample: true };
    };
    if (college) {
      const examDate = Dates.add(day, 6);
      return {
        profile: { name: 'Alex', sports: 'Basketball', thing: 'basketball' },
        tasks: [
          T('Chem lab report', 'Chemistry', 1, 60),
          T('History paper outline', 'History', 2, 45),
          T('Calc problem set 6', 'Math', 0, 40),
          T('Read chapter 4, 12 pages', 'English', 0, 25)
        ],
        events: [
          { id: uid(), type: 'other', title: 'Chemistry lecture', sport: '', date: mon, start: '09:30', end: '10:45', repeat: true, days: [0, 2, 4], skips: [], home: 'home', location: 'Science hall', sample: true },
          { id: uid(), type: 'other', title: 'History seminar', sport: '', date: Dates.add(mon, 1), start: '13:00', end: '14:15', repeat: true, days: [1, 3], skips: [], home: 'home', location: '', sample: true },
          { id: uid(), type: 'tutor', title: 'Chemistry tutoring', sport: 'Campus tutoring center', date: Dates.add(mon, 1), start: '15:00', end: '16:00', repeat: true, days: [1], skips: [], home: 'home', location: 'Library 204', sample: true },
          { id: uid(), type: 'practice', title: 'Basketball practice', sport: 'Basketball', date: mon, start: '18:00', end: '19:30', repeat: true, days: [1, 3], skips: [], home: 'home', location: 'Campus gym', sample: true },
          { id: uid(), type: 'club', title: 'Debate club', sport: 'Debate club', date: Dates.add(mon, 2), start: '17:00', end: '18:00', repeat: true, days: [2], skips: [], home: 'home', location: 'Student union', sample: true },
          { id: uid(), type: 'job', title: 'Work-Study library shift', sport: 'Campus library', date: Dates.add(mon, 4), start: '12:00', end: '15:00', repeat: true, days: [4], skips: [], home: 'home', location: 'Campus library', sample: true },
          { id: uid(), type: 'game', title: 'Game vs Riverside', sport: 'Basketball', date: Dates.add(mon, 5), start: '15:00', end: '17:00', repeat: false, days: [], skips: [], home: 'away', location: 'Riverside gym', sample: true }
        ],
        tests: [{
          id: uid(), title: 'Chemistry midterm', subject: 'Chemistry', date: examDate, start: '10:00', notes: 'Gas laws and stoichiometry.',
          done: false, doneOn: '', sample: true, sessions: Store.buildSessions(examDate, day, [])
        }]
      };
    }
    const testDate = Dates.add(day, 5);
    const music = level === 'middle';
    return {
      profile: { name: music ? 'Sam' : 'Jordan', sports: music ? 'Band' : 'Basketball', thing: music ? 'music' : 'basketball' },
      tasks: [
        T(music ? 'Math homework 3.1' : 'Math worksheet 4.2', 'Math', 0, 30),
        T('English reading log', 'English', 0, 20),
        T('History chapter questions', 'History', 1, 25),
        T(music ? 'Science vocab cards' : 'Science lab questions', 'Science', 2, 20)
      ],
      events: [
        {
          id: uid(), type: music ? 'other' : 'practice', title: music ? 'Band rehearsal' : 'Practice', sport: music ? 'Band' : 'Basketball',
          date: mon, start: music ? '15:30' : '16:00', end: music ? '16:30' : '17:30', repeat: true, days: music ? [0, 2] : [0, 2, 4],
          skips: [], home: 'home', location: '', sample: true
        },
        {
          id: uid(), type: music ? 'other' : 'game', title: music ? 'Winter concert' : 'Game vs Lakeview', sport: music ? 'Band' : 'Basketball',
          date: Dates.add(mon, 5), start: music ? '19:00' : '10:00', end: music ? '20:30' : '11:30', repeat: false, days: [],
          skips: [], home: 'home', location: music ? 'Auditorium' : 'Main gym', sample: true
        },
        {
          id: uid(), type: 'other', title: 'Study hall', sport: '', date: Dates.add(day, 1), start: '14:00', end: '14:40',
          repeat: false, days: [], skips: [], home: 'home', location: '', sample: true
        }
      ],
      tests: [{
        id: uid(), title: music ? 'Science quiz: habitats' : 'Science test: Gas laws', subject: 'Science', date: testDate,
        start: '', notes: '', done: false, doneOn: '', sample: true, sessions: Store.buildSessions(testDate, day, [])
      }]
    };
  }

  return {
    nextTest: nextTest,
    countdownText: countdownText,
    comingUp: comingUp,
    tonightItems: tonightItems,
    weekDays: weekDays,
    dayCount: dayCount,
    cardsFromGuide: cardsFromGuide,
    quizFromGuide: quizFromGuide,
    shortAnswer: shortAnswer,
    readiness: readiness,
    sampleWeek: sampleWeek,
    mistakeCount: mistakeCount
  };
})();
