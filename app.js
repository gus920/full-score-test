'use strict';
/* App shell: name, tabs, router, welcome, service worker. Loaded last. */

const TAB_IDS = ['today', 'week', 'study', 'detective', 'review'];
const SHEET_IDS = ['add', 'settings', 'scan', 'sport'];

const TABS = [
  { id: 'today', label: 'Today', title: 'Today', icon: 'today' },
  { id: 'week', label: 'Calendar', title: 'Your week', icon: 'week' },
  { id: 'study', label: 'Study', title: 'Study', icon: 'book' },
  { id: 'add', label: 'Add', title: '', icon: 'plus' },
  { id: 'detective', label: 'Detective', title: 'Time Detective', icon: 'detective' },
  { id: 'review', label: 'Review', title: 'Weekly review', icon: 'review' }
];

const App = {
  tab: 'today',
  installPrompt: null,

  go(tab) {
    if (tab === 'add') { openAddSheet(); return; }
    App.tab = tab;
    const view = document.getElementById('view');
    view.scrollTop = 0;
    App.refresh(true);
  },

  startCase(taskId) {
    const t = Store.task(taskId);
    if (!t) return;
    if (Store.data.activeCase) {
      toast('You already have a case running. Finish it first.');
      App.go('detective');
      return;
    }
    UI.det = { mode: 'guess', taskId: t.id, title: t.title, subject: t.subject, minutes: t.est || 0, custom: '' };
    App.go('detective');
  },

  refresh(resetScroll) {
    stopTimer();
    const view = document.getElementById('view');
    const hadFocus = view.contains(document.activeElement);
    const keep = resetScroll === true ? 0 : view.scrollTop;
    clear(view);
    const app = document.getElementById('app');
    const welcoming = !Store.data.profile.welcomed;
    app.classList.toggle('welcoming', welcoming);

    if (welcoming) {
      renderWelcome(view);
      document.getElementById('title').textContent = APP_SHORT_NAME;
    } else {
      const tab = TABS.filter(function (t) { return t.id === App.tab; })[0];
      document.getElementById('title').textContent = tab.title;
      if (App.tab === 'today') renderToday(view);
      else if (App.tab === 'week') renderWeek(view);
      else if (App.tab === 'study') renderStudy(view);
      else if (App.tab === 'detective') renderDetective(view);
      else renderReview(view);
    }
    document.querySelectorAll('.tab[data-tab]').forEach(function (b) {
      const on = b.getAttribute('data-tab') === App.tab;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    view.scrollTop = keep;
    document.title = (welcoming || !tabTitle(App.tab) ? '' : tabTitle(App.tab) + ' | ') + APP_NAME;
    if (hadFocus && !document.querySelector('.backdrop')) view.focus({ preventScroll: true });
  }
};

function tabTitle(id) {
  const tab = TABS.filter(function (t) { return t.id === id; })[0];
  return tab ? tab.title : '';
}

function renderWelcome(root) {
  let name = '';
  let sports = '';
  root.appendChild(h('section', { class: 'welcome' },
    h('img', { class: 'welcome-mascot', src: './assets/mascot-512.png', alt: 'The GUS Experience mascot' }),
    h('h2', null, 'Welcome to ' + APP_SHORT_NAME + '.'),
    h('p', { class: 'tagline' }, APP_TAGLINE),
    h('p', { class: 'credit-line' }, APP_CREDIT),
    h('ul', { class: 'welcome-list' },
      h('li', null, 'Put homework, practices, games and rehearsals in one place.'),
      h('li', null, 'Guess how long things take, then clock it with Time Detective.'),
      h('li', null, 'Look back each week. Keep one thing. Change one thing.')),
    h('p', { class: 'privacy-line' }, 'Everything stays on this phone.'),
    h('p', { class: 'test-note' }, 'This is a test build. It is not the official site. Tell Coach Gus what you think.'),
    h('p', { class: 'scam-line' }, antiScamLine()),
    field('What should I call you? (optional)',
      h('input', { class: 'input', type: 'text', maxlength: Store.LIMITS.name, autocomplete: 'off', oninput: function (e) { name = e.target.value; } }),
      'Stays on this phone. You can leave it blank or use a nickname.'),
    field('Your sport or sports (optional)',
      h('input', { class: 'input', type: 'text', maxlength: Store.LIMITS.short, autocomplete: 'off', oninput: function (e) { sports = e.target.value; } })),
    h('p', { class: 'small-note' }, 'If you are under 18, use this app with a parent or guardian\'s OK.'),
    h('button', {
      class: 'btn btn-primary', type: 'button',
      onclick: function () { Store.updateProfile(name, sports); App.refresh(true); }
    }, 'Let’s go'),
    h('button', { class: 'link-btn', type: 'button', onclick: openLegalMenu }, 'Privacy and Terms')));
}

function buildChrome() {
  const foot = document.querySelector('.app-footer');
  if (foot) foot.textContent = APP_CREDIT;
  const bar = document.getElementById('tabbar');
  TABS.forEach(function (t) {
    if (t.id === 'add') {
      bar.appendChild(h('button', { class: 'tab plus', type: 'button', 'aria-label': 'Add something to your plan', onclick: function () { App.go('add'); } }, icon('plus', 32)));
    } else {
      bar.appendChild(h('button', { class: 'tab', type: 'button', 'data-tab': t.id, onclick: function () { App.go(t.id); } }, icon(t.icon, 26), h('span', null, t.label)));
    }
  });
  document.getElementById('settings-btn').appendChild(icon('settings', 26));
  document.getElementById('settings-btn').addEventListener('click', openSettings);
}

function registerWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext || (location.protocol !== 'https:' && location.protocol !== 'http:')) return;
  navigator.serviceWorker.register('./sw.js', { scope: './' }).then(function () {
    return navigator.serviceWorker.ready;
  }).then(function () {
    if (!Store.data.flags.offlineToast) {
      Store.setFlag('offlineToast', true);
      toast('Ready to use offline');
    }
  }).catch(function () {
    /* The app still works online without a service worker. */
  });
}

function whitelisted(params, name, allowed) {
  const value = params.get(name);
  return allowed.indexOf(value) >= 0 ? value : '';
}

function start() {
  if (window.GUS_FRAMED) return;
  document.title = APP_NAME;
  Store.init(function (kind) {
    if (kind === 'recovered') toast('Your saved plans could not be read, so you are starting fresh. A copy is kept on this phone.');
    else toast('This browser is not letting the app save. Your plans work for now, but they will be gone when you close the app. Back up before you leave.');
  });
  if (typeof Share !== 'undefined') Share.applyLang();
  buildChrome();

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    App.installPrompt = e;
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && Store.data.profile.welcomed) App.refresh();
  });

  /* Only demo mode reads the address bar, and only for these fixed words. */
  const params = new URLSearchParams(location.search);
  const demoTab = Store.DEMO ? whitelisted(params, 'tab', TAB_IDS) : '';
  const demoSheet = Store.DEMO ? whitelisted(params, 'sheet', SHEET_IDS) : '';
  if (Store.data.activeCase) App.tab = 'detective';
  else if (demoTab) App.tab = demoTab;
  App.refresh(true);
  if (Store.data.profile.welcomed) {
    if (demoSheet === 'add') openAddSheet();
    else if (demoSheet === 'settings') openSettings();
    else if (demoSheet === 'scan') openScanSheet();
    else if (demoSheet === 'sport') openSportPrompt('');
  }
  registerWorker();
}

start();
