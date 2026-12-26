'use strict';
/* Saved athletics schedule links and on-device .ics import. Nothing is fetched from the network. */

const IcsImport = (function () {
  const MAX_EVENTS = 200;
  const MAX_BYTES = 2 * 1048576;

  function unfold(text) {
    return String(text || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
  }

  function unescapeText(v) {
    return String(v || '')
      .replace(/\\n/gi, ' ')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\')
      .trim();
  }

  function parseStamp(raw, params) {
    const value = String(raw || '').trim();
    const dateOnly = (params && /VALUE=DATE/i.test(params)) || /^\d{8}$/.test(value);
    if (dateOnly) {
      const d = value.slice(0, 8);
      const ymd = d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8);
      return Dates.valid(ymd) ? { date: ymd, time: '', allDay: true } : null;
    }
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(value);
    if (!m) return null;
    if (m[7]) {
      const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])));
      if (isNaN(dt.getTime())) return null;
      return { date: Dates.ymd(dt), time: Dates.pad(dt.getHours()) + ':' + Dates.pad(dt.getMinutes()), allDay: false };
    }
    const ymd = m[1] + '-' + m[2] + '-' + m[3];
    const time = m[4] + ':' + m[5];
    if (!Dates.valid(ymd) || !Dates.validTime(time)) return null;
    return { date: ymd, time: time, allDay: false };
  }

  function fieldMap(block) {
    const out = {};
    block.split('\n').forEach(function (line) {
      const cut = line.indexOf(':');
      if (cut < 1) return;
      const left = line.slice(0, cut);
      const name = left.split(';')[0].toUpperCase();
      if (!name) return;
      out[name] = { params: left, value: line.slice(cut + 1) };
    });
    return out;
  }

  function guessKind(title, location) {
    const text = ((title || '') + ' ' + (location || '')).toLowerCase();
    if (/\b(exam|test|quiz|midterm|final|examen|prueba)\b/.test(text)) return 'test';
    if (/\b(game|vs\.?|match|meet|tournament|scrimmage)\b/.test(text)) return 'game';
    if (/\b(practice|training|workout|rehearsal|lift|film)\b/.test(text)) return 'practice';
    if (/\b(tutor|tutoring)\b/.test(text)) return 'tutor';
    if (/\b(work-study|workstudy|shift|job)\b/.test(text)) return 'job';
    if (/\b(club|organization)\b/.test(text)) return 'club';
    if (/\b(lab)\b/.test(text)) return 'homework';
    if (/\b(lecture|class|seminar|section)\b/.test(text)) return 'other';
    if (/\b(homework|assignment|paper|essay|due)\b/.test(text)) return 'homework';
    return 'practice';
  }

  function parse(text) {
    if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'empty', events: [] };
    if (text.length > MAX_BYTES) return { ok: false, reason: 'size', events: [] };
    const unfolded = unfold(text);
    if (unfolded.indexOf('BEGIN:VEVENT') < 0) return { ok: false, reason: 'format', events: [] };
    const events = [];
    const parts = unfolded.split('BEGIN:VEVENT');
    for (let i = 1; i < parts.length && events.length < MAX_EVENTS; i++) {
      const block = parts[i].split('END:VEVENT')[0];
      const f = fieldMap(block);
      if (!f.DTSTART || !f.SUMMARY) continue;
      const start = parseStamp(f.DTSTART.value, f.DTSTART.params);
      if (!start) continue;
      const end = f.DTEND ? parseStamp(f.DTEND.value, f.DTEND.params) : null;
      const title = Store.clean(unescapeText(f.SUMMARY.value), Store.LIMITS.title);
      if (!title) continue;
      const location = f.LOCATION ? Store.clean(unescapeText(f.LOCATION.value), Store.LIMITS.short) : '';
      let endTime = '';
      if (end && !end.allDay && end.date === start.date && end.time && start.time && end.time > start.time) endTime = end.time;
      events.push({
        include: true,
        title: title,
        date: start.date,
        start: start.allDay ? '' : start.time,
        end: endTime,
        location: location,
        kind: guessKind(title, location)
      });
    }
    return { ok: events.length > 0, reason: events.length ? '' : 'none', events: events };
  }

  function importEvents(items) {
    let saved = 0;
    const failed = [];
    (items || []).forEach(function (it) {
      if (!it || !it.include) return;
      let ok = null;
      if (it.kind === 'test') {
        ok = Store.saveTest({ id: Store.uid(), title: it.title, subject: '', date: it.date, start: it.start || '', notes: it.location || '', done: false, doneOn: '' });
      } else if (it.kind === 'homework') {
        ok = Store.saveTask({ id: Store.uid(), title: it.title, subject: '', due: it.date, est: 0, notes: it.location || '', done: false, doneOn: '' });
      } else {
        const type = Store.EVENT_TYPES.indexOf(it.kind) >= 0 ? it.kind : 'other';
        ok = Store.saveEvent({
          id: Store.uid(), type: type, title: it.title, sport: '', date: it.date,
          start: it.start || '', end: it.start && it.end ? it.end : '', repeat: false, days: [], skips: [],
          home: 'home', location: it.location || ''
        });
      }
      if (ok) saved += 1;
      else failed.push(it);
    });
    return { saved: saved, failed: failed };
  }

  return { parse: parse, importEvents: importEvents, guessKind: guessKind, MAX_EVENTS: MAX_EVENTS, MAX_BYTES: MAX_BYTES };
})();

function scheduleLinksCard() {
  const links = Store.data.links || [];
  const card = h('section', { class: 'card schedule-links' },
    h('h2', { class: 'card-title' }, 'Saved schedule links'),
    h('p', { class: 'block-note' }, 'Save a team, athletics, TeamSnap, MaxPreps, or school portal page. One tap opens it. Links stay on this phone.'));
  if (!links.length) card.appendChild(h('p', { class: 'sheet-text' }, 'No links saved yet.'));
  links.forEach(function (link) {
    const host = Store.linkHost ? Store.linkHost(link.url) : '';
    const insecure = Store.linkIsHttp ? Store.linkIsHttp(link.url) : false;
    card.appendChild(h('div', { class: 'link-row' },
      h('a', { class: 'btn btn-secondary', href: link.url, target: '_blank', rel: 'noopener noreferrer' }, link.label),
      host ? h('p', { class: 'link-host' }, host) : null,
      insecure ? h('p', { class: 'link-http-warn' }, 'This link uses http, not https. Check the site name before you open it.') : null,
      h('button', {
        class: 'btn btn-quiet slim', type: 'button',
        onclick: function () {
          Store.removeLink(link.id);
          App.refresh();
          toastIfSaved('Link removed.');
        }
      }, 'Remove')));
  });
  card.appendChild(h('button', { class: 'btn btn-secondary', type: 'button', onclick: openLinkSheet }, 'Add a schedule link'));
  card.appendChild(h('button', { class: 'btn btn-secondary', type: 'button', onclick: openIcsSheet }, 'Import a calendar file'));
  return card;
}

function openLinkSheet() {
  const s = { label: '', url: '', error: '' };
  openSheet({
    title: 'Save a schedule link',
    build: function (body, api) {
      const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
      body.appendChild(h('p', { class: 'sheet-text' }, 'Paste an http or https link. Full Score does not open or download the page for you until you tap it.'));
      body.appendChild(field('Name', h('input', {
        class: 'input', type: 'text', maxlength: Store.LIMITS.short, placeholder: 'TeamSnap, athletics, MaxPreps', autocomplete: 'off',
        oninput: function (e) { s.label = e.target.value; }
      })));
      body.appendChild(field('Link', h('input', {
        class: 'input', type: 'url', maxlength: Store.LIMITS.url, placeholder: 'https://', autocomplete: 'off',
        oninput: function (e) { s.url = e.target.value; }
      }), 'Must start with http:// or https://. Prefer https://. The saved list shows the site name so a look-alike link cannot hide behind a trusted label.'));
      body.appendChild(err);
      body.appendChild(h('div', { class: 'btn-row' },
        h('button', {
          class: 'btn btn-primary', type: 'button',
          onclick: function () {
            const saved = Store.saveLink({ id: Store.uid(), label: s.label, url: s.url });
            if (!saved) {
              err.textContent = 'Need a name and a link that starts with http:// or https://.';
              err.hidden = false;
              return;
            }
            api.close();
            App.refresh();
            toastIfSaved('Schedule link saved.');
          }
        }, 'Save link'),
        h('button', { class: 'btn btn-quiet', type: 'button', onclick: function () { api.close(); } }, 'Cancel')));
    }
  });
}

function openIcsSheet() {
  const s = { events: [], error: '', fileName: '' };
  openSheet({
    title: 'Import a calendar file',
    page: true,
    docTitle: 'Import a calendar file | ' + APP_NAME,
    build: function (body) {
      const fileInput = h('input', { type: 'file', accept: '.ics,text/calendar', class: 'hidden-input', tabindex: '-1', 'aria-hidden': 'true' });
      const box = h('div');
      body.appendChild(h('p', { class: 'sheet-text' }, 'Pick an .ics file from your athletics site or school portal. Full Score reads it on this phone. Nothing is uploaded.'));
      body.appendChild(h('button', { class: 'btn btn-primary', type: 'button', onclick: function () { fileInput.click(); } }, 'Choose an .ics file'));
      body.appendChild(fileInput);
      body.appendChild(box);
      fileInput.addEventListener('change', function () {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        s.error = '';
        s.events = [];
        if (!file) return;
        if (file.size > IcsImport.MAX_BYTES) { s.error = 'That file is too big to import here.'; draw(); return; }
        const reader = new FileReader();
        reader.onload = function () {
          const parsed = IcsImport.parse(typeof reader.result === 'string' ? reader.result : '');
          if (!parsed.ok) {
            s.error = parsed.reason === 'size' ? 'That file is too big to import here.' : 'I could not find calendar events in that file.';
            draw();
            return;
          }
          s.fileName = file.name || 'calendar.ics';
          s.events = parsed.events;
          draw();
        };
        reader.onerror = function () { s.error = 'Could not read that file.'; draw(); };
        reader.readAsText(file);
      });
      function draw() {
        clear(box);
        if (s.error) box.appendChild(h('p', { class: 'form-error', role: 'alert' }, s.error));
        if (!s.events.length) return;
        const picked = s.events.filter(function (e) { return e.include; }).length;
        box.appendChild(h('p', { class: 'sheet-text' }, 'Found ' + plural(s.events.length, 'event') + ' in ' + s.fileName + '. ' + picked + ' selected. Check the type, then import.'));
        s.events.forEach(function (it, i) {
          const card = h('section', { class: 'card ocr-item' + (it.include ? '' : ' off') });
          card.appendChild(h('label', { class: 'switch-line' },
            h('input', { type: 'checkbox', class: 'box', checked: it.include, onchange: function (e) { it.include = e.target.checked; draw(); } }),
            h('span', null, 'Import item ' + (i + 1))));
          card.appendChild(h('p', { class: 'row-title' }, it.title));
          card.appendChild(h('p', { class: 'block-note' }, Dates.long(it.date) + (it.start ? ', ' + Dates.range(it.start, it.end) : '') + (it.location ? ' · ' + it.location : '')));
          const kinds = Labels.college()
            ? [
              ['other', Labels.t('other')],
              ['tutor', Labels.t('tutor')],
              ['practice', Labels.t('practice')],
              ['club', Labels.t('club')],
              ['job', Labels.t('job')],
              ['game', Labels.t('game')],
              ['test', Labels.t('test')],
              ['homework', Labels.t('homework')]
            ]
            : [
              ['practice', Labels.t('practice')],
              ['game', Labels.t('game')],
              ['other', Labels.t('other')],
              ['test', Labels.t('test')],
              ['homework', Labels.t('homework')]
            ];
          card.appendChild(field('Type', h('select', {
            class: 'input',
            onchange: function (e) { it.kind = e.target.value; }
          }, kinds.map(function (k) { return h('option', { value: k[0], selected: it.kind === k[0] }, k[1]); }))));
          box.appendChild(card);
        });
        box.appendChild(h('button', {
          class: 'btn btn-primary', type: 'button',
          onclick: function () {
            const result = IcsImport.importEvents(s.events);
            App.refresh();
            toastIfSaved(result.saved ? 'Imported ' + plural(result.saved, 'event') + '.' : 'Nothing was imported.');
          }
        }, 'Import the ones I picked'));
      }
      draw();
    }
  });
}
