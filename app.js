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

  refresh(resetScroll, focusKey) {
    stopTimer();
    const view = document.getElementById('view');
    const hadFocus = view.contains(document.activeElement);
    const keep = resetScroll === true ? 0 : view.scrollTop;
    clear(view);
    const app = document.getElementById('app');
    const welcoming = !Store.data.profile.welcomed;
    app.classList.toggle('welcoming', welcoming);

    applyTheme();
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
    showStorageBanner();
    if (focusKey && /^[A-Za-z0-9-]+$/.test(focusKey)) {
      const el = view.querySelector('[data-k="' + focusKey + '"]');
      if (el) { el.focus({ preventScroll: true }); return; }
    }
    if (hadFocus && !document.querySelector('.backdrop')) view.focus({ preventScroll: true });
  }
};

function showStorageBanner() {
  const app = document.getElementById('app');
  if (!app || typeof Store === 'undefined' || !Store.memoryOnly) return;
  let el = document.getElementById('save-banner');
  if (!el) {
    el = h('p', { class: 'save-banner', id: 'save-banner', role: 'status', hidden: true });
    const view = document.getElementById('view');
    app.insertBefore(el, view);
  }
  clear(el);
  if (Store.memoryOnly()) {
    el.hidden = false;
    el.appendChild(document.createTextNode('This browser is not saving your plans. They will be gone when you close the app. '));
    el.appendChild(h('button', { class: 'save-banner-btn', type: 'button', onclick: openSettings }, 'Back up in Settings'));
    return;
  }
  if (Store.hasConflict()) {
    el.hidden = false;
    el.appendChild(document.createTextNode('Another tab saved your plan, so the latest change on this tab was not kept. '));
    el.appendChild(h('button', { class: 'save-banner-btn', type: 'button', onclick: keepThisTab }, 'Keep this tab'));
    el.appendChild(document.createTextNode(' or '));
    el.appendChild(h('button', { class: 'save-banner-btn', type: 'button', onclick: reloadFromOtherTab }, 'Reload'));
    return;
  }
  if (Store.isStale()) {
    el.hidden = false;
    el.appendChild(document.createTextNode('Your plan changed in another tab. '));
    el.appendChild(h('button', { class: 'save-banner-btn', type: 'button', onclick: reloadFromOtherTab }, 'Reload'));
    return;
  }
  el.hidden = true;
}

function reloadFromOtherTab() {
  closeAllSheets();
  const changed = applyRemotePlanUpdate();
  if (!changed && Store.hasConflict()) {
    showStorageBanner();
    toast('Could not load the other tab. Your latest change here is still on this screen.');
    return;
  }
  App.refresh(true);
  if (changed) toast('Loaded the plan from your other tab.');
}

function keepThisTab() {
  if (Store.keepMine()) {
    App.refresh();
    toast('Kept this tab. The other tab may be out of date.');
  } else showStorageBanner();
}

function typingNow() {
  const el = document.activeElement;
  return !!(el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

function tabTitle(id) {
  const tab = TABS.filter(function (t) { return t.id === id; })[0];
  return tab ? tab.title : '';
}

function isOfficialAppHost() {
  try {
    return location.hostname === 'app.gusexperience.org';
  } catch (err) {
    return false;
  }
}

function hideOfficialHostTestChrome() {
  if (!isOfficialAppHost()) return;
  const banner = document.getElementById('test-banner');
  if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
  const robots = document.querySelector('meta[name="robots"]');
  if (robots && robots.parentNode) robots.parentNode.removeChild(robots);
}

function applyTheme() {
  const theme = Store.themePref ? Store.themePref() : 'navy';
  document.documentElement.setAttribute('data-theme', theme);
  const colors = { navy: '#071D49', forest: '#0B3D2E', sunset: '#3B1F4A' };
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', colors[theme] || colors.navy);
}

function finishWelcome(name, sports, level, withSample) {
  Store.setLevel(level);
  Store.updateProfile(name, sports);
  if (withSample) Store.loadSample(Plan.sampleWeek(level));
  App.refresh(true);
}

function renderWelcome(root) {
  let name = '';
  let sports = '';
  let level = Store.levelPref();
  const box = h('section', { class: 'welcome' });
  function draw() {
    clear(box);
    box.appendChild(h('img', { class: 'welcome-mascot', src: './assets/mascot-512.png', alt: 'The GUS Experience mascot' }));
    box.appendChild(h('h2', null, 'Welcome to ' + APP_NAME_TM + '.'));
    box.appendChild(h('p', { class: 'tagline' }, APP_TAGLINE));
    box.appendChild(h('p', { class: 'trust-line' }, 'Free to use. No account. No ads. Photos stay on your phone.'));
    box.appendChild(h('p', { class: 'privacy-line' }, 'Plans stay on this phone unless you share, copy, back up, or open a calendar or website link.'));
    box.appendChild(h('p', { class: 'scam-line' }, antiScamLine()));
    box.appendChild(chipGroup('I am in', [
      chip('Middle School', level === 'middle', function () { level = 'middle'; draw(); }, 'lv-middle'),
      chip('High School', level === 'high', function () { level = 'high'; draw(); }, 'lv-high'),
      chip('College', level === 'college', function () { level = 'college'; draw(); }, 'lv-college')
    ]));
    box.appendChild(field('What should I call you? (optional)',
      h('input', { class: 'input', type: 'text', maxlength: Store.LIMITS.name, autocomplete: 'off', value: name, oninput: function (e) { name = e.target.value; } }),
      'Stays on this phone. You can leave it blank or use a nickname.'));
    box.appendChild(field(level === 'college' ? 'Team, club, or Work-Study / Job (optional)' : 'Sport or activity (optional)',
      h('input', { class: 'input', type: 'text', maxlength: Store.LIMITS.short, autocomplete: 'off', value: sports, oninput: function (e) { sports = e.target.value; } }),
      level === 'college' ? 'Team, club, or job name. You can leave it blank.' : 'Team sport, club, band, theater, or similar.'));
    box.appendChild(h('p', { class: 'small-note' }, Labels.t('underAge')));
    box.appendChild(h('button', {
      class: 'btn btn-primary', type: 'button', 'data-k': 'try-sample',
      onclick: function () { finishWelcome(name, sports, level, true); }
    }, 'Try a sample week'));
    box.appendChild(h('button', {
      class: 'btn btn-secondary', type: 'button',
      onclick: function () { finishWelcome(name, sports, level, false); }
    }, 'Start my own week'));
    box.appendChild(h('p', { class: 'small-note' }, level === 'college'
      ? 'A sample week shows classes, tutoring, practice, a club, Work-Study / Job, an exam with a study plan, and a game. You can clear it in one tap.'
      : 'A sample week shows classes, homework, a test with a study plan, and practice. You can clear it in one tap.'));
    if (!isOfficialAppHost()) {
      box.appendChild(h('p', { class: 'test-note' }, 'This is a test build. It is not the official site. Tell Coach Gus what you think.'));
    }
    box.appendChild(h('button', { class: 'link-btn', type: 'button', onclick: openLegalMenu }, 'Privacy and Terms'));
  }
  draw();
  root.appendChild(box);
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
  const shareBtn = document.getElementById('share-app-btn');
  if (shareBtn) {
    shareBtn.appendChild(icon('share', 26));
    shareBtn.addEventListener('click', function () { Share.shareApp(); });
  }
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
  hideOfficialHostTestChrome();
  document.title = APP_NAME;
  Store.init(function (kind) {
    if (kind === 'recovered') toast('Your saved plans could not be read, so you are starting fresh. A copy is kept on this phone.');
    else if (kind === 'blocked') toast('This browser is not letting the app save. Your plans work for now, but they will be gone when you close the app. Back up before you leave.');
    else if (kind === 'conflict') showStorageBanner();
  });
  if (typeof Share !== 'undefined') Share.applyLang();
  applyTheme();
  buildChrome();

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    App.installPrompt = e;
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    if (!Store.memoryOnly() && !Store.hasConflict()) {
      if (!typingNow() && !document.querySelector('.backdrop')) {
        if (applyRemotePlanUpdate()) App.refresh(true);
      } else if (Store.remoteNewer()) Store.markStale();
    }
    if (Store.data.profile.welcomed) App.refresh();
    else App.refresh(true);
  });
  window.addEventListener('storage', function (e) {
    const keys = Store.storageKeys ? Store.storageKeys() : [Store.storageKey()];
    if (!e || keys.indexOf(e.key) < 0) return;
    if (Store.memoryOnly() || Store.hasConflict()) {
      showStorageBanner();
      return;
    }
    if (!typingNow() && !document.querySelector('.backdrop') && applyRemotePlanUpdate()) {
      closeAllSheets();
      App.refresh(true);
      toast(Store.data.profile.welcomed ? 'Updated from your other tab.' : 'This plan was erased in another tab.');
      return;
    }
    Store.markStale();
    showStorageBanner();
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
