'use strict';
/* Small DOM helpers: element builder, inline SVG icons, form fields, sheets, pages, confirm, toast.
   Nothing here builds HTML from strings. Text always goes in as text nodes or plain attribute values. */

const SVGNS = 'http://www.w3.org/2000/svg';
const OFFICIAL_URL = 'https://gusexperience.org';
const HUDDLE_URL = 'https://thegusexperience.substack.com';

const ICONS = {
  today: [['rect', { x: 3, y: 4, width: 18, height: 17, rx: 3 }], ['path', { d: 'M8 2v4M16 2v4M3 10h18M9 16l2 2 4-4' }]],
  week: [['rect', { x: 3, y: 4, width: 18, height: 17, rx: 3 }], ['path', { d: 'M8 2v4M16 2v4M3 10h18M8 14h2M14 14h2M8 18h2M14 18h2' }]],
  plus: [['path', { d: 'M12 5v14M5 12h14' }]],
  detective: [['circle', { cx: 10.5, cy: 10.5, r: 6.5 }], ['path', { d: 'M15.5 15.5L21 21' }]],
  review: [['rect', { x: 5, y: 3, width: 14, height: 18, rx: 3 }], ['path', { d: 'M9 8h6M9 12h6M9 16h3' }]],
  settings: [['circle', { cx: 12, cy: 12, r: 3 }], ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }]],
  ball: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M3 12h18M12 3v18M5.6 5.6c3.5 3.5 3.5 9.3 0 12.8M18.4 5.6c-3.5 3.5-3.5 9.3 0 12.8' }]],
  trophy: [['path', { d: 'M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M10 17h4' }]],
  flag: [['path', { d: 'M6 21V4M6 5h11l-2 4 2 4H6' }]],
  check: [['path', { d: 'M5 12.5l4.5 4.5L19 7' }]],
  left: [['path', { d: 'M15 5l-7 7 7 7' }]],
  right: [['path', { d: 'M9 5l7 7-7 7' }]],
  close: [['path', { d: 'M6 6l12 12M18 6L6 18' }]],
  trash: [['path', { d: 'M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v5M14 11v5' }]],
  edit: [['path', { d: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3' }]],
  clock: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M12 7v5l3 2' }]],
  play: [['path', { d: 'M7 5l12 7-12 7z', fill: 'currentColor' }]],
  pause: [['path', { d: 'M8 5v14M16 5v14', 'stroke-width': 4 }]],
  download: [['path', { d: 'M12 4v11M7 11l5 5 5-5M5 20h14' }]],
  calendar: [['rect', { x: 3, y: 4, width: 18, height: 17, rx: 3 }], ['path', { d: 'M8 2v4M16 2v4M3 10h18M12 13v5M9.5 15.5h5' }]],
  camera: [['path', { d: 'M4 8h3l2-3h6l2 3h3v11H4z' }], ['circle', { cx: 12, cy: 13, r: 3.5 }]],
  book: [['path', { d: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7' }]],
  spark: [['path', { d: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z' }]],
  copy: [['rect', { x: 8, y: 8, width: 12, height: 12, rx: 2 }], ['path', { d: 'M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3' }]],
  share: [['path', { d: 'M4 12v8h16v-8' }], ['path', { d: 'M12 16V4M7 9l5-5 5 5' }]]
};

function icon(name, size) {
  const s = size || 24;
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', s);
  svg.setAttribute('height', s);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  (ICONS[name] || []).forEach(function (part) {
    const el = document.createElementNS(SVGNS, part[0]);
    Object.keys(part[1]).forEach(function (k) { el.setAttribute(k, part[1][k]); });
    svg.appendChild(el);
  });
  return svg;
}

/* Attributes that can run code or load things are never set from here. */
function safeAttr(name, value) {
  if (name === 'style' || name === 'srcdoc' || name === 'innerHTML' || name === 'outerHTML') return false;
  if (name.slice(0, 2) === 'on') return false;
  if (name === 'href') {
    const v = String(value);
    if (v === OFFICIAL_URL || v === HUDDLE_URL || v.slice(0, 5) === 'blob:') return true;
    /* Messages fallback, built only by Share.smsHref. Apostrophes are encoded there. */
    if (v.indexOf('sms:?&body=') === 0 && !/[\s"'<>]/.test(v)) return true;
    /* Google Calendar: the host and path must match. Query text may contain names. */
    if (isGoogleCalendarHref(v) || isGoogleCalendarImportHref(v)) return true;
    /* Saved team or athletics schedule links. http or https only. */
    return isScheduleHref(v);
  }
  if (name === 'src') return String(value).slice(0, 9) === './assets/';
  return true;
}

/* h('div', {class: 'x', onclick: fn}, 'text', childNode, [more]). Strings become text nodes. */
function h(tag, attrs) {
  const el = document.createElement(tag);
  if (attrs) {
    Object.keys(attrs).forEach(function (k) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (!safeAttr(k, v)) return;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    });
  }
  for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
  return el;
}

function append(el, kid) {
  if (kid === null || kid === undefined || kid === false) return;
  if (Array.isArray(kid)) kid.forEach(function (k) { append(el, k); });
  else if (kid instanceof Node) el.appendChild(kid);
  else el.appendChild(document.createTextNode(String(kid)));
}

function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function plural(n, one, many) {
  return n + ' ' + (n === 1 ? one : (many || one + 's'));
}

let idCounter = 0;
function nextId(prefix) {
  idCounter += 1;
  return prefix + '-' + idCounter;
}

/* A visible label tied to its input with for and id. */
function field(label, input, hint) {
  const id = nextId('f');
  input.setAttribute('id', id);
  const kids = [h('label', { class: 'field-label', for: id }, label)];
  if (hint) {
    const hintId = id + '-hint';
    input.setAttribute('aria-describedby', hintId);
    kids.push(h('span', { class: 'field-hint', id: hintId }, hint));
  }
  kids.push(input);
  return h('div', { class: 'field' }, kids);
}

/* True only for a Google Calendar template link. Checked by origin and path, not by punctuation. */
function isScheduleHref(v) {
  try {
    const u = new URL(String(v));
    return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password;
  } catch (err) {
    return false;
  }
}

function isGoogleCalendarHref(v) {
  try {
    const u = new URL(String(v));
    return u.protocol === 'https:' && u.hostname === 'calendar.google.com' && u.pathname === '/calendar/render' && u.searchParams.get('action') === 'TEMPLATE' && !u.username && !u.password;
  } catch (err) {
    return false;
  }
}

/* Whole week import page. Fixed host and path. No query string. */
function isGoogleCalendarImportHref(v) {
  try {
    const u = new URL(String(v));
    return u.protocol === 'https:' && u.hostname === 'calendar.google.com' && u.pathname === '/calendar/u/0/r/settings/export' && !u.search && !u.hash && !u.username && !u.password;
  } catch (err) {
    return false;
  }
}

/* The one external link in the app. The address is fixed in code, never built from user data. */
function officialLink(text) {
  return h('a', { class: 'link', href: OFFICIAL_URL, target: '_blank', rel: 'noopener noreferrer' }, text);
}

/* Fixed GUS Sunday Huddle link. The address is never built from user data. */
function huddleLink(text) {
  return h('a', { class: 'link huddle-link', href: HUDDLE_URL, target: '_blank', rel: 'noopener noreferrer' }, text);
}

/* ---------- Sheets and pages ---------- */

const sheetStack = [];
const FOCUSABLE = 'a[href], button, input, textarea, select, summary, [tabindex]';

function setInert(el, on) {
  if (!el) return;
  if (on) {
    el.setAttribute('inert', '');
    el.setAttribute('aria-hidden', 'true');
  } else {
    el.removeAttribute('inert');
    el.removeAttribute('aria-hidden');
  }
}

/* Everything behind the top sheet is inert, so Tab and screen readers stay inside it. */
function syncInert() {
  setInert(document.getElementById('app'), sheetStack.length > 0);
  sheetStack.forEach(function (s, i) { setInert(s.backdrop, i < sheetStack.length - 1); });
  document.body.classList.toggle('sheet-open', sheetStack.length > 0);
}

function focusables(panel) {
  return Array.prototype.filter.call(panel.querySelectorAll(FOCUSABLE), function (el) {
    return !el.disabled && el.getAttribute('tabindex') !== '-1' && !el.closest('[hidden]');
  });
}

document.addEventListener('keydown', function (e) {
  if (!sheetStack.length) return;
  const top = sheetStack[sheetStack.length - 1];
  if (e.key === 'Escape') {
    e.preventDefault();
    top.close();
    return;
  }
  if (e.key !== 'Tab') return;
  const list = focusables(top.panel);
  if (!list.length) { e.preventDefault(); top.panel.focus(); return; }
  const first = list[0];
  const last = list[list.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === top.panel || !top.panel.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !top.panel.contains(active))) {
    e.preventDefault();
    first.focus();
  }
});

document.addEventListener('focusin', function (e) {
  if (!sheetStack.length) return;
  const top = sheetStack[sheetStack.length - 1];
  if (!top.panel.contains(e.target)) top.panel.focus();
});

/* opts: {title, page, docTitle, lang, build(body, api), onClose()}. A page is a full screen sheet with a Back button. */
function openSheet(opts) {
  const previous = document.activeElement;
  const previousTitle = document.title;
  const titleId = nextId('sheet-title');
  const body = h('div', { class: 'sheet-body' });
  const closeBtn = opts.page
    ? h('button', { class: 'back', type: 'button' }, icon('left', 20), 'Back')
    : h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close' }, icon('close'));
  const heading = opts.page
    ? h('h1', { class: 'page-title', id: titleId }, opts.title)
    : h('h2', { id: titleId }, opts.title);
  const panel = h('div', { class: 'sheet' + (opts.page ? ' page' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1', lang: opts.lang || null });
  if (opts.page) {
    panel.appendChild(h('div', { class: 'sheet-head' }, closeBtn));
    body.appendChild(heading);
  } else {
    panel.appendChild(h('div', { class: 'sheet-head' }, heading, closeBtn));
  }
  panel.appendChild(body);
  const backdrop = h('div', { class: 'backdrop' + (opts.page ? ' page' : '') }, panel);
  const api = { panel: panel, backdrop: backdrop, closed: false };

  api.close = function () {
    if (api.closed) return;
    api.closed = true;
    const i = sheetStack.indexOf(api);
    if (i >= 0) sheetStack.splice(i, 1);
    backdrop.remove();
    syncInert();
    if (opts.docTitle) document.title = previousTitle;
    if (previous && previous.focus && document.contains(previous)) previous.focus();
    else if (!sheetStack.length) document.getElementById('view').focus();
    if (opts.onClose) opts.onClose();
  };

  closeBtn.addEventListener('click', api.close);
  backdrop.addEventListener('click', function (e) { if (e.target === backdrop) api.close(); });
  sheetStack.push(api);
  document.body.appendChild(backdrop);
  syncInert();
  if (opts.docTitle) document.title = opts.docTitle;
  opts.build(body, api);
  panel.focus();
  return api;
}

/* Resolves true or false. */
function confirmSheet(opts) {
  return new Promise(function (resolve) {
    let answered = false;
    const finish = function (v, api) {
      answered = true;
      api.close();
      resolve(v);
    };
    openSheet({
      title: opts.title,
      onClose: function () { if (!answered) resolve(false); },
      build: function (body, api) {
        const msgId = nextId('confirm-text');
        api.panel.setAttribute('aria-describedby', msgId);
        body.appendChild(h('p', { class: opts.danger ? 'warn-text' : 'sheet-text', id: msgId }, opts.message));
        body.appendChild(h('div', { class: 'btn-row' },
          h('button', { class: 'btn ' + (opts.danger ? 'btn-danger' : 'btn-primary'), type: 'button', onclick: function () { finish(true, api); } }, opts.confirmText || 'Yes'),
          h('button', { class: 'btn btn-quiet', type: 'button', onclick: function () { finish(false, api); } }, opts.cancelText || 'Cancel')));
      }
    });
  });
}

function closeAllSheets() {
  while (sheetStack.length) sheetStack[sheetStack.length - 1].close();
}

/* A save toast only when the browser actually stored the change. */
function toastIfSaved(message) {
  if (typeof Store !== 'undefined' && Store.lastWriteOk && !Store.lastWriteOk()) {
    if (typeof showStorageBanner === 'function') showStorageBanner();
    return;
  }
  toast(message);
}

/* Toast. The container has role="status", so screen readers read each new message once. */
let toastTimer = null;
function toast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  clear(el);
  el.appendChild(h('span', null, message));
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove('show'); }, 4500);
}

function reducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
