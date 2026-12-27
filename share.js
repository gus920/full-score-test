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
        : e.type === 'tutor'
          ? (es() ? 'Tutoría' : 'Tutoring')
          : e.type === 'club'
            ? (es() ? 'Club' : 'Club')
            : e.type === 'job'
              ? (es() ? 'Trabajo' : 'Work-Study / Job')
              : (es() ? 'Ensayo o evento' : (Labels.college() ? 'Class or lecture' : 'Rehearsal or event'));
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
      const tests = Store.testsOn(d);
      const tasks = Store.tasksDueOn(d).slice().sort(function (a, b) {
        const at = isTest(a.title) ? 0 : 1;
        const bt = isTest(b.title) ? 0 : 1;
        if (at !== bt) return at - bt;
        return (a.title || '').localeCompare(b.title || '');
      });
      const events = Store.eventsOn(d).slice().sort(eventSort);
      if (!tasks.length && !events.length && !tests.length) return;
      any = true;
      lines.push(longDate(d));
      Store.testsOn(d).forEach(function (t) {
        lines.push((es() ? 'Examen: ' : (Labels.college() ? 'Exam: ' : 'Test: ')) + t.title);
      });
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

  /* Public app share. One tap. No sheet. Plans stay on this phone. */
  const APP_SHARE_TITLE = 'Full Score™ Student Planner';
  const APP_SHARE_TEXT = 'Check out Full Score™, a 100% free student planner with no login and full on-device privacy. Export your week straight to Google Calendar or Apple Calendar.';
  const APP_SHARE_URL = 'https://app.gusexperience.org';
  const APP_SHARE_COPIED = 'Link copied! Share it with friends, parents, or family.';
  const APP_SHARE_HOLD = 'Copy this link: https://app.gusexperience.org';

  function appSharePayload() {
    return { title: APP_SHARE_TITLE, text: APP_SHARE_TEXT, url: APP_SHARE_URL };
  }

  function appShareMessage() {
    return APP_SHARE_TEXT + ' ' + APP_SHARE_URL;
  }

  function copyAppShare() {
    const text = appShareMessage();
    const done = function () { toast(APP_SHARE_COPIED); };
    const manual = function () {
      let ok = false;
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.setAttribute('aria-hidden', 'true');
        area.style.position = 'fixed';
        area.style.left = '-9999px';
        document.body.appendChild(area);
        if (area.focus) area.focus();
        if (area.select) area.select();
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        if (area.remove) area.remove();
        else if (area.parentNode) area.parentNode.removeChild(area);
      } catch (e) { ok = false; }
      if (ok) done(); else toast(APP_SHARE_HOLD);
    };
    if (navigator.clipboard && window.isSecureContext && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, manual);
    } else manual();
  }

  function shareApp() {
    const payload = appSharePayload();
    if (typeof navigator.share !== 'function') {
      copyAppShare();
      return;
    }
    let result;
    try {
      result = navigator.share(payload);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      copyAppShare();
      return;
    }
    if (result && typeof result.then === 'function') {
      result.catch(function (err) {
        if (err && err.name === 'AbortError') return;
        copyAppShare();
      });
    }
  }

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
    shareTitle: shareTitle,
    appSharePayload: appSharePayload,
    appShareMessage: appShareMessage,
    copyAppShare: copyAppShare,
    shareApp: shareApp,
    APP_SHARE_TITLE: APP_SHARE_TITLE,
    APP_SHARE_TEXT: APP_SHARE_TEXT,
    APP_SHARE_URL: APP_SHARE_URL,
    APP_SHARE_COPIED: APP_SHARE_COPIED
  };
})();

function shareAppPrompt() {
  return h('div', { class: 'share-app-prompt' },
    h('button', {
      class: 'btn btn-secondary', type: 'button', 'data-k': 'share-app',
      onclick: function () { Share.shareApp(); }
    }, icon('share', 22), 'Share Full Score™ with friends, parents, and family'),
    h('p', { class: 'small-note' }, huddleLink('GUS Sunday Huddle')));
}

function revealShareAppPrompt(body) {
  if (!body || (body.querySelector && body.querySelector('.share-app-prompt'))) return;
  const prompt = shareAppPrompt();
  body.appendChild(prompt);
  if (prompt.scrollIntoView) prompt.scrollIntoView({ block: 'nearest' });
}

function shareWeekButton() {
  const wrap = h('div', { class: 'share-week' });
  wrap.appendChild(h('button', {
    class: 'btn btn-secondary', type: 'button', onclick: openWeekImage, 'data-k': 'share-week-image'
  }, icon('share', 22), 'Share week image'));
  if (Store.parentShareOn()) {
    const label = Share.es() ? 'Compartir mi semana' : Labels.t('parentShare');
    const btn = h('button', { class: 'btn btn-secondary', type: 'button', onclick: openShareWeek, 'data-k': 'share-week' },
      icon('copy', 22), label);
    if (Share.es()) btn.setAttribute('lang', 'es');
    wrap.appendChild(btn);
  }
  return wrap;
}

function weekImageDays() {
  return Share.daysFor('week');
}

function drawWeekImage() {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  const theme = Store.themePref();
  const bg = theme === 'forest' ? '#0B3D2E' : theme === 'sunset' ? '#3B1F4A' : '#071D49';
  const accent = theme === 'forest' ? '#E8A317' : theme === 'sunset' ? '#F0A04B' : '#F58426';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('Full Score', 72, 130);
  ctx.font = '32px sans-serif';
  ctx.fillStyle = '#C9D8F0';
  const name = Share.firstName();
  ctx.fillText(name ? name + '\'s week' : 'This week', 72, 184);
  ctx.fillText('Week of ' + Dates.short(Dates.monday(Dates.today())), 72, 228);
  let y = 290;
  weekImageDays().forEach(function (d) {
    if (y > 1760) return;
    const tests = Store.testsOn(d);
    const tasks = Store.tasksDueOn(d);
    const events = Store.eventsOn(d);
    ctx.fillStyle = accent;
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(Dates.DAYS_LONG[Dates.weekday(d)] + '  ' + Dates.short(d), 72, y);
    y += 40;
    ctx.fillStyle = '#ffffff';
    ctx.font = '28px sans-serif';
    const lines = [];
    tests.forEach(function (t) { lines.push((Labels.college() ? 'Exam: ' : 'Test: ') + t.title); });
    tasks.forEach(function (t) { lines.push((t.done ? 'Done: ' : 'Due: ') + t.title); });
    events.forEach(function (e) { lines.push(e.title + (e.start ? '  ' + Dates.time(e.start) : '')); });
    if (!lines.length) lines.push('Open day');
    const shown = lines.slice(0, 3);
    shown.forEach(function (line) {
      ctx.fillText(line.slice(0, 46), 88, y);
      y += 34;
    });
    if (lines.length > 3) {
      ctx.fillStyle = '#C9D8F0';
      ctx.fillText('+' + (lines.length - 3) + ' more', 88, y);
      y += 34;
    }
    y += 16;
  });
  ctx.fillStyle = '#C9D8F0';
  ctx.font = '26px sans-serif';
  ctx.fillText('Full Score by The GUS Experience', 72, 1840);
  ctx.fillText('Stays on this phone unless you share it.', 72, 1884);
  return canvas;
}

function canvasBlob(canvas) {
  return new Promise(function (resolve) {
    if (canvas.toBlob) canvas.toBlob(function (blob) { resolve(blob); }, 'image/png');
    else resolve(null);
  });
}

function downloadWeekImage(canvas) {
  canvasBlob(canvas).then(function (blob) {
    if (!blob) { toast('Could not make the week image.'); return; }
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: 'full-score-week-' + Dates.today() + '.png' });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    toast('Week image saved.');
  });
}

function shareWeekImage(canvas) {
  canvasBlob(canvas).then(function (blob) {
    if (!blob) { downloadWeekImage(canvas); return; }
    const file = typeof File === 'function' ? new File([blob], 'full-score-week.png', { type: 'image/png' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      navigator.share({ files: [file], title: 'My week from Full Score', text: 'My week from Full Score' }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        downloadWeekImage(canvas);
      });
      return;
    }
    downloadWeekImage(canvas);
  });
}

function openWeekImage() {
  openSheet({
    title: 'Share week image',
    build: function (body) {
      const canvas = drawWeekImage();
      canvas.className = 'week-canvas';
      canvas.setAttribute('aria-label', 'Week image preview');
      body.appendChild(h('p', { class: 'sheet-text' }, 'This picture is made on your phone. Share it or save it. Full Score does not send it to us.'));
      body.appendChild(canvas);
      body.appendChild(h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: function () { shareWeekImage(canvas); } }, icon('share', 22), 'Share or save'),
        h('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { downloadWeekImage(canvas); } }, icon('download', 22), 'Download PNG')));
    }
  });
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
