'use strict';
/* One tap calendar reminders. Builds a standard .ics file (RFC 5545) on this phone, with an alert (VALARM).
   Nothing is sent anywhere. The optional Google Calendar link only opens if the kid taps it. */

const Cal = (function () {
  const DAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
  const UID_HOST = '@fullscore.gusexperience.org';
  const GOOGLE_IMPORT = 'https://calendar.google.com/calendar/u/0/r/settings/export';

  /* Alerts for things with a time (practice, game, rehearsal). Minutes before the start. */
  const TIMED_ALERTS = [
    { id: 'm0', label: 'When it starts', min: 0 },
    { id: 'm15', label: '15 min before', min: 15 },
    { id: 'm30', label: '30 min before', min: 30 },
    { id: 'm60', label: '1 hour before', min: 60 },
    { id: 'm120', label: '2 hours before', min: 120 },
    { id: 'night', label: '6 PM the night before', night: true },
    { id: 'none', label: 'No alert', none: true }
  ];
  /* Alerts for all day things (homework due, tests). Minutes from midnight at the start of the day. */
  const DAY_ALERTS = [
    { id: 'night', label: '6 PM the night before', offset: -360 },
    { id: 'two', label: '6 PM two nights before', offset: -1800 },
    { id: 'morning', label: '7 AM that morning', offset: 420 },
    { id: 'none', label: 'No alert', none: true }
  ];

  function pad(n) { return String(n).padStart(2, '0'); }
  function compactDate(ymd) { return ymd.replace(/-/g, ''); }
  function compactTime(t) { return t.replace(':', '') + '00'; }
  function minutesOf(t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); }
  function timeOf(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }

  /* A missing end is one hour later, including after midnight. */
  function timedEnd(date, start, end) {
    const startMin = minutesOf(start);
    let endMin = end ? minutesOf(end) : startMin + 60;
    let endDate = date;
    if (endMin >= 24 * 60) {
      endMin -= 24 * 60;
      endDate = Dates.add(date, 1);
    }
    return { date: endDate, time: timeOf(endMin) };
  }

  function stampUtc(d) {
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' +
      pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z';
  }

  /* TEXT values: no control characters, and the four special characters escaped. */
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200E\u200F\u2028-\u202E\u2066-\u2069]/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\n/g, '\\n');
  }

  /* Lines longer than 75 bytes are folded (CRLF plus one space), never inside a character. */
  function fold(line) {
    const enc = new TextEncoder();
    if (enc.encode(line).length <= 75) return line;
    const out = [];
    let cur = '';
    let curBytes = 0;
    let limit = 75;
    Array.from(line).forEach(function (ch) {
      const b = enc.encode(ch).length;
      if (curBytes + b > limit) {
        out.push(cur);
        cur = '';
        curBytes = 0;
        limit = 74;
      }
      cur += ch;
      curBytes += b;
    });
    out.push(cur);
    return out.join('\r\n ');
  }

  function durationMinutes(min) {
    if (min === 0) return 'PT0M';
    return (min < 0 ? '-' : '') + 'PT' + Math.abs(min) + 'M';
  }

  /* First day on or after start that is one of the repeat days. */
  function firstRepeatDay(start, days) {
    for (let i = 0; i < 7; i++) {
      const d = Dates.add(start, i);
      if (days.indexOf(Dates.weekday(d)) >= 0) return d;
    }
    return start;
  }

  function uidPart(v) {
    return String(v == null ? '' : v).replace(/[^A-Za-z0-9._-]/g, '');
  }

  /* Turns a saved item into a plain description of one calendar entry.
     item: {kind: 'task', task} or {kind: 'event', event, day, every}
     or {kind: 'test', test} or {kind: 'session', test, session} */
  function entryFor(item) {
    if (item.kind === 'task') {
      const t = item.task;
      return {
        uid: 'task-' + uidPart(t.id) + UID_HOST,
        title: 'Due: ' + t.title,
        date: t.due,
        allDay: true,
        details: (t.subject ? t.subject + '. ' : '') + 'From Full Score.',
        location: '',
        rrule: '',
        exdates: []
      };
    }
    if (item.kind === 'test') {
      const t = item.test;
      if (!t) return { uid: 'test-missing' + UID_HOST, title: 'Test', date: Dates.today(), allDay: true, details: 'From Full Score.', location: '', rrule: '', exdates: [] };
      const timed = !!(t.start && Dates.validTime(t.start));
      const span = timed ? timedEnd(t.date, t.start, '') : null;
      return {
        uid: 'test-' + uidPart(t.id) + UID_HOST,
        title: (Labels.college() ? 'Exam: ' : 'Test: ') + t.title,
        date: t.date,
        allDay: !timed,
        start: timed ? t.start : '',
        end: span ? span.time : '',
        endDate: span ? span.date : '',
        details: (t.subject ? t.subject + '. ' : '') + 'From Full Score.',
        location: '',
        rrule: '',
        exdates: []
      };
    }
    if (item.kind === 'session') {
      const s = item.session;
      const t = item.test;
      if (!s || !t) return { uid: 'session-missing' + UID_HOST, title: 'Study session', date: Dates.today(), allDay: true, details: 'From Full Score.', location: '', rrule: '', exdates: [] };
      const timed = !!(s.start && Dates.validTime(s.start));
      const span = timed ? timedEnd(s.date, s.start, s.end) : null;
      return {
        uid: 'session-' + uidPart(s.id) + UID_HOST,
        title: 'Study: ' + s.title + ': ' + t.title,
        date: s.date,
        allDay: !timed,
        start: timed ? s.start : '',
        end: span ? span.time : '',
        endDate: span ? span.date : '',
        details: (t.subject ? t.subject + '. ' : '') + 'Study session from Full Score.',
        location: '',
        rrule: '',
        exdates: []
      };
    }
    const e = item.event;
    const every = item.every === true && e.repeat;
    const date = every ? firstRepeatDay(e.date, e.days) : item.day;
    const extra = [];
    extra.push(Labels.eventName(e.type));
    if (e.sport) extra.push(e.sport);
    if (e.type === 'game') extra.push(e.home === 'home' ? 'Home' : 'Away');
    const span = e.start ? timedEnd(date, e.start, e.end) : null;
    const entry = {
      uid: 'event-' + uidPart(e.id) + (every ? '' : '-' + compactDate(date)) + UID_HOST,
      title: e.title,
      date: date,
      allDay: !e.start,
      start: e.start,
      end: span ? span.time : '',
      endDate: span ? span.date : '',
      details: (extra.length ? extra.join(', ') + '. ' : '') + 'From Full Score.',
      location: e.location || '',
      rrule: every ? 'FREQ=WEEKLY;BYDAY=' + e.days.slice().sort().map(function (d) { return DAY_CODES[d]; }).join(',') : '',
      exdates: every ? e.skips.filter(function (d) { return d >= date && e.days.indexOf(Dates.weekday(d)) >= 0; }).sort() : []
    };
    return entry;
  }

  function alertsFor(entry) { return entry.allDay ? DAY_ALERTS : TIMED_ALERTS; }

  /* The trigger is always relative to the start, so it works the same on every repeat. */
  function triggerFor(entry, alertId) {
    const list = alertsFor(entry);
    const a = list.filter(function (x) { return x.id === alertId; })[0] || list[entry.allDay ? 0 : 2];
    if (a.none) return null;
    if (entry.allDay) return { value: durationMinutes(a.offset), label: a.label };
    if (a.night) return { value: durationMinutes(-(minutesOf(entry.start) + 360)), label: a.label };
    return { value: durationMinutes(-a.min), label: a.label };
  }

  function calendarHead() {
    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//The GUS Experience//Full Score ' + APP_VERSION + '//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];
  }

  function veventLines(entry, alertId, now) {
    const lines = [
      'BEGIN:VEVENT',
      'UID:' + entry.uid,
      'DTSTAMP:' + stampUtc(now || new Date())
    ];
    if (entry.allDay) {
      lines.push('DTSTART;VALUE=DATE:' + compactDate(entry.date));
      lines.push('DTEND;VALUE=DATE:' + compactDate(Dates.add(entry.date, 1)));
    } else {
      /* Floating local time: the phone shows it at this clock time in its own time zone. */
      lines.push('DTSTART:' + compactDate(entry.date) + 'T' + compactTime(entry.start));
      lines.push('DTEND:' + compactDate(entry.endDate || entry.date) + 'T' + compactTime(entry.end));
    }
    if (entry.rrule) lines.push('RRULE:' + entry.rrule);
    entry.exdates.forEach(function (d) {
      lines.push(entry.allDay ? 'EXDATE;VALUE=DATE:' + compactDate(d) : 'EXDATE:' + compactDate(d) + 'T' + compactTime(entry.start));
    });
    lines.push('SUMMARY:' + esc(entry.title));
    lines.push('DESCRIPTION:' + esc(entry.details));
    if (entry.location) lines.push('LOCATION:' + esc(entry.location));
    lines.push('TRANSP:' + (entry.allDay ? 'TRANSPARENT' : 'OPAQUE'));
    const trig = triggerFor(entry, alertId);
    if (trig) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(entry.title), 'TRIGGER:' + trig.value, 'END:VALARM');
    }
    lines.push('END:VEVENT');
    return lines;
  }

  function pack(lines) {
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  function build(item, alertId, now) {
    const entry = entryFor(item);
    return pack(calendarHead().concat(veventLines(entry, alertId, now), ['END:VCALENDAR']));
  }

  function weekStartOf(start) {
    if (Dates.valid(start)) return Dates.monday(start);
    return Dates.monday(Dates.today());
  }

  /* Every class, tutoring, practice, club, Work-Study / Job, game, test, due assignment, and study session in this Monday to Sunday week. */
  function weekItems(weekStart) {
    const days = [];
    const start = weekStartOf(weekStart);
    for (let i = 0; i < 7; i++) days.push(Dates.add(start, i));
    const items = [];
    days.forEach(function (day) {
      Store.eventsOn(day).forEach(function (e) {
        items.push({ kind: 'event', event: e, day: day, every: false });
      });
      Store.testsOn(day).forEach(function (t) {
        items.push({ kind: 'test', test: t });
      });
      Store.sessionsOn(day).forEach(function (row) {
        items.push({ kind: 'session', test: row.test, session: row.session });
      });
      Store.tasksDueOn(day).forEach(function (t) {
        items.push({ kind: 'task', task: t });
      });
    });
    return items;
  }

  function defaultAlert(item, entry) {
    if (!entry.allDay) return 'm30';
    if (item && item.kind === 'session') return 'morning';
    return 'night';
  }

  function buildWeek(weekStart, now) {
    const items = weekItems(weekStart);
    if (!items.length) return '';
    const stamp = now || new Date();
    let lines = calendarHead();
    items.forEach(function (item) {
      const entry = entryFor(item);
      lines = lines.concat(veventLines(entry, defaultAlert(item, entry), stamp));
    });
    lines.push('END:VCALENDAR');
    return pack(lines);
  }

  function weekFileName(weekStart) {
    return 'full-score-week-' + weekStartOf(weekStart) + '.ics';
  }

  function fileName(item) {
    const entry = entryFor(item);
    const slug = entry.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'plan';
    return 'full-score-' + slug + '-' + entry.date + '.ics';
  }

  /* The only Google address the app builds. Fixed host and path. URLSearchParams encodes apostrophes. */
  const GOOGLE_BASE = 'https://calendar.google.com/calendar/render?action=TEMPLATE';
  function googleLink(item) {
    const entry = entryFor(item);
    const dates = entry.allDay
      ? compactDate(entry.date) + '/' + compactDate(Dates.add(entry.date, 1))
      : compactDate(entry.date) + 'T' + compactTime(entry.start) + '/' + compactDate(entry.endDate || entry.date) + 'T' + compactTime(entry.end);
    let details = entry.details;
    /* Google template links cannot take skipped dates. Name them in the details instead. */
    if (entry.exdates.length) {
      details += ' Skipped days: ' + entry.exdates.map(function (d) { return Dates.short(d); }).join(', ') + '. Google Calendar will not remove those days. Delete them in Google if you need to.';
    }
    const params = new URLSearchParams();
    params.set('action', 'TEMPLATE');
    params.set('text', entry.title);
    params.set('dates', dates);
    params.set('details', details);
    if (entry.location) params.set('location', entry.location);
    if (entry.rrule) params.set('recur', 'RRULE:' + entry.rrule);
    return 'https://calendar.google.com/calendar/render?' + params.toString();
  }

  function isIos() {
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function isStandalone() {
    return navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }

  /* Android, Chromebook, and desktop: save a .ics file. iOS ignores a download of a blob, especially
     from the home screen app, so we open the file instead (often in Safari, which can Add it).
     A standalone home screen app never navigates away, so the planner stays on screen. */
  function downloadIcs(ics, name) {
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    if (isIos()) {
      const dataUrl = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
      const win = window.open(dataUrl, '_blank', 'noopener,noreferrer');
      if (!win && !isStandalone()) window.location.href = dataUrl;
      if (!win && isStandalone()) return 'ios-blocked';
      return 'ios-open';
    }
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    return 'download';
  }

  function download(item, alertId) {
    return downloadIcs(build(item, alertId), fileName(item));
  }

  function downloadWeek(weekStart) {
    const ics = buildWeek(weekStart);
    if (!ics) return 'empty';
    return downloadIcs(ics, weekFileName(weekStart));
  }

  return {
    TIMED_ALERTS: TIMED_ALERTS,
    DAY_ALERTS: DAY_ALERTS,
    GOOGLE_BASE: GOOGLE_BASE,
    GOOGLE_IMPORT: GOOGLE_IMPORT,
    UID_HOST: UID_HOST,
    entryFor: entryFor,
    alertsFor: alertsFor,
    build: build,
    fileName: fileName,
    weekItems: weekItems,
    buildWeek: buildWeek,
    weekFileName: weekFileName,
    googleLink: googleLink,
    download: download,
    downloadWeek: downloadWeek,
    isIos: isIos,
    isStandalone: isStandalone
  };
})();

const CAL_COPY_NOTE = 'This adds a new copy in your phone calendar. It does not change a copy you already added. If you edit, skip, or delete the plan here, change that copy in your calendar too.';

function preferGoogleCalendar() {
  return Store.calendarPref() !== 'apple';
}

function eventNeedsCalendarChoice(item) {
  return !!(item && item.kind === 'event' && item.event && item.event.repeat);
}

function calendarItem(item) {
  if (item.kind === 'event') return { kind: 'event', event: item.event, day: item.day, every: item.every === true };
  return item;
}

function googleCalendarLink(item) {
  const full = calendarItem(item);
  /* Repeating plans still get a one tap link for this day. The sheet can add every week. */
  if (full.kind === 'event') full.every = item.every === true;
  return h('a', {
    class: item.primary ? 'btn btn-primary' : 'btn btn-secondary slim',
    href: Cal.googleLink(full),
    target: '_blank',
    rel: 'noopener noreferrer',
    'data-k': 'cal-google',
    onclick: function (e) {
      const sheet = e.currentTarget && e.currentTarget.closest ? e.currentTarget.closest('.sheet-body') : null;
      if (sheet) revealShareAppPrompt(sheet);
    }
  }, 'Add to Google Calendar');
}

function appleCalendarButton(item, primary) {
  const full = calendarItem(item);
  const label = Cal.isIos() ? 'Open in Apple Calendar' : 'Add to Apple Calendar or other';
  return h('button', {
    class: primary ? 'btn btn-primary' : 'btn btn-secondary slim',
    type: 'button',
    'data-k': 'cal-apple',
    onclick: function () { openCalendarSheet(full); }
  }, icon('calendar', 22), label);
}

function calendarActionButtons(item) {
  const googleFirst = preferGoogleCalendar();
  const oneDay = { kind: item.kind, task: item.task, test: item.test, session: item.session, event: item.event, day: item.day, every: false, primary: googleFirst };
  const g = googleCalendarLink(oneDay);
  /* Repeating plans still ask before Apple or every week, and they also keep a one tap Google link for this day. */
  if (eventNeedsCalendarChoice(item)) {
    const choose = h('button', {
      class: 'btn btn-secondary',
      type: 'button',
      'data-k': 'cal-choose',
      onclick: function () { openCalendarSheet({ kind: 'event', event: item.event, day: item.day }); }
    }, icon('calendar', 22), 'Add to my calendar');
    return googleFirst ? [g, choose] : [choose, g];
  }
  const a = appleCalendarButton(item, !googleFirst);
  return googleFirst ? [g, a] : [a, g];
}

function uploadWeekButton(weekStart) {
  return h('button', {
    class: 'btn btn-secondary',
    type: 'button',
    'data-k': 'upload-week',
    onclick: function () { openWeekUploadSheet(weekStart); }
  }, icon('calendar', 22), 'Upload week to Google Calendar');
}

function openWeekUploadSheet(weekStart) {
  const start = Dates.valid(weekStart) ? Dates.monday(weekStart) : Dates.monday(Dates.today());
  const s = { step: 1 };
  openSheet({
    title: 'Upload week to Google Calendar',
    build: function (body) {
      function draw() {
        clear(body);
        const items = Cal.weekItems(start);
        body.appendChild(h('p', { class: 'sheet-text' }, 'Week of ' + Dates.short(start) + '. The file is made on this phone. Google Calendar or Apple Calendar sees it only if you pick the file.'));
        if (!items.length) {
          body.appendChild(h('p', { class: 'sheet-text' }, Labels.college()
            ? 'Nothing is on this week yet. Add a class, tutoring, practice, club, Work-Study / Job, exam, assignment, or study session, then come back to upload the week.'
            : 'Nothing is on this week yet. Add a practice, activity, game, test, homework due date, or study session, then come back to upload the week.'));
          return;
        }
        body.appendChild(h('p', { class: 'small-note' }, 'Step ' + s.step + ' of 2'));
        if (s.step === 1) {
          body.appendChild(h('h3', { class: 'detail-title' }, 'Download this week\'s calendar file (.ics)'));
          body.appendChild(h('p', { class: 'sheet-text' }, 'This file has ' + plural(items.length, 'item') + ' for the week, with reminders. Timed events get an alert 30 minutes before. Tests get a reminder the night before.'));
          body.appendChild(h('button', {
            class: 'btn btn-primary', type: 'button', 'data-k': 'week-ics',
            onclick: function () {
              const mode = Cal.downloadWeek(start);
              if (mode === 'empty') {
                toast('Nothing is on this week yet.');
                draw();
                return;
              }
              if (mode === 'download') toast('Calendar file saved. Next, open Google Calendar Import.');
              else if (mode === 'ios-blocked') toast('This home screen app could not open the calendar file. Open Full Score in Safari and try again.');
              else toast('If the file did not open, try this in Safari.');
              s.exported = true;
              s.step = 2;
              draw();
            }
          }, icon('download', 22), 'Download this week\'s calendar file (.ics)'));
        } else {
          body.appendChild(h('h3', { class: 'detail-title' }, 'Open Google Calendar Import'));
          body.appendChild(h('p', { class: 'sheet-text' }, 'Pick the file you just downloaded to upload your whole week at once. On iPhone or Mac, you can also open the file directly in Apple Calendar.'));
          body.appendChild(h('a', {
            class: 'btn btn-primary',
            href: Cal.GOOGLE_IMPORT,
            target: '_blank',
            rel: 'noopener noreferrer',
            'data-k': 'week-import'
          }, 'Open Google Calendar Import'));
          body.appendChild(h('button', {
            class: 'btn btn-quiet', type: 'button', 'data-k': 'week-back',
            onclick: function () { s.step = 1; draw(); }
          }, 'Back to download'));
          if (s.exported) revealShareAppPrompt(body);
        }
      }
      draw();
    }
  });
}

/* The sheet behind every "Add to my calendar" button. */
function openCalendarSheet(item) {
  const s = { every: item.kind === 'event' && item.event.repeat, alert: '', exported: false };
  openSheet({
    title: 'Add to my calendar',
    build: function (body) {
      function draw(focusKey) {
        clear(body);
        const full = item.kind === 'event' ? { kind: 'event', event: item.event, day: item.day, every: s.every } : calendarItem(item);
        const entry = Cal.entryFor(full);
        const alerts = Cal.alertsFor(entry);
        if (!s.alert || !alerts.some(function (a) { return a.id === s.alert; })) s.alert = entry.allDay ? 'night' : 'm30';
        let when = entry.allDay ? Dates.long(entry.date) : Dates.long(entry.date) + ', ' + Dates.range(entry.start, entry.end);
        if (!entry.allDay && entry.endDate && entry.endDate !== entry.date) when += ' (ends the next day)';
        body.appendChild(h('h3', { class: 'detail-title' }, entry.title));
        body.appendChild(h('p', { class: 'sheet-text' }, s.every ? 'Every ' + item.event.days.slice().sort().map(function (i) { return Dates.DAYS_LONG[i]; }).join(', ') + ', starting ' + when + '.' : when + '.'));
        if (s.every && entry.exdates.length) {
          body.appendChild(h('p', { class: 'small-note' }, 'The Apple Calendar file leaves out days you skipped. A Google Calendar link cannot do that, so those days are written in the event details.'));
        }
        if (item.kind === 'event' && item.event.repeat) {
          body.appendChild(chipGroup('Which ones?', [
            chip('Every week', s.every, function () { s.every = true; draw('cal-every'); }, 'cal-every'),
            chip('Just ' + Dates.label(item.day, Dates.today()), !s.every, function () { s.every = false; draw('cal-one'); }, 'cal-one')
          ]));
        }
        body.appendChild(chipGroup('Remind me', alerts.map(function (a) {
          return chip(a.label, s.alert === a.id, function () { s.alert = a.id; draw('al-' + a.id); }, 'al-' + a.id);
        })));
        const ios = Cal.isIos();
        const home = ios && Cal.isStandalone();
        const googleFirst = preferGoogleCalendar();
        const appleLabel = ios ? 'Open in Apple Calendar' : 'Add to Apple Calendar or other';
        const googleBtn = h('a', {
          class: 'btn ' + (googleFirst ? 'btn-primary' : 'btn-secondary slim'),
          href: Cal.googleLink(full), target: '_blank', rel: 'noopener noreferrer', 'data-k': 'cal-google',
          onclick: function () { s.exported = true; revealShareAppPrompt(body); }
        }, 'Add to Google Calendar');
        const appleBtn = h('button', {
          class: 'btn ' + (googleFirst ? 'btn-secondary slim' : 'btn-primary'),
          type: 'button', 'data-k': 'cal-download',
          onclick: function () {
            const mode = Cal.download(full, s.alert);
            if (mode === 'download') toast('Calendar file saved. Open it to add it to your calendar.');
            else if (mode === 'ios-blocked') toast('This home screen app could not open the calendar file. Use Add to Google Calendar, or open Full Score in Safari and try again.');
            else if (home) toast('If Calendar did not open, use Add to Google Calendar, or try this in Safari.');
            else toast('If Calendar did not open, tap Add to Google Calendar.');
            s.exported = true;
            revealShareAppPrompt(body);
          }
        }, icon('calendar', 22), appleLabel);
        body.appendChild(h('div', { class: 'btn-row' }, googleFirst ? [googleBtn, appleBtn] : [appleBtn, googleBtn]));
        if (googleFirst) {
          body.appendChild(h('p', { class: 'sheet-text' }, 'Tap Add to Google Calendar to open a filled in event, then save it. For Apple Calendar or another app, use the second button.'));
        } else if (home) {
          body.appendChild(h('p', { class: 'sheet-text' }, 'You opened Full Score from your home screen. iPhone often cannot open a calendar file from a home screen app. Tap Open in Apple Calendar (it may switch to Safari), or tap Add to Google Calendar. You can also open this link in Safari and try again.'));
        } else if (ios) {
          body.appendChild(h('p', { class: 'sheet-text' }, 'Tap Open in Apple Calendar, then tap Add on the next screen. If nothing opens, tap Add to Google Calendar.'));
        } else {
          body.appendChild(h('p', { class: 'sheet-text' }, 'Your phone saves a calendar file. Open it and tap Add. The reminder comes with it.'));
        }
        body.appendChild(h('p', { class: 'small-note' }, 'The reminder choices above go with the Apple Calendar file. Google Calendar uses your usual Google alerts. You can change the default in Settings.'));
        body.appendChild(h('p', { class: 'small-note' }, CAL_COPY_NOTE));
        if (s.exported) {
          const prompt = shareAppPrompt();
          body.appendChild(prompt);
          if (!focusKey && prompt.scrollIntoView) prompt.scrollIntoView({ block: 'nearest' });
        }
        if (focusKey) {
          const el = body.querySelector('[data-k="' + focusKey + '"]');
          if (el) el.focus();
        }
      }
      draw();
    }
  });
}
