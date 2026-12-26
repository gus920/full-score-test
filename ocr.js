'use strict';
/* Photo to schedule. The photo is read on this phone with Tesseract.js (self hosted in ./vendor/ocr).
   Nothing is uploaded. The reader files load only when a kid taps "Snap a schedule". */

const OCR = (function () {
  const BASE = './vendor/ocr/';
  const MAX_TEXT = 5000;
  const MAX_SUGGESTIONS = 20;
  const MAX_SIDE = 2000;
  const MAX_DECODE_SIDE = 8192;
  const MAX_PIXELS = 4096 * 4096;
  const MAX_FILE_BYTES = 20 * 1048576;
  const BAD = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200E\u200F\u2028-\u202E\u2066-\u2069]/g;
  let loading = null;

  function abs(path) { return new URL(path, location.href).href; }

  /* Adds the one library script, once. The address is fixed in code. */
  function loadLibrary() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = BASE + 'tesseract.min.js';
      s.async = true;
      s.onload = function () { window.Tesseract ? resolve(window.Tesseract) : reject(new Error('load')); };
      s.onerror = function () { loading = null; reject(new Error('load')); };
      document.head.appendChild(s);
    });
    return loading;
  }

  function photoTooBig() {
    const err = new Error('photo-too-big');
    err.code = 'photo-too-big';
    return err;
  }

  /* Big phone photos are shrunk first. It is faster, and it turns iPhone photos into a plain picture.
     Oversized decoded bitmaps are refused or downscaled before OCR so a huge image cannot freeze the phone. */
  function prepare(file) {
    if (file && typeof file.size === 'number' && file.size > MAX_FILE_BYTES) return Promise.reject(photoTooBig());
    if (!window.createImageBitmap || !window.HTMLCanvasElement) return Promise.resolve(file);
    return createImageBitmap(file).then(function (bmp) {
      const side = Math.max(bmp.width || 0, bmp.height || 0);
      const pixels = (bmp.width || 0) * (bmp.height || 0);
      if (!side || side > MAX_DECODE_SIDE || pixels > MAX_PIXELS) {
        if (bmp.close) bmp.close();
        throw photoTooBig();
      }
      const scale = Math.min(1, MAX_SIDE / side);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bmp.width * scale));
      canvas.height = Math.max(1, Math.round(bmp.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      if (bmp.close) bmp.close();
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(photoTooBig());
        }, 'image/png');
      });
    }).catch(function (err) {
      if (err && err.code === 'photo-too-big') throw err;
      throw photoTooBig();
    });
  }

  /* If the sheet closed before the worker existed, stop it as soon as it arrives. */
  function guardWorker(job, worker) {
    job.worker = worker;
    if (job.stopped) {
      try { if (worker && worker.terminate) worker.terminate(); } catch (e) { /* already gone */ }
      job.worker = null;
      throw new Error('cancelled');
    }
    return worker;
  }

  /* lang: 'eng', 'spa' or 'eng+spa'. onProgress(0 to 1, words). Resolves the text, cleaned.
     Call promise.cancel() when the sheet closes. */
  const STALL_MS = 45000;
  function read(file, lang, onProgress) {
    const langs = lang === 'spa' ? 'spa' : lang === 'eng+spa' ? 'eng+spa' : 'eng';
    const job = { stopped: false, worker: null };
    let timer = null;
    let failStall = null;
    /* If the reader stops moving (blocked download, phone out of memory), give up cleanly instead of spinning. */
    const stall = new Promise(function (resolve, reject) { failStall = reject; });
    stall.catch(function () { /* handled by the race below */ });
    const poke = function () {
      clearTimeout(timer);
      timer = setTimeout(function () { failStall(new Error('stalled')); }, STALL_MS);
    };
    poke();
    const progress = function (p, words) {
      if (job.stopped) return;
      poke();
      if (onProgress) onProgress(p, words);
    };
    const stop = function () {
      job.stopped = true;
      clearTimeout(timer);
      if (job.worker) {
        try { job.worker.terminate(); } catch (e) { /* already gone */ }
        job.worker = null;
      }
    };
    const work = loadLibrary().then(function (T) {
      if (job.stopped) throw new Error('cancelled');
      progress(0.05, 'Getting the photo reader ready');
      return T.createWorker(langs, 1, {
        workerPath: abs(BASE + 'worker.min.js'),
        corePath: abs(BASE + 'core/'),
        langPath: abs(BASE + 'lang'),
        workerBlobURL: false,
        cacheMethod: 'none',
        gzip: true,
        errorHandler: function (e) { if (!job.stopped) failStall(e instanceof Error ? e : new Error('reader')); },
        logger: function (m) {
          if (job.stopped || !m || typeof m.progress !== 'number') return;
          if (m.status === 'recognizing text') progress(0.4 + m.progress * 0.6, 'Reading your photo');
          else progress(0.05 + m.progress * 0.3, 'Getting the photo reader ready');
        }
      });
    }).then(function (w) {
      guardWorker(job, w);
      return prepare(file);
    }).then(function (img) {
      if (job.stopped || !job.worker) throw new Error('cancelled');
      poke();
      return job.worker.recognize(img);
    }).then(function (result) {
      if (job.stopped) throw new Error('cancelled');
      return cleanText(result && result.data ? result.data.text : '');
    });
    work.catch(function () { /* The race below owns the result. A late rejection must not surface as an uncaught error. */ });
    const promise = Promise.race([work, stall]).then(function (text) { stop(); return text; }, function (err) { stop(); throw err; });
    promise.cancel = function () {
      if (job.stopped) return;
      stop();
      failStall(new Error('cancelled'));
    };
    return promise;
  }

  function cleanText(t) {
    let s = typeof t === 'string' ? t : '';
    s = s.replace(BAD, '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ');
    s = s.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).join('\n');
    return s.slice(0, MAX_TEXT);
  }

  /* ---------- Turning read text into suggested items. Pure functions, easy to test. ---------- */

  const MONTHS = {
    jan: 1, january: 1, enero: 1, ene: 1, feb: 2, february: 2, febrero: 2, mar: 3, march: 3, marzo: 3,
    apr: 4, april: 4, abril: 4, abr: 4, may: 5, mayo: 5, jun: 6, june: 6, junio: 6, jul: 7, july: 7, julio: 7,
    aug: 8, august: 8, agosto: 8, ago: 8, sep: 9, sept: 9, september: 9, septiembre: 9, setiembre: 9,
    oct: 10, october: 10, octubre: 10, nov: 11, november: 11, noviembre: 11, dec: 12, december: 12, diciembre: 12, dic: 12
  };
  const WEEKDAYS = {
    mon: 0, monday: 0, lunes: 0, tue: 1, tues: 1, tuesday: 1, martes: 1, wed: 2, wednesday: 2, miercoles: 2,
    thu: 3, thur: 3, thurs: 3, thursday: 3, jueves: 3, fri: 4, friday: 4, viernes: 4,
    sat: 5, saturday: 5, sabado: 5, sun: 6, sunday: 6, domingo: 6
  };
  const KINDS = [
    { kind: 'test', words: ['test', 'quiz', 'exam', 'midterm', 'final', 'examen', 'prueba'] },
    { kind: 'work', words: ['work-study', 'work study', 'workstudy', 'shift', 'job'] },
    { kind: 'homework', words: ['due', 'homework', 'hw', 'project', 'essay', 'worksheet', 'lab', 'report', 'assignment', 'reading', 'study', 'tarea', 'proyecto', 'ensayo escrito'] },
    { kind: 'game', words: ['game', 'vs', 'match', 'meet', 'tournament', 'scrimmage', 'invitational', 'partido', 'juego', 'torneo'] },
    { kind: 'practice', words: ['practice', 'rehearsal', 'lesson', 'training', 'workout', 'sectional', 'sectionals', 'practica', 'entrenamiento', 'ensayo'] },
    { kind: 'other', words: ['concert', 'recital', 'performance', 'show', 'meeting', 'trip', 'concierto', 'reunion'] }
  ];

  function plain(s) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  function kindOf(line) {
    const words = plain(line).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/);
    for (let i = 0; i < KINDS.length; i++) {
      for (let j = 0; j < KINDS[i].words.length; j++) {
        const w = KINDS[i].words[j];
        if (w.indexOf(' ') >= 0 ? plain(line).indexOf(w) >= 0 : words.indexOf(w) >= 0) return KINDS[i].kind;
      }
    }
    return '';
  }

  /* Picks the year that puts the date closest to today, so December lists that run into January work. */
  function withYear(month, day, today, year) {
    if (month < 1 || month > 12 || day < 1 || day > 31) return '';
    if (year) {
      const y = year < 100 ? 2000 + year : year;
      const s = y + '-' + Dates.pad(month) + '-' + Dates.pad(day);
      return Dates.valid(s) ? s : '';
    }
    const ty = Number(today.slice(0, 4));
    let best = '';
    [ty - 1, ty, ty + 1].forEach(function (y) {
      const s = y + '-' + Dates.pad(month) + '-' + Dates.pad(day);
      if (!Dates.valid(s)) return;
      const n = Dates.diff(today, s);
      if (n < -60 || n > 300) return;
      if (!best || Math.abs(n) < Math.abs(Dates.diff(today, best))) best = s;
    });
    return best;
  }

  /* English photos are month/day. Spanish photos are day/month. Ambiguous numbers are flagged either way. */
  function dateOrder(line, lang) {
    if (lang === 'spa') return 'dmy';
    if (lang === 'eng') return 'mdy';
    const p = plain(line);
    if (/\b(de|practica|tarea|examen|prueba|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|lunes|martes|miercoles|jueves|viernes|sabado|domingo|hoy|manana)\b/.test(p)) return 'dmy';
    return 'mdy';
  }

  function numericChoice(a, b, year, today, order) {
    const asMdy = withYear(a, b, today, year);
    const asDmy = withYear(b, a, today, year);
    const mdyOk = a >= 1 && a <= 12 && b >= 1 && b <= 31 && !!asMdy;
    const dmyOk = b >= 1 && b <= 12 && a >= 1 && a <= 31 && !!asDmy;
    if (mdyOk && !dmyOk) return { date: asMdy, note: '' };
    if (dmyOk && !mdyOk) return { date: asDmy, note: '' };
    if (!mdyOk && !dmyOk) return { date: '', note: '' };
    const chosen = order === 'dmy' ? asDmy : asMdy;
    const other = order === 'dmy' ? asMdy : asDmy;
    if (!other || chosen === other) return { date: chosen, note: '' };
    return {
      date: chosen,
      note: 'This date is unclear. I used ' + Dates.long(chosen) + '. It could also be ' + Dates.long(other) + '. Please check it.'
    };
  }

  /* Returns {date, rest, note} where rest is the line with the date words taken out. */
  function findDate(line, today, lang) {
    const order = dateOrder(line, lang);
    /* 12/8, 12/8/26, or 12.8.2026. A lone "4.2" is a worksheet number, not a date. */
    let m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(line) || /\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})\b/.exec(line);
    if (m) {
      const picked = numericChoice(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : 0, today, order);
      if (picked.date) return { date: picked.date, rest: line.replace(m[0], ' '), note: picked.note };
    }
    const p = plain(line);
    m = /\b([a-z]{3,10})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s*(\d{4}))?/.exec(p);
    if (m && MONTHS[m[1]]) {
      const d = withYear(MONTHS[m[1]], Number(m[2]), today, m[3] ? Number(m[3]) : 0);
      if (d) return { date: d, rest: cut(line, m.index, m[0].length), note: '' };
    }
    /* "8 de diciembre de 2027" keeps the written year. Do not fall back to a closer year. */
    m = /\b(\d{1,2})\s+de\s+([a-z]{3,10})(?:\s+de\s+(\d{2,4}))?\b/.exec(p);
    if (m && MONTHS[m[2]]) {
      const d = withYear(MONTHS[m[2]], Number(m[1]), today, m[3] ? Number(m[3]) : 0);
      if (d) return { date: d, rest: cut(line, m.index, m[0].length), note: '' };
      return { date: '', rest: line, note: '' };
    }
    m = /\b(\d{1,2})\s+([a-z]{3,10})(?:\s+(\d{4}))?\b/.exec(p);
    if (m && MONTHS[m[2]]) {
      const d = withYear(MONTHS[m[2]], Number(m[1]), today, m[3] ? Number(m[3]) : 0);
      if (d) return { date: d, rest: cut(line, m.index, m[0].length), note: '' };
    }
    m = /\b(today|tonight|hoy|tomorrow|manana)\b/.exec(p);
    if (m) return { date: m[1] === 'tomorrow' || m[1] === 'manana' ? Dates.add(today, 1) : today, rest: cut(line, m.index, m[0].length), note: '' };
    const words = p.split(/[^a-z]+/);
    for (let i = 0; i < words.length; i++) {
      if (Object.prototype.hasOwnProperty.call(WEEKDAYS, words[i])) {
        const want = WEEKDAYS[words[i]];
        const ahead = (want - Dates.weekday(today) + 7) % 7;
        const re = new RegExp('\\b' + words[i] + '\\b\\.?');
        const hit = re.exec(p);
        return { date: Dates.add(today, ahead), rest: hit ? cut(line, hit.index, hit[0].length) : line, note: '' };
      }
    }
    return { date: '', rest: line, note: '' };
  }

  /* Same length after accent folding is not guaranteed, so cut by matching the plain copy. */
  function cut(line, index, length) {
    if (plain(line).length === line.length) return line.slice(0, index) + ' ' + line.slice(index + length);
    return line;
  }

  /* A leading zero, like 06:30, stays in 24 hour time. A bare 1 to 6 is guessed as evening and flagged. */
  function to24(hour, min, suffix, rawHour) {
    let h = hour;
    let inferred = false;
    if (suffix) {
      const pm = suffix[0] === 'p';
      if (h === 12) h = pm ? 12 : 0;
      else if (pm && h < 12) h += 12;
    } else if (typeof rawHour === 'string' && rawHour.length >= 2 && rawHour.charAt(0) === '0') {
      inferred = false;
    } else if (h >= 1 && h <= 6) {
      h += 12;
      inferred = true;
    }
    if (h > 23 || min > 59 || h < 0) return { time: '', inferred: false };
    return { time: Dates.pad(h) + ':' + Dates.pad(min), inferred: inferred };
  }

  function timeNote(raw, start, end) {
    const shown = Dates.time(start) + (end ? ' to ' + Dates.time(end) : '');
    return 'I read ' + raw.trim() + ' as ' + shown + '. Change it if the morning or evening is wrong.';
  }

  function findTimes(line) {
    const p = line.toLowerCase();
    const re = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:-|to|a|until|\u2013|\u2014)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/;
    let m = re.exec(p);
    if (m && (m[2] || m[5] || m[3] || m[6])) {
      const suf2 = m[6] ? m[6].replace(/\./g, '') : '';
      const suf1 = m[3] ? m[3].replace(/\./g, '') : suf2;
      const start = to24(Number(m[1]), Number(m[2] || 0), suf1, m[1]);
      const end = to24(Number(m[4]), Number(m[5] || 0), suf2, m[4]);
      if (start.time) {
        return {
          start: start.time,
          end: end.time && end.time > start.time ? end.time : '',
          rest: line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length),
          note: (start.inferred || end.inferred) ? timeNote(m[0], start.time, end.time && end.time > start.time ? end.time : '') : ''
        };
      }
    }
    m = /\b(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?)?|\b(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)/.exec(p);
    if (m) {
      const start = m[1] ? to24(Number(m[1]), Number(m[2]), m[3] ? m[3].replace(/\./g, '') : '', m[1]) : to24(Number(m[4]), 0, m[5].replace(/\./g, ''), m[4]);
      if (start.time) {
        return {
          start: start.time,
          end: '',
          rest: line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length),
          note: start.inferred ? timeNote(m[0], start.time, '') : ''
        };
      }
    }
    return { start: '', end: '', rest: line, note: '' };
  }

  const WEEKDAY_WORD = /^\s*(?:mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday|sun|sunday|lunes|martes|mi[e\u00e9]rcoles|jueves|viernes|s[a\u00e1]bado|domingo)\b\.?,?/i;
  function tidyTitle(s) {
    return s
      .replace(WEEKDAY_WORD, ' ')
      .replace(/^\s*(?:de\s+)?/, '')
      .replace(/\b(due|on|at|from|el|a las)\s*$/i, '')
      .replace(/^[\s:,.\-|*\u2022]+|[\s:,.\-|*\u2022]+$/g, '')
      .replace(/\s+[\-|:\u2013\u2014]\s+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .slice(0, 120);
  }

  /* text: what the reader saw. today: "YYYY-MM-DD". opts.lang is eng, spa, or eng+spa. Nothing is saved. */
  function suggest(text, today, opts) {
    const lang = opts && (opts.lang === 'spa' || opts.lang === 'eng+spa') ? opts.lang : 'eng';
    const lines = cleanText(text).split('\n');
    const out = [];
    let carryDate = '';
    for (let i = 0; i < lines.length && out.length < MAX_SUGGESTIONS; i++) {
      const line = lines[i].slice(0, 200);
      if (!/[A-Za-z\u00C0-\u024F]{2}/.test(line)) {
        const only = findDate(line, today, lang);
        if (only.date) carryDate = only.date;
        continue;
      }
      const d = findDate(line, today, lang);
      const t = findTimes(d.rest);
      const kind = kindOf(line);
      const title = tidyTitle(t.rest);
      const hasLetters = /[A-Za-z\u00C0-\u024F]{3}/.test(title);
      if (d.date && !hasLetters) { carryDate = d.date; continue; }
      /* "Week of Dec 7" or "Semana del 7" is a heading, not an item. */
      if (/\b(week of|semana)\b/i.test(line)) { if (d.date) carryDate = d.date; continue; }
      if (!hasLetters) continue;
      if (!d.date && !t.start && !kind) continue;
      if (!d.date && !carryDate && !kind && !t.start) continue;
      const date = d.date || carryDate;
      if (d.date) carryDate = d.date;
      out.push({
        kind: kind || (t.start ? 'other' : 'homework'),
        title: title,
        date: date,
        start: t.start,
        end: t.end,
        dateNote: d.note || '',
        timeNote: t.note || '',
        include: !!date
      });
    }
    return out;
  }

  return { read: read, suggest: suggest, cleanText: cleanText, loadLibrary: loadLibrary, guardWorker: guardWorker, MAX_TEXT: MAX_TEXT };
})();

/* ---------- Screens: pick a photo, wait, confirm and edit, then save ---------- */

function ocrKindNames() {
  const list = [
    ['homework', Labels.t('homework')],
    ['test', Labels.t('test')],
    ['practice', Labels.t('practice')],
    ['game', Labels.t('game')],
    ['other', Labels.t('other')]
  ];
  if (Labels.college()) list.splice(3, 0, ['work', Labels.t('work')]);
  return list;
}

function openScanSheet() {
  const s = { lang: 'eng' };
  let job = null;
  let finished = false;
  openSheet({
    title: 'Snap a schedule',
    onClose: function () {
      if (!finished && job && job.cancel) job.cancel();
    },
    build: function (body, api) {
      const picker = h('input', { type: 'file', accept: 'image/*', class: 'hidden-input', tabindex: '-1', 'aria-hidden': 'true' });
      const camera = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden-input', tabindex: '-1', 'aria-hidden': 'true' });
      const status = h('p', { class: 'sheet-text', role: 'status', 'aria-live': 'polite' });
      const meter = h('div', { class: 'meter', hidden: true }, h('div', { class: 'meter-fill' }));
      const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
      let busy = false;

      function onFile(input) {
        const file = input.files && input.files[0];
        input.value = '';
        err.hidden = true;
        if (!file || busy) return;
        if (!/^image\//.test(file.type || 'image/')) { showError('That is not a photo. Pick a picture of your schedule.'); return; }
        if (file.size > 20 * 1024 * 1024) { showError('That photo is too big. Try a smaller one or a screenshot.'); return; }
        busy = true;
        meter.hidden = false;
        setProgress(0.02, 'Getting the photo reader ready');
        job = OCR.read(file, s.lang, setProgress);
        job.then(function (text) {
          finished = true;
          busy = false;
          if (api.closed) return;
          const lang = s.lang;
          api.close();
          openConfirmSheet(text, { lang: lang });
        }).catch(function (err) {
          finished = true;
          busy = false;
          if (api.closed || (err && err.message === 'cancelled')) return;
          meter.hidden = true;
          status.textContent = '';
          showError(err && err.code === 'photo-too-big'
            ? 'That photo is too large to read safely on this phone. Try a smaller picture or a screenshot.'
            : navigator.onLine === false
            ? 'The photo reader needs internet the first time so it can download. After that it works with no internet. Try again when you are online.'
            : 'I could not read that photo. Try again with more light, or type it in yourself.');
        });
      }
      function setProgress(p, words) {
        status.textContent = words + ' ' + Math.round(p * 100) + '%';
        meter.firstChild.className = 'meter-fill w' + Math.min(10, Math.round(p * 10));
      }
      function showError(text) { err.textContent = text; err.hidden = false; }
      picker.addEventListener('change', function () { onFile(picker); });
      camera.addEventListener('change', function () { onFile(camera); });

      body.appendChild(h('p', { class: 'sheet-text' }, 'Take a picture of a schedule, a syllabus, or the board. Full Score reads the words right here on your phone and suggests items. You check them before anything is saved.'));
      body.appendChild(h('p', { class: 'privacy-line' }, 'Your photo never leaves this phone.'));
      body.appendChild(chipGroup('Words in the photo', [['eng', 'English'], ['spa', 'Español'], ['eng+spa', 'Both']].map(function (l) {
        const b = chip(l[1], s.lang === l[0], function () {
          s.lang = l[0];
          body.querySelectorAll('[data-k^="lang-"]').forEach(function (x) {
            const on = x.getAttribute('data-k') === 'lang-' + s.lang;
            x.classList.toggle('on', on);
            x.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }, 'lang-' + l[0]);
        if (l[0] === 'spa') b.setAttribute('lang', 'es');
        return b;
      })));
      body.appendChild(h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', type: 'button', onclick: function () { if (!busy) camera.click(); } }, icon('camera', 22), 'Take a photo'),
        h('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { if (!busy) picker.click(); } }, 'Pick a photo'),
        picker, camera));
      body.appendChild(meter);
      body.appendChild(status);
      body.appendChild(err);
      body.appendChild(h('p', { class: 'small-note' }, 'The first time, your phone downloads the photo reader (about 7 MB for English, or about 9 MB if the photo uses Spanish too). After that it works with no internet.'));
    }
  });
}

function scanItemError(it, index) {
  const n = index + 1;
  if (!it.title || !String(it.title).trim()) return 'Item ' + n + ' needs a name.';
  if (!Dates.valid(it.date)) return 'Item ' + n + ' needs a day.';
  if (it.kind !== 'homework' && it.kind !== 'test' && it.end && !it.start) return 'Item ' + n + ' needs a start time, or clear the end time.';
  if (it.kind !== 'homework' && it.kind !== 'test' && it.start && it.end && it.end <= it.start) return 'Item ' + n + ' end time needs to come after the start time.';
  return '';
}

/* Saves the checked items. Ones that do not fit stay unmarked so the screen can keep them. */
function saveScanItems(items) {
  let saved = 0;
  const failed = [];
  items.forEach(function (it) {
    if (!it.include || it.saved) return;
    const ok = it.kind === 'homework'
      ? Store.saveTask({ id: Store.uid(), title: it.title, subject: '', due: it.date, est: 0, notes: '', done: false, doneOn: '' })
      : it.kind === 'test'
        ? Store.saveTest({ id: Store.uid(), title: it.title, subject: '', date: it.date, start: it.start || '', notes: '', done: false, doneOn: '' })
        : (function () {
        const ev = {
          id: Store.uid(), type: it.kind, title: it.title, sport: '', date: it.date,
          start: it.start, end: it.start ? it.end : '', repeat: false, days: [], skips: [], home: 'home', location: ''
        };
        if (Store.eventConflict(ev)) return null;
        return Store.saveEvent(ev);
      })();
    if (ok) { it.saved = true; it.include = false; saved += 1; }
    else failed.push(it);
  });
  return { saved: saved, failed: failed };
}

/* Nothing is saved until the kid taps Save. Every field can be changed or turned off.
   opts may be a date string, or {today, lang}. */
function openConfirmSheet(text, opts) {
  const day = (opts && opts.today) || (typeof opts === 'string' ? opts : '') || Dates.today();
  const lang = opts && opts.lang ? opts.lang : 'eng';
  const items = OCR.suggest(text, day, { lang: lang });
  openSheet({
    title: 'Check what I found',
    page: true,
    docTitle: 'Check what I found | ' + APP_NAME,
    build: function (body, api) {
      const err = h('p', { class: 'form-error', role: 'alert', hidden: true });

      if (!text || text.length < 6) {
        body.appendChild(h('p', { class: 'sheet-text' }, 'I could not read much from that photo. Try again with more light. Hold the phone flat and fill the screen with the words.'));
      } else if (!items.length) {
        body.appendChild(h('p', { class: 'sheet-text' }, 'I read the photo, but I did not find any dates or times. You can add things yourself, or try another photo.'));
      } else {
        body.appendChild(h('p', { class: 'sheet-text' }, 'Here is what I think I saw. Fix anything that is wrong. Turn off anything you do not want. Nothing is saved until you tap Save.'));
      }

      const list = h('div', { class: 'ocr-list' });
      body.appendChild(list);

      if (text) {
        body.appendChild(h('details', { class: 'ocr-raw' },
          h('summary', null, 'Show the words I read'),
          h('p', { class: 'sheet-text notes' }, text)));
      }
      body.appendChild(err);

      function drawList() {
        clear(list);
        items.forEach(function (it, i) {
          if (it.saved) return;
          const card = h('section', { class: 'card ocr-item', 'aria-label': 'Item ' + (i + 1) });
          drawCard(card, it, i);
          list.appendChild(card);
        });
      }
      function drawCard(card, it, i) {
        clear(card);
        const kindSel = h('select', { class: 'input', onchange: function (e) { it.kind = e.target.value; drawCard(card, it, i); const sel = card.querySelector('select'); if (sel) sel.focus(); } },
          ocrKindNames().map(function (k) { return h('option', { value: k[0], selected: it.kind === k[0] }, k[1]); }));
        card.appendChild(h('label', { class: 'switch-line' },
          h('input', { type: 'checkbox', class: 'box', checked: it.include, onchange: function (e) { it.include = e.target.checked; card.classList.toggle('off', !it.include); } }),
          h('span', null, 'Add item ' + (i + 1))));
        card.appendChild(field('What is it?', h('input', { class: 'input', type: 'text', maxlength: Store.LIMITS.title, value: it.title, autocomplete: 'off', oninput: function (e) { it.title = e.target.value; } })));
        card.appendChild(field('Type', kindSel));
        card.appendChild(h('div', { class: 'two-col' },
          field(it.kind === 'homework' ? 'Due' : 'Day', h('input', { class: 'input', type: 'date', min: '2000-01-01', max: '2100-12-31', value: it.date, onchange: function (e) { it.date = e.target.value; } })),
          it.kind === 'homework' ? null : field('Starts', h('input', { class: 'input', type: 'time', value: it.start, onchange: function (e) { it.start = e.target.value; } }))));
        if (it.kind !== 'homework' && it.kind !== 'test') {
          card.appendChild(field('Ends', h('input', { class: 'input', type: 'time', value: it.end, onchange: function (e) { it.end = e.target.value; } })));
        }
        if (it.dateNote) card.appendChild(h('p', { class: 'small-note' }, it.dateNote));
        if (it.timeNote) card.appendChild(h('p', { class: 'small-note' }, it.timeNote));
        card.classList.toggle('off', !it.include);
      }
      drawList();

      const saveIt = function () {
        const chosen = items.filter(function (it) { return it.include && !it.saved; });
        for (let i = 0; i < chosen.length; i++) {
          const it = chosen[i];
          const problem = scanItemError(it, items.indexOf(it));
          if (problem) { err.textContent = problem; err.hidden = false; return; }
        }
        const result = saveScanItems(items);
        if (result.failed.length) {
          drawList();
          err.textContent = result.saved
            ? 'Saved ' + plural(result.saved, 'item') + '. ' + plural(result.failed.length, 'item') + ' did not fit, so they are still here. Delete some old items and try again.'
            : 'Nothing was saved. Your list may be full. Delete some old items and try again.';
          err.hidden = false;
          App.refresh();
          return;
        }
        api.close();
        App.refresh();
        if (result.saved) toastIfSaved('Added ' + plural(result.saved, 'item') + ' to Full Score.');
        else toast('Nothing was added.');
      };

      body.appendChild(h('div', { class: 'btn-row' },
        items.length ? h('button', { class: 'btn btn-primary', type: 'button', onclick: saveIt }, 'Save the ones I picked') : null,
        h('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { api.close(); openScanSheet(); } }, icon('camera', 22), 'Try another photo'),
        h('button', { class: 'btn btn-quiet', type: 'button', onclick: function () { api.close(); openAddSheet(); } }, 'Type it in instead'),
        text && SportPrompt.allowed() ? h('button', {
          class: 'btn btn-secondary', type: 'button',
          onclick: function () { api.close(); openSportPrompt(text); }
        }, icon('spark', 22), 'Make it my sport') : null));
    }
  });
}
