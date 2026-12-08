'use strict';
/* Share my week with a parent. The summary is written on this phone. It leaves only if the student shares or copies it. */

const Share = (function () {
  const DAYS_ES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const TEST_RE = /\b(test|quiz|exam|midterm|final|examen|prueba)\b/i;

  function es() { return Store.langPref() === 'es'; }

  /* The app itself stays English. Spanish is only for the share sheet and its button. */
  function applyLang() {
    if (document.documentElement && document.documentElement.lang !== 'en') document.documentElement.lang = 'en';
  }

  function rangeText(start, end) {
    const raw = Dates.range(start, end);
    if (!raw || !es()) return raw;
    return raw.replace(' to ', ' a ');
  }

  /* First name only. Skip anything that looks like an email or a long number. */
  function firstName() {
    const raw = String((Store.data && Store.data.profile && Store.data.profile.name) || '').trim();
    if (!raw) return '';
    const first = raw.split(/\s+/)[0].replace(/[^\S\r\n]+/g, '');
    if (!first || first.length > 20) return '';
    if (/@/.test(first) || /\d{3,}/.test(first)) return '';
    return first;
  }

  function longDate(s) {
    if (!es()) return Dates.long(s);
    const d = Dates.parse(s);
    return DAYS_ES[Dates.weekday(s)] + ', ' + d.getDate() + ' de ' + MONTHS_ES[d.getMonth()];
  }

  function daysFor(range) {
    const today = Dates.today();
    const start = range === 'next7' ? today : Dates.monday(today);
    const days = [];
    for (let i = 0; i < 7; i++) days.push(Dates.add(start, i));
    return days;
  }

  function isTest(title) { return TEST_RE.test(title || ''); }

  function taskLine(t) {
    const title = t.title || '';
    if (es()) {
      const kind = isTest(title) ? 'Examen o prueba: ' : 'Tarea: ';
      return kind + title + (t.done ? ' (hecho)' : '');
    }
    const kind = isTest(title) ? 'Test: ' : 'Homework: ';
    return kind + title + (t.done ? ' (done)' : '');
  }

  function eventLine(e) {
    const type = e.type === 'practice'
      ? (es() ? 'Práctica' : 'Practice')
      : e.type === 'game'
        ? (es() ? 'Partido' : 'Game')
        : (es() ? 'Ensayo o evento' : 'Rehearsal or event');
    const time = rangeText(e.start, e.end);
    const parts = [type + ': ' + (e.title || '')];
    if (e.sport) parts.push(e.sport);
    if (time) parts.push(time);
    return parts.join(', ');
  }

  function eventSort(a, b) {
    const as = a.start || '99:99';
    const bs = b.start || '99:99';
    if (as < bs) return -1;
    if (as > bs) return 1;
    return 0;
  }

  function heading(range, name) {
    const next = range === 'next7';
    if (es()) {
      if (name) {
        return next
          ? 'Hola, estos son los próximos 7 días de ' + name + ', de Full Score™.'
          : 'Hola, esta es la semana de ' + name + ', de Full Score™.';
      }
      return next
        ? 'Hola, este es el plan de los próximos 7 días, de Full Score™.'
        : 'Hola, este es el plan de esta semana, de Full Score™.';
    }
    if (name) {
      return next
        ? 'Hi, this is ' + name + '\'s next 7 days from Full Score™.'
        : 'Hi, this is ' + name + '\'s week from Full Score™.';
    }
    return next
      ? 'Hi, here is the plan for the next 7 days from Full Score™.'
      : 'Hi, here is this week\'s plan from Full Score™.';
  }

  function emptyLine(range) {
    if (es()) {
      return range === 'next7'
        ? 'Todavía no hay nada planeado para los próximos 7 días.'
        : 'Todavía no hay nada planeado para esta semana.';
    }
    return range === 'next7'
      ? 'Nothing is planned for the next 7 days yet.'
      : 'Nothing is planned for this week yet.';
  }

  function footer() {
    return es()
      ? 'Enviado desde Full Score™ by The GUS Experience™'
      : 'Sent from Full Score™ by The GUS Experience™';
  }

  function build(range) {
    const days = daysFor(range === 'next7' ? 'next7' : 'week');
    const name = firstName();
    const lines = [heading(range === 'next7' ? 'next7' : 'week', name), ''];
    let any = false;
    days.forEach(function (d) {
      const tasks = Store.tasksDueOn(d).slice().sort(function (a, b) {
        const at = isTest(a.title) ? 0 : 1;
        const bt = isTest(b.title) ? 0 : 1;
        if (at !== bt) return at - bt;
        return (a.title || '').localeCompare(b.title || '');
      });
      const events = Store.eventsOn(d).slice().sort(eventSort);
      if (!tasks.length && !events.length) return;
      any = true;
      lines.push(longDate(d));
      tasks.forEach(function (t) { lines.push(taskLine(t)); });
      events.forEach(function (e) { lines.push(eventLine(e)); });
      lines.push('');
    });
    if (!any) {
      lines.push(emptyLine(range === 'next7' ? 'next7' : 'week'));
      lines.push('');
    }
    lines.push(footer());
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  function canShare() {
    return typeof navigator.share === 'function';
  }

  function shareTitle(range) {
    const name = firstName();
    if (es()) {
      if (name) return range === 'next7' ? 'Los próximos 7 días de ' + name : 'La semana de ' + name;
      return range === 'next7' ? 'Próximos 7 días, de Full Score™' : 'Esta semana, de Full Score™';
    }
    if (name) return range === 'next7' ? name + '\'s next 7 days' : name + '\'s week from Full Score™';
    return range === 'next7' ? 'Next 7 days from Full Score™' : 'This week from Full Score™';
  }

  function copy(text, preview) {
    const okMsg = es() ? 'Copiado. Pégalo en un mensaje o correo para tu familia.' : 'Copied. Paste it into a text or email to your parent.';
    const holdMsg = es() ? 'Mantén presionado el texto para copiarlo.' : 'Press and hold the text to copy it.';
    const done = function () { toast(okMsg); };
    const manual = function () {
      if (preview && preview.focus) preview.focus();
      if (preview && preview.select) preview.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (ok) done(); else toast(holdMsg);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, manual);
    else manual();
  }

  function smsHref(text) {
    return 'sms:?&body=' + encodeURIComponent(text).replace(/'/g, '%27');
  }

  function shareOrCopy(text, range, preview) {
    if (!canShare()) {
      copy(text, preview);
      return;
    }
    const payload = { text: text, title: shareTitle(range) };
    navigator.share(payload).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      copy(text, preview);
    });
  }

  const words = {
    title: function () { return es() ? 'Compartir mi semana' : 'Share my week with a parent'; },
    intro: function () {
      return es()
        ? 'Tú eliges si lo envías. El texto se escribe en este teléfono. Si lo compartes, lo copias o lo mandas por mensaje, esa app recibe el texto. Full Score no nos lo envía.'
        : 'You choose whether to send it. The text is written on this phone. If you share, copy, or text it, that app gets the message. Full Score does not send it to us.';
    },
    which: function () { return es() ? 'Qué días' : 'Which days'; },
    thisWeek: function () { return es() ? 'Esta semana' : 'This week'; },
    next7: function () { return es() ? 'Próximos 7 días' : 'Next 7 days'; },
    preview: function () { return es() ? 'Vista previa' : 'Preview'; },
    share: function () { return es() ? 'Compartir' : 'Share'; },
    copy: function () { return es() ? 'Copiar' : 'Copy'; },
    sms: function () { return es() ? 'Enviar por mensaje' : 'Text in Messages'; },
    fallback: function () {
      return es()
        ? 'Si Compartir no está disponible, copia el texto o envíalo por mensaje.'
        : 'If Share is not available, copy the text or text it in Messages.';
    }
  };

  return {
    build: build,
    daysFor: daysFor,
    firstName: firstName,
    canShare: canShare,
    applyLang: applyLang,
    es: es,
    words: words,
    copy: copy,
    shareOrCopy: shareOrCopy,
    smsHref: smsHref,
    shareTitle: shareTitle
  };
})();

function shareWeekButton() {
  const label = Share.es() ? 'Compartir mi semana' : 'Share my week with a parent';
  const btn = h('button', { class: 'btn btn-secondary', type: 'button', onclick: openShareWeek, 'data-k': 'share-week' },
    icon('share', 22), label);
  if (Share.es()) btn.setAttribute('lang', 'es');
  return h('div', { class: 'share-week' }, btn);
}

function openShareWeek() {
  const s = { range: 'week' };
  openSheet({
    title: Share.words.title(),
    lang: Share.es() ? 'es' : '',
    build: function (body) {
      function draw(focusKey) {
        clear(body);
        const text = Share.build(s.range);
        body.appendChild(h('p', { class: 'sheet-text' }, Share.words.intro()));
        body.appendChild(chipGroup(Share.words.which(), [
          chip(Share.words.thisWeek(), s.range === 'week', function () { s.range = 'week'; draw('share-week-range'); }, 'share-week-range'),
          chip(Share.words.next7(), s.range === 'next7', function () { s.range = 'next7'; draw('share-next7'); }, 'share-next7')
        ]));
        const preview = h('textarea', {
          class: 'input share-preview', rows: 12, readonly: true, 'aria-label': Share.words.preview(), value: text
        });
        body.appendChild(field(Share.words.preview(), preview));
        const actions = [
          h('button', {
            class: 'btn btn-primary', type: 'button', 'data-k': 'share-send',
            onclick: function () { Share.shareOrCopy(preview.value, s.range, preview); }
          }, icon('share', 22), Share.canShare() ? Share.words.share() : Share.words.copy())
        ];
        if (Share.canShare()) {
          actions.push(h('button', {
            class: 'btn btn-secondary', type: 'button', 'data-k': 'share-copy',
            onclick: function () {
              Share.copy(preview.value, preview);
            }
          }, Share.words.copy()));
        } else {
          actions.push(h('a', {
            class: 'btn btn-secondary', href: Share.smsHref(preview.value), 'data-k': 'share-sms'
          }, Share.words.sms()));
          body.appendChild(h('p', { class: 'small-note' }, Share.words.fallback()));
        }
        body.appendChild(h('div', { class: 'btn-row' }, actions));
        if (focusKey) {
          const el = body.querySelector('[data-k="' + focusKey + '"]');
          if (el) el.focus();
        }
      }
      draw();
    }
  });
}
