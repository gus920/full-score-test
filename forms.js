'use strict';
/* Sheets: Add or edit, task details, event details, settings. */

const SUBJECTS = ['Math', 'English', 'Science', 'History', 'Reading', 'Other'];
const EST_CHIPS = [10, 15, 20, 30, 45, 60];

function chip(text, selected, onclick, key) {
  return h('button', { class: 'chip' + (selected ? ' on' : ''), type: 'button', 'aria-pressed': selected ? 'true' : 'false', 'data-k': key || text, onclick: onclick }, text);
}

function chipGroup(label, chips) {
  const id = nextId('g');
  return h('div', { class: 'field' }, h('span', { class: 'field-label', id: id }, label), h('div', { class: 'chips', role: 'group', 'aria-labelledby': id }, chips));
}

/* ---------- Add and edit ---------- */

/* opts: {task, event, kind}. Editing an existing item locks the kind. */
function openAddSheet(opts) {
  opts = opts || {};
  const editTask = opts.task || null;
  const editEvent = opts.event || null;
  const editTest = opts.test || null;
  const editing = !!(editTask || editEvent || editTest);
  const today = Dates.today();
  const s = {
    kind: editTask ? 'homework' : editTest ? 'test' : editEvent ? editEvent.type : (opts.kind || 'homework'),
    titles: {
      homework: '', test: '', game: '',
      practice: Labels.college() ? 'Basketball practice' : 'Practice',
      other: Labels.college() ? 'Chemistry lecture' : '',
      tutor: 'Chemistry tutoring',
      club: 'Club meeting',
      job: 'Work-Study shift'
    },
    subject: '', customSubject: false, customSubjectText: '',
    dueMode: 'today', date: today,
    est: 0, customEst: '', notes: '',
    sport: (editEvent && editEvent.sport) ? editEvent.sport : ((opts.kind || 'homework') === 'practice' ? (Store.data.profile.sports || '') : ''),
    start: '', end: '', repeat: false, days: [],
    home: 'home', location: '', error: ''
  };

  if (editTask) {
    s.titles.homework = editTask.title;
    s.date = editTask.due;
    s.dueMode = editTask.due === today ? 'today' : editTask.due === Dates.add(today, 1) ? 'tomorrow' : editTask.due === Dates.add(today, 2) ? 'two' : 'pick';
    s.est = editTask.est;
    s.notes = editTask.notes;
    if (SUBJECTS.indexOf(editTask.subject) >= 0 || !editTask.subject) s.subject = editTask.subject;
    else { s.customSubject = true; s.customSubjectText = editTask.subject; }
    if (EST_CHIPS.indexOf(editTask.est) < 0 && editTask.est > 0) s.customEst = String(editTask.est);
  }
  if (editTest) {
    s.titles.test = editTest.title;
    s.date = editTest.date;
    s.start = editTest.start;
    s.notes = editTest.notes;
    if (SUBJECTS.indexOf(editTest.subject) >= 0 || !editTest.subject) s.subject = editTest.subject;
    else { s.customSubject = true; s.customSubjectText = editTest.subject; }
  }
  if (editEvent) {
    s.titles[editEvent.type] = editEvent.title;
    s.date = editEvent.date;
    s.sport = editEvent.sport;
    s.start = editEvent.start;
    s.end = editEvent.end;
    s.repeat = editEvent.repeat;
    s.days = editEvent.days.slice();
    s.home = editEvent.home;
    s.location = editEvent.location;
  }

  const title = editing ? 'Change it' : 'Add to your plan';
  let root = null;
  let sheetApi = null;

  function dateFor(mode) {
    if (mode === 'today') return today;
    if (mode === 'tomorrow') return Dates.add(today, 1);
    if (mode === 'two') return Dates.add(today, 2);
    return s.date;
  }

  function textInput(key, placeholder) {
    return h('input', { class: 'input', type: 'text', maxlength: Store.LIMITS.short, placeholder: placeholder || '', value: s[key], autocomplete: 'off', oninput: function (e) { s[key] = e.target.value; } });
  }

  function titleInput(placeholder) {
    return h('input', {
      class: 'input', type: 'text', maxlength: Store.LIMITS.title, placeholder: placeholder, value: s.titles[s.kind], autocomplete: 'off',
      oninput: function (e) { s.titles[s.kind] = e.target.value; }
    });
  }

  function dateInput(label) {
    return field(label, h('input', { class: 'input', type: 'date', min: '2000-01-01', max: '2100-12-31', value: s.date, onchange: function (e) { s.date = e.target.value; } }));
  }

  function timeRow() {
    return h('div', { class: 'two-col' },
      field('Starts', h('input', { class: 'input', type: 'time', value: s.start, onchange: function (e) { s.start = e.target.value; } })),
      field('Ends', h('input', { class: 'input', type: 'time', value: s.end, onchange: function (e) { s.end = e.target.value; } })));
  }

  function homeworkFields(refocus) {
    const subjectChips = SUBJECTS.map(function (name) {
      return chip(name, !s.customSubject && s.subject === name, function () {
        s.customSubject = false;
        s.subject = s.subject === name ? '' : name;
        refocus('s-' + name);
      }, 's-' + name);
    });
    subjectChips.push(chip('Type your own', s.customSubject, function () {
      s.customSubject = !s.customSubject;
      if (s.customSubject) s.subject = '';
      refocus('s-own');
    }, 's-own'));

    const dueChips = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['two', 'In 2 days'], ['pick', 'Pick a date']].map(function (d) {
      return chip(d[1], s.dueMode === d[0], function () {
        s.dueMode = d[0];
        if (d[0] !== 'pick') s.date = dateFor(d[0]);
        refocus('d-' + d[0]);
      }, 'd-' + d[0]);
    });

    const estChips = EST_CHIPS.map(function (m) {
      return chip(m + ' min', s.est === m && !s.customEst, function () {
        s.est = s.est === m && !s.customEst ? 0 : m;
        s.customEst = '';
        refocus('e-' + m);
      }, 'e-' + m);
    });

    return [
      field(Labels.t('assignmentQ'), titleInput(Labels.t('assignmentPh'))),
      chipGroup('Subject', subjectChips),
      s.customSubject ? field('Your subject', h('input', {
        class: 'input', type: 'text', maxlength: Store.LIMITS.short, placeholder: 'Spanish, Art, Band', value: s.customSubjectText, autocomplete: 'off',
        oninput: function (e) { s.customSubjectText = e.target.value; }
      })) : null,
      chipGroup('Due', dueChips),
      s.dueMode === 'pick' ? dateInput('Due date') : null,
      chipGroup('How long will it take? Make your guess.', estChips),
      field('Or type your own guess (minutes)', h('input', {
        class: 'input', type: 'number', inputmode: 'numeric', min: 1, max: Store.LIMITS.minutes, placeholder: '25', value: s.customEst,
        oninput: function (e) {
          s.customEst = e.target.value;
          s.est = Math.max(0, Math.round(Number(e.target.value) || 0));
          root.querySelectorAll('[data-k^="e-"]').forEach(function (b) {
            b.classList.remove('on');
            b.setAttribute('aria-pressed', 'false');
          });
        }
      })),
      field('Notes (optional)', h('textarea', { class: 'input', rows: 2, maxlength: Store.LIMITS.note, oninput: function (e) { s.notes = e.target.value; } }, s.notes))
    ];
  }

  function repeatFields(refocus) {
    const dayChips = Dates.DAYS.map(function (name, i) {
      const on = s.days.indexOf(i) >= 0;
      return chip(name, on, function () {
        s.days = on ? s.days.filter(function (d) { return d !== i; }) : s.days.concat(i);
        refocus('wd-' + i);
      }, 'wd-' + i);
    });
    return [
      h('button', {
        class: 'switch' + (s.repeat ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': s.repeat ? 'true' : 'false', 'data-k': 'repeat',
        onclick: function () {
          s.repeat = !s.repeat;
          if (s.repeat && !s.days.length) s.days = [Dates.weekday(s.date)];
          refocus('repeat');
        }
      }, h('span', { class: 'switch-track' }, h('span', { class: 'switch-knob' })), h('span', null, 'Repeats every week')),
      s.repeat ? chipGroup('Which days?', dayChips) : null
    ];
  }

  function commitmentFields(refocus) {
    const college = Labels.college();
    let nameLabel = Labels.t('practiceQ');
    let namePh = Labels.t('practicePh');
    let extraLabel = Labels.t('sportQ');
    let extraPh = 'Basketball';
    let locationPh = college ? 'Campus library' : 'Main gym';
    if (s.kind === 'tutor') {
      nameLabel = 'Tutoring name';
      namePh = college ? Labels.t('tutorPh') : 'Math tutoring';
      extraLabel = college ? Labels.t('tutorQ') : 'Tutor (optional)';
      extraPh = 'Campus tutoring center';
    } else if (s.kind === 'club') {
      nameLabel = college ? Labels.t('clubNameQ') : 'Club or organization';
      namePh = college ? Labels.t('clubPh') : 'Robotics club';
      extraLabel = college ? Labels.t('clubExtraQ') : 'Group (optional)';
      extraPh = college ? 'Debate club' : 'Robotics club';
    } else if (s.kind === 'job') {
      nameLabel = 'Work-Study / Job';
      namePh = 'Work-Study shift';
      extraLabel = college ? Labels.t('jobQ') : 'Workplace (optional)';
      extraPh = college ? Labels.t('jobPh') : 'Campus job';
    } else if (s.kind === 'other' && college) {
      nameLabel = 'Class or lecture';
      namePh = 'Chemistry lecture';
      extraLabel = 'Building or room (optional)';
      extraPh = 'Science hall';
    } else if (s.kind === 'other') {
      nameLabel = Labels.t('activityQ');
      namePh = Labels.t('activityPh');
      extraLabel = Labels.t('activityExtraQ');
      extraPh = Labels.t('activityExtraPh');
      locationPh = 'Auditorium';
    }
    return [
      field(nameLabel, titleInput(namePh)),
      field(extraLabel, textInput('sport', extraPh)),
      dateInput(s.repeat ? 'Starts on' : 'Day'),
      timeRow(),
      field('Location (optional)', textInput('location', locationPh))
    ].concat(Store.canRepeat(s.kind) ? repeatFields(refocus) : []);
  }

  function practiceFields(refocus) {
    return commitmentFields(refocus);
  }

  function gameFields(refocus) {
    return [
      field('Opponent or game name', titleInput('Game vs Lakeview')),
      dateInput('Day'),
      timeRow(),
      chipGroup('Home or away', ['home', 'away'].map(function (v) {
        return chip(v === 'home' ? 'Home' : 'Away', s.home === v, function () { s.home = v; refocus('h-' + v); }, 'h-' + v);
      })),
      field('Location (optional)', textInput('location', 'Main gym'))
    ];
  }

  function otherFields(refocus) {
    if (Labels.college() || Store.canRepeat(s.kind)) return commitmentFields(refocus);
    return [
      field(Labels.t('activityQ'), titleInput(Labels.t('activityPh'))),
      dateInput('Day'),
      h('div', { class: 'two-col' },
        field('Time (optional)', h('input', { class: 'input', type: 'time', value: s.start, onchange: function (e) { s.start = e.target.value; } })),
        field('Ends (optional)', h('input', { class: 'input', type: 'time', value: s.end, onchange: function (e) { s.end = e.target.value; } })))
    ];
  }

  function testFields(refocus) {
    const subjectChips = SUBJECTS.map(function (name) {
      return chip(name, !s.customSubject && s.subject === name, function () {
        s.customSubject = false;
        s.subject = s.subject === name ? '' : name;
        refocus('ts-' + name);
      }, 'ts-' + name);
    });
    subjectChips.push(chip('Type your own', s.customSubject, function () {
      s.customSubject = !s.customSubject;
      if (s.customSubject) s.subject = '';
      refocus('ts-own');
    }, 'ts-own'));
    return [
      field(Labels.t('testQ'), titleInput(Labels.t('testPh'))),
      chipGroup('Subject', subjectChips),
      s.customSubject ? field('Your subject', h('input', {
        class: 'input', type: 'text', maxlength: Store.LIMITS.short, placeholder: 'Spanish, Art, Band', value: s.customSubjectText, autocomplete: 'off',
        oninput: function (e) { s.customSubjectText = e.target.value; }
      })) : null,
      dateInput(Labels.college() ? 'Exam day' : 'Test day'),
      field('Time (optional)', h('input', { class: 'input', type: 'time', value: s.start, onchange: function (e) { s.start = e.target.value; } })),
      field('Notes (optional)', h('textarea', { class: 'input', rows: 2, maxlength: Store.LIMITS.note, oninput: function (e) { s.notes = e.target.value; } }, s.notes)),
      h('p', { class: 'small-note' }, 'Full Score builds a 4-session study plan: Learn, Practice, Fix mistakes, Final review.')
    ];
  }

  function validate() {
    const t = s.titles[s.kind].trim();
    if (s.kind === 'homework') {
      if (!t) return 'Give your homework a name first.';
      if (!Dates.valid(dateFor(s.dueMode))) return 'Pick a due date.';
      return '';
    }
    if (s.kind === 'test') {
      if (!t) return Labels.college() ? 'Give the exam a name first.' : 'Give the test a name first.';
      if (!Dates.valid(s.date)) return 'Pick a day.';
      return '';
    }
    if ((s.kind === 'other' || s.kind === 'tutor' || s.kind === 'club' || s.kind === 'job') && !t) return 'Give it a name first.';
    if (!Dates.valid(s.date)) return 'Pick a day.';
    if (s.end && !s.start) return 'Add a start time, or clear the end time.';
    if (s.start && s.end && s.end <= s.start) return 'The end time needs to come after the start time.';
    if (Store.canRepeat(s.kind) && s.repeat && !s.days.length) return 'Pick at least one day to repeat.';
    if (s.kind !== 'homework' && s.kind !== 'test' && s.start) {
      const hits = Store.findEventConflicts({
        id: editEvent ? editEvent.id : '',
        type: s.kind,
        title: t,
        date: s.date,
        start: s.start,
        end: s.end,
        repeat: Store.canRepeat(s.kind) && s.repeat,
        days: s.days,
        skips: editEvent ? editEvent.skips : []
      }, editEvent ? editEvent.id : '');
      if (hits.length) {
        const hit = hits[0];
        return 'This overlaps ' + hit.title + ' on ' + Dates.label(hit.day, Dates.today()) + '. Pick a time that does not overlap.';
      }
    }
    return '';
  }

  function save() {
    const err = validate();
    if (err) { s.error = err; render('error'); return; }
    const t = s.titles[s.kind].trim();
    let saved = null;
    if (s.kind === 'homework') {
      saved = Store.saveTask({
        id: editTask ? editTask.id : Store.uid(),
        title: t,
        subject: s.customSubject ? s.customSubjectText.trim() : s.subject,
        due: dateFor(s.dueMode),
        est: s.est,
        notes: s.notes.trim(),
        done: editTask ? editTask.done : false,
        doneOn: editTask ? editTask.doneOn : ''
      });
    } else if (s.kind === 'test') {
      saved = Store.saveTest({
        id: editTest ? editTest.id : Store.uid(),
        title: t,
        subject: s.customSubject ? s.customSubjectText.trim() : s.subject,
        date: s.date,
        start: s.start,
        notes: s.notes.trim(),
        done: editTest ? editTest.done : false,
        doneOn: editTest ? editTest.doneOn : ''
      });
    } else {
      saved = Store.saveEvent({
        id: editEvent ? editEvent.id : Store.uid(),
        type: s.kind,
        title: t || (s.kind === 'practice' ? 'Practice' : s.kind === 'job' ? 'Work-Study shift' : s.kind === 'tutor' ? 'Tutoring' : s.kind === 'club' ? 'Club meeting' : 'Game'),
        sport: s.kind === 'game' ? '' : s.sport.trim(),
        date: s.date,
        start: s.start,
        end: s.end,
        repeat: Store.canRepeat(s.kind) && s.repeat,
        days: s.days,
        skips: editEvent ? editEvent.skips : [],
        home: s.kind === 'game' ? s.home : 'home',
        location: s.location.trim()
      });
    }
    if (!saved) {
      s.error = 'That could not be saved. Your list may be full. Delete some old items and try again.';
      render('error');
      return;
    }
    sheetApi.close();
    App.refresh();
    toastIfSaved(editing ? 'Saved. Nice work.' : 'Added to Full Score. Nice work.');
  }

  function render(focusKey) {
    clear(root);
    if (!editing) {
      root.appendChild(h('button', {
        class: 'btn btn-secondary scan-btn', type: 'button', 'data-k': 'scan',
        onclick: function () { sheetApi.close(); openScanSheet(); }
      }, icon('camera', 22), 'Snap a schedule'));
      root.appendChild(h('button', {
        class: 'btn btn-secondary scan-btn', type: 'button', 'data-k': 'ics',
        onclick: function () { sheetApi.close(); openIcsSheet(); }
      }, icon('calendar', 22), 'Import a calendar file'));
      const kinds = Labels.addKinds();
      if (Labels.college()) {
        root.appendChild(chipGroup('What are you adding?', kinds.map(function (k) {
          return chip(k[1], s.kind === k[0], function () {
            s.kind = k[0];
            s.sport = k[0] === 'practice' ? (Store.data.profile.sports || '') : '';
            s.error = '';
            render('k-' + k[0]);
          }, 'k-' + k[0]);
        })));
      } else {
        root.appendChild(h('div', { class: 'segmented', role: 'group', 'aria-label': 'What are you adding?' }, kinds.map(function (k) {
          return h('button', {
            class: 'seg' + (s.kind === k[0] ? ' on' : ''), type: 'button', 'aria-pressed': s.kind === k[0] ? 'true' : 'false', 'data-k': 'k-' + k[0],
            onclick: function () {
              s.kind = k[0];
              s.error = '';
              render('k-' + k[0]);
            }
          }, k[1]);
        })));
      }
    }
    const refocus = function (key) { render(key); };
    const fields = s.kind === 'homework' ? homeworkFields(refocus) : s.kind === 'test' ? testFields(refocus) : s.kind === 'practice' || s.kind === 'tutor' || s.kind === 'club' || s.kind === 'job' ? commitmentFields(refocus) : s.kind === 'game' ? gameFields(refocus) : otherFields(refocus);
    root.appendChild(h('div', { class: 'form' }, fields));
    if (s.error) root.appendChild(h('p', { class: 'form-error', role: 'alert' }, s.error));
    root.appendChild(h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: save }, editing ? 'Save changes' : 'Save'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: function () { sheetApi.close(); } }, 'Cancel')));
    if (focusKey === 'error') {
      const el = root.querySelector('.form-error');
      if (el) el.scrollIntoView({ block: 'nearest' });
    } else if (focusKey) {
      const el = root.querySelector('[data-k="' + focusKey + '"]');
      if (el) el.focus();
    }
  }

  sheetApi = openSheet({
    title: title,
    build: function (body) {
      root = body;
      render();
    }
  });
}

/* ---------- Task details ---------- */

function openTaskSheet(taskId) {
  const t = Store.task(taskId);
  if (!t) return;
  openSheet({
    title: 'Homework',
    build: function (body, api) {
      const today = Dates.today();
      body.appendChild(h('h3', { class: 'detail-title' }, t.title));
      body.appendChild(h('div', { class: 'chips static' },
        t.subject ? h('span', { class: 'tag blue' }, t.subject) : null,
        h('span', { class: 'tag' }, t.done ? 'Done' : 'Due ' + Dates.label(t.due, today)),
        t.est ? h('span', { class: 'tag' }, 'Guess ' + t.est + ' min') : null));
      if (t.notes) body.appendChild(h('p', { class: 'sheet-text notes' }, t.notes));
      body.appendChild(h('p', { class: 'small-note' }, CAL_COPY_NOTE));
      body.appendChild(h('div', { class: 'btn-row' },
        t.done ? null : h('button', {
          class: 'btn btn-primary', type: 'button',
          onclick: function () { api.close(); App.startCase(t.id); }
        }, icon('clock', 22), 'Start Time Detective'),
        t.done ? null : calendarActionButtons({ kind: 'task', task: t }),
        h('button', {
          class: 'btn btn-secondary', type: 'button',
          onclick: function () { api.close(); openAddSheet({ task: t }); }
        }, icon('edit', 22), 'Edit'),
        h('button', {
          class: 'btn btn-danger-quiet', type: 'button',
          onclick: function () {
            confirmSheet({ title: 'Delete this homework?', message: 'It will be removed from your plan. Time Detective cases you already saved stay.', confirmText: 'Delete it', danger: true }).then(function (yes) {
              if (!yes) return;
              Store.removeTask(t.id);
              api.close();
              App.refresh();
              toastIfSaved('Deleted.');
            });
          }
        }, icon('trash', 22), 'Delete')));
    }
  });
}

/* ---------- Test details ---------- */

function openTestSheet(testId) {
  const t = Store.test(testId);
  if (!t) return;
  openSheet({
    title: Labels.t('test'),
    build: function (body, api) {
      const today = Dates.today();
      const days = Dates.diff(today, t.date);
      body.appendChild(h('h3', { class: 'detail-title' }, t.title));
      body.appendChild(h('div', { class: 'chips static' },
        t.subject ? h('span', { class: 'tag blue' }, t.subject) : null,
        h('span', { class: 'tag warm' }, Labels.countdown(days)),
        h('span', { class: 'tag' }, Dates.label(t.date, today)),
        t.start ? h('span', { class: 'tag' }, Dates.time(t.start)) : null));
      if (t.notes) body.appendChild(h('p', { class: 'sheet-text notes' }, t.notes));
      body.appendChild(h('h3', { class: 'card-title' }, '4-session study plan'));
      body.appendChild(h('div', { class: 'list' }, t.sessions.map(function (s) {
        return h('div', { class: 'session-block' },
          h('div', { class: 'row task' + (s.done ? ' done' : '') },
            h('button', {
              class: 'check' + (s.done ? ' on' : ''), type: 'button',
              'aria-label': (s.done ? 'Mark not done: ' : 'Mark done: ') + s.title,
              onclick: function () {
                Store.setSessionDone(t.id, s.id, !s.done);
                api.close();
                App.refresh();
              }
            }, icon('check', 26)),
            h('div', { class: 'row-main-static' },
              h('span', { class: 'row-title' }, s.step + '. ' + s.title),
              h('span', { class: 'row-sub' }, h('span', { class: 'tag' }, Dates.label(s.date, today))))),
          h('div', { class: 'btn-row' }, calendarActionButtons({ kind: 'session', test: t, session: s })));
      })));
      body.appendChild(h('p', { class: 'small-note' }, CAL_COPY_NOTE));
      body.appendChild(h('div', { class: 'btn-row' },
        calendarActionButtons({ kind: 'test', test: t }),
        h('button', {
          class: 'btn btn-secondary', type: 'button',
          onclick: function () { api.close(); openAddSheet({ test: t }); }
        }, icon('edit', 22), 'Edit'),
        h('button', {
          class: 'btn btn-danger-quiet', type: 'button',
          onclick: function () {
            confirmSheet({ title: 'Delete this ' + Labels.t('test').toLowerCase() + '?', message: 'The test and its study plan will be removed.', confirmText: 'Delete it', danger: true }).then(function (yes) {
              if (!yes) return;
              Store.removeTest(t.id);
              api.close();
              App.refresh();
              toastIfSaved('Deleted.');
            });
          }
        }, icon('trash', 22), 'Delete')));
    }
  });
}

/* ---------- Event details ---------- */

function openEventSheet(eventId, day) {
  const e = Store.event(eventId);
  if (!e) return;
  const typeName = Labels.eventName(e.type);
  openSheet({
    title: typeName,
    build: function (body, api) {
      body.appendChild(h('h3', { class: 'detail-title' }, e.title));
      const when = Dates.label(day, Dates.today());
      const time = Dates.range(e.start, e.end);
      body.appendChild(h('div', { class: 'chips static' },
        h('span', { class: 'tag' }, time ? when + ', ' + time : when),
        e.sport ? h('span', { class: 'tag blue' }, e.sport) : null,
        e.type === 'game' ? h('span', { class: 'tag' }, e.home === 'home' ? 'Home' : 'Away') : null,
        e.location ? h('span', { class: 'tag' }, e.location) : null,
        e.repeat ? h('span', { class: 'tag' }, 'Every ' + e.days.slice().sort().map(function (i) { return Dates.DAYS[i]; }).join(', ')) : null));
      body.appendChild(h('p', { class: 'small-note' }, CAL_COPY_NOTE));
      body.appendChild(h('div', { class: 'btn-row' },
        calendarActionButtons({ kind: 'event', event: e, day: day }),
        h('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { api.close(); openAddSheet({ event: e }); } }, icon('edit', 22), e.repeat ? 'Edit every week' : 'Edit'),
        e.repeat ? h('button', {
          class: 'btn btn-secondary', type: 'button',
          onclick: function () { Store.skipEventDay(e.id, day); api.close(); App.refresh(); toastIfSaved('Skipped for ' + Dates.label(day, Dates.today()).toLowerCase() + '.'); }
        }, 'Skip just this day') : null,
        h('button', {
          class: 'btn btn-danger-quiet', type: 'button',
          onclick: function () {
            confirmSheet({
              title: e.repeat ? 'Delete every week?' : 'Delete this?',
              message: e.repeat ? 'This removes the whole weekly block, not just one day.' : 'It will be removed from your plan.',
              confirmText: 'Delete it', danger: true
            }).then(function (yes) {
              if (!yes) return;
              Store.removeEvent(e.id);
              api.close();
              App.refresh();
              toastIfSaved('Deleted.');
            });
          }
        }, icon('trash', 22), e.repeat ? 'Delete every week' : 'Delete')));
    }
  });
}

/* ---------- Settings ---------- */

function listText(parts) {
  if (parts.length < 2) return parts.join('');
  return parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}

function backupSummary(sum) {
  const parts = [plural(sum.homework, 'homework item'), plural(sum.practices, 'practice'), plural(sum.games, 'game')];
  if (sum.tests) parts.push(plural(sum.tests, 'test'));
  if (sum.tutors) parts.push(plural(sum.tutors, 'tutoring block'));
  if (sum.clubs) parts.push(plural(sum.clubs, 'club'));
  if (sum.jobs) parts.push(plural(sum.jobs, 'Work-Study / Job shift'));
  if (sum.other) parts.push(plural(sum.other, Labels.college() ? 'class' : 'activity', Labels.college() ? 'classes' : 'activities'));
  if (sum.links) parts.push(plural(sum.links, 'schedule link'));
  parts.push(plural(sum.cases, 'Time Detective case'));
  parts.push(plural(sum.reviews, 'weekly review'));
  return 'This backup has ' + listText(parts) + '.';
}

const RESTORE_ERRORS = {
  type: 'That does not look like a Full Score backup file. Nothing was changed.',
  size: 'That file is too big to restore here. Backups must be 5 MiB or smaller. Nothing was changed.',
  newer: 'That backup came from a newer version of the app. Nothing was changed.',
  format: 'That file is not a Full Score backup. Nothing was changed.',
  read: 'Could not read that file. Nothing was changed.',
  save: 'This browser did not save that backup. Nothing was changed. If storage is blocked or full, free some space and try again.',
  conflict: 'Another tab saved your plan while this restore was open. Nothing was changed. Reload this tab and try again.'
};

function downloadBackup() {
  const text = Store.exportJson();
  if (Store.bytes(text) > Store.MAX_BACKUP_BYTES) {
    toast('This backup is too big to restore later. Delete some old items and try again.');
    return;
  }
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: 'full-score-backup-' + Dates.today() + '.json' });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  toast('Backup saved to your downloads.');
}

function openSettings() {
  openSheet({
    title: 'Settings',
    docTitle: 'Settings | ' + APP_NAME,
    build: function (body, api) {
      const p = Store.data.profile;
      let name = p.name;
      let sports = p.sports;

      body.appendChild(h('p', { class: 'scam-line' }, antiScamLine()));

      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'About you'),
        field('What should I call you?', h('input', { class: 'input', type: 'text', maxlength: Store.LIMITS.name, value: name, autocomplete: 'off', oninput: function (e) { name = e.target.value; } }), 'Optional. Stays on this phone. A nickname works.'),
        field(Labels.t('profileSportSettings'), h('input', { class: 'input', type: 'text', maxlength: Store.LIMITS.short, value: sports, autocomplete: 'off', oninput: function (e) { sports = e.target.value; } }), Labels.college() ? 'Optional. Team, club, or job name.' : 'Optional. Team sport, club, band, theater, or similar.'),
        h('button', {
          class: 'btn btn-primary', type: 'button',
          onclick: function () { Store.updateProfile(name, sports); App.refresh(); toastIfSaved('Saved.'); }
        }, 'Save')));

      const levelBox = h('div');
      function drawLevel() {
        clear(levelBox);
        const pref = Store.levelPref();
        levelBox.appendChild(chipGroup('Student level', [
          chip('Middle School', pref === 'middle', function () { Store.setLevel('middle'); api.close(); openSettings(); App.refresh(); }, 'set-middle'),
          chip('High School', pref === 'high', function () { Store.setLevel('high'); api.close(); openSettings(); App.refresh(); }, 'set-high'),
          chip('College', pref === 'college', function () { Store.setLevel('college'); api.close(); openSettings(); App.refresh(); }, 'set-college')
        ]));
      }
      drawLevel();
      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'Student level'),
        h('p', { class: 'sheet-text' }, 'College hides parent sharing by default. You can turn sharing back on below. Make it my sport still needs the parent switch and the 13 or older check at every student level.'),
        levelBox));

      const themeBox = h('div');
      function drawTheme() {
        clear(themeBox);
        const pref = Store.themePref();
        themeBox.appendChild(chipGroup('Color theme', [
          chip('Navy', pref === 'navy', function () { Store.setTheme('navy'); applyTheme(); drawTheme(); }, 'th-navy'),
          chip('Forest', pref === 'forest', function () { Store.setTheme('forest'); applyTheme(); drawTheme(); }, 'th-forest'),
          chip('Sunset', pref === 'sunset', function () { Store.setTheme('sunset'); applyTheme(); drawTheme(); }, 'th-sunset')
        ]));
      }
      drawTheme();
      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'Look'),
        h('p', { class: 'sheet-text' }, 'Pick a theme that is easy to read on your phone.'),
        themeBox));

      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'Sports schedules'),
        h('p', { class: 'sheet-text' }, 'Save team or athletics links, or import an .ics file from a college athletics site or school portal. Practice and Game stay available at every level.'),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { api.close(); openLinkSheet(); } }, 'Add a schedule link'),
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { api.close(); openIcsSheet(); } }, 'Import a calendar file'))));

      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'Sample week'),
        h('p', { class: 'sheet-text' }, 'Load a realistic week to see countdowns, a study plan, and practice. Clear it when you want to start your own week.'),
        h('div', { class: 'btn-row' },
          h('button', {
            class: 'btn btn-secondary', type: 'button',
            onclick: function () {
              Store.loadSample(Plan.sampleWeek(Store.levelPref()));
              api.close();
              App.refresh(true);
              toastIfSaved('Sample week loaded.');
            }
          }, 'Try a sample week'),
          Store.data.flags.sampleWeek ? h('button', {
            class: 'btn btn-quiet', type: 'button',
            onclick: function () {
              Store.clearSample();
              api.close();
              App.refresh(true);
              toastIfSaved('Sample week cleared.');
            }
          }, 'Clear sample data') : null)));

      const installBox = h('div', { class: 'install-box' });
      function drawInstall() {
        clear(installBox);
        if (App.installPrompt) {
          installBox.appendChild(h('button', {
            class: 'btn btn-secondary', type: 'button',
            onclick: function () {
              const ev = App.installPrompt;
              App.installPrompt = null;
              ev.prompt();
              drawInstall();
            }
          }, 'Install'));
        }
      }
      drawInstall();
      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'Put it on your home screen'),
        h('p', { class: 'sheet-text' }, 'Then it opens like any other app and works with no internet.'),
        h('p', { class: 'sheet-text' }, h('strong', null, 'iPhone: '), 'Tap the Share button, then Add to Home Screen.'),
        h('p', { class: 'sheet-text' }, h('strong', null, 'Android: '), 'Tap the browser menu, then Install app or Add to Home Screen.'),
        installBox));

      /* For parents: Make it my sport. Off until a grown up turns it on. Age is a separate check. */
      const parentBox = h('div');
      function drawParent() {
        clear(parentBox);
        const on = Store.data.flags.sportPrompts;
        parentBox.appendChild(h('button', {
          class: 'switch' + (on ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'data-k': 'parent-sport',
          onclick: function () {
            if (on) {
              Store.setFlag('sportPrompts', false);
              drawParent();
              App.refresh();
              parentBox.querySelector('[data-k="parent-sport"]').focus();
              toastIfSaved('Make it my sport is off.');
              return;
            }
            confirmSheet({
              title: 'For parents and guardians',
              message: 'Make it my sport writes a study question that can be copied into an AI chatbot already in use, like ChatGPT or Gemini. Full Score never sends it. This switch does not check that you are a parent. It is a check you make on this phone. Those chatbots have their own rules, and most ask for ages 13 and up. Turn it on?',
              confirmText: 'I am the parent. Turn it on'
            }).then(function (yes) {
              if (!yes) return;
              Store.setFlag('sportPrompts', true);
              drawParent();
              App.refresh();
              const el = parentBox.querySelector('[data-k="parent-sport"]');
              if (el) el.focus();
              toastIfSaved('Make it my sport is on. The Study tab still asks for a 13 or older check.');
            });
          }
        }, h('span', { class: 'switch-track' }, h('span', { class: 'switch-knob' })), h('span', null, 'Allow Make it my sport (ages 13 and up)')));
      }
      drawParent();
      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'For parents'),
        h('p', { class: 'sheet-text' }, 'Off at first, including in College mode. This switch is a check on this phone. The app cannot tell if a parent is the one tapping it. When it is on, a student who says they are 13 or older can copy a study question into their own AI chatbot. The app tries to remove common personal details first, but it can miss some. Read the question before you copy it. Do not paste a whole schedule that still has names or addresses. Turning the switch off also clears the age check. Student level does not skip this gate.'),
        parentBox));
      if (Labels.college()) {
        const shareBox = h('div');
        function drawShare() {
          clear(shareBox);
          const on = Store.parentShareOn();
          shareBox.appendChild(h('button', {
            class: 'switch' + (on ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'data-k': 'parent-share',
            onclick: function () {
              Store.setParentShare(!on);
              drawShare();
              App.refresh();
              toastIfSaved(on ? 'Parent or mentor sharing is off.' : 'Parent or mentor sharing is on.');
            }
          }, h('span', { class: 'switch-track' }, h('span', { class: 'switch-knob' })), h('span', null, 'Allow parent or mentor share text')));
        }
        drawShare();
        body.appendChild(h('section', { class: 'set-sec' },
          h('h3', null, 'Sharing'),
          h('p', { class: 'sheet-text' }, 'College hides the parent share button. Calendar export and the week image stay available. Turn this on if you want the text share too.'),
          shareBox));
      }

      const restoreMsg = h('p', { class: 'form-error', role: 'alert', hidden: true });
      const showRestoreError = function (reason) {
        restoreMsg.textContent = RESTORE_ERRORS[reason] || RESTORE_ERRORS.format;
        restoreMsg.hidden = false;
      };
      const fileInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'hidden-input', tabindex: '-1', 'aria-hidden': 'true' });
      fileInput.addEventListener('change', function () {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        restoreMsg.hidden = true;
        if (!file) return;
        if (file.size > Store.MAX_BACKUP_BYTES) { showRestoreError('size'); return; }
        /* The name and type are only a first check. The contents are checked again before anything is used. */
        if (!/\.json$/i.test(file.name) && file.type !== 'application/json') { showRestoreError('type'); return; }
        const reader = new FileReader();
        reader.onload = function () {
          const result = Store.parseBackup(typeof reader.result === 'string' ? reader.result : '');
          if (!result.ok) { showRestoreError(result.reason); return; }
          confirmSheet({
            title: 'Restore this backup?',
            message: backupSummary(Store.summarize(result.data)) + ' Everything on this phone now will be replaced.',
            confirmText: 'Restore it', danger: true
          }).then(function (yes) {
            if (!yes) return;
            if (!Store.replaceAll(result.data)) {
              showRestoreError(Store.hasConflict() ? 'conflict' : 'save');
              return;
            }
            resetPlannerUi();
            if (typeof Share !== 'undefined') Share.applyLang();
            api.close();
            App.refresh(true);
            toast('Backup restored.');
          });
        };
        reader.onerror = function () { showRestoreError('read'); };
        reader.readAsText(file);
      });

      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'Your data'),
        h('p', { class: 'sheet-text' }, 'Back up sometimes. The file stays on your phone until you move it. Anyone who gets the file can read it.'),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: downloadBackup }, icon('download', 22), 'Back up my data'),
          h('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { fileInput.click(); } }, 'Restore from backup'),
          fileInput),
        h('p', { class: 'sheet-text' }, 'Only restore backup files you made yourself in this app.'),
        restoreMsg));

      const eraseMsg = h('p', { class: 'form-error', role: 'alert', hidden: true });
      body.appendChild(h('section', { class: 'set-sec danger-sec' },
        h('h3', null, 'Start over'),
        h('p', { class: 'warn-text' }, 'This wipes your homework, tests, schedule, study progress, streak, Time Detective cases and reviews from this phone. It cannot be undone.'),
        eraseMsg,
        h('button', {
          class: 'btn btn-danger', type: 'button',
          onclick: function () {
            confirmSheet({ title: 'Erase everything?', message: 'All of your plans on this phone will be gone.', confirmText: 'Keep going', danger: true }).then(function (first) {
              if (!first) return;
              return confirmSheet({ title: 'Last check', message: 'Are you sure? A backup is the only way to get it back.', confirmText: 'Yes, erase it all', danger: true }).then(function (second) {
                if (!second) return;
                eraseMsg.hidden = true;
                if (!Store.eraseAll()) {
                  eraseMsg.textContent = 'Could not erase everything. This browser blocked storage, so your plans are still here. Try again, or clear this site in the browser settings.';
                  eraseMsg.hidden = false;
                  toast('Could not erase everything. Your plans are still here.');
                  return;
                }
                resetPlannerUi();
                if (typeof Share !== 'undefined') Share.applyLang();
                const finish = function (cacheOk) {
                  api.close();
                  App.refresh(true);
                  if (cacheOk) toast('Everything was erased.');
                  else toast('Plans were erased, but the saved offline copy could not be cleared. Close the app and try Erase again.');
                };
                if (Store.clearOwnedCaches) {
                  Store.clearOwnedCaches().then(finish, function () { finish(false); });
                } else finish(true);
              });
            });
          }
        }, icon('trash', 22), 'Erase everything on this phone')));

      const calBox = h('div');
      function drawCalendarPref() {
        clear(calBox);
        const pref = Store.calendarPref();
        calBox.appendChild(chipGroup('Default calendar', [
          chip('Google Calendar', pref === 'google', function () {
            Store.setCalendar('google');
            drawCalendarPref();
            calBox.querySelector('[data-k="pref-google"]').focus();
          }, 'pref-google'),
          chip('Apple Calendar or other', pref === 'apple', function () {
            Store.setCalendar('apple');
            drawCalendarPref();
            calBox.querySelector('[data-k="pref-apple"]').focus();
          }, 'pref-apple')
        ]));
      }
      drawCalendarPref();
      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'Default calendar'),
        h('p', { class: 'sheet-text' }, 'New adds go to this calendar first. You can still pick the other one each time.'),
        calBox));

      const langBox = h('div');
      function drawLangPref() {
        clear(langBox);
        const pref = Store.langPref();
        langBox.appendChild(chipGroup('Language for share text', [
          chip('English', pref === 'en', function () {
            Store.setLang('en');
            if (typeof Share !== 'undefined') Share.applyLang();
            drawLangPref();
            langBox.querySelector('[data-k="pref-en"]').focus();
          }, 'pref-en'),
          chip('Español', pref === 'es', function () {
            Store.setLang('es');
            if (typeof Share !== 'undefined') Share.applyLang();
            drawLangPref();
            langBox.querySelector('[data-k="pref-es"]').focus();
          }, 'pref-es')
        ]));
      }
      drawLangPref();
      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'Language'),
        h('p', { class: 'sheet-text' }, 'The text you share with a parent uses this language. English and Spanish are both available.'),
        langBox));

      body.appendChild(h('section', { class: 'set-sec' },
        h('h3', null, 'About and legal'),
        h('button', {
          class: 'btn btn-secondary', type: 'button', 'data-k': 'share-app-settings',
          onclick: function () { Share.shareApp(); }
        }, icon('share', 22), 'Share Full Score'),
        h('div', { class: 'list' }, legalButtons()),
        h('button', { class: 'btn btn-secondary', type: 'button', onclick: function () { openLicenses(); } }, 'Open source licenses'),
        h('p', { class: 'sheet-text' }, 'No account. No ads. No tracking. Your plans stay on this phone unless you share, copy, back up, or open a calendar or website link. If you erase the browser data or this app, they are gone, so back up sometimes.'),
        h('p', { class: 'sheet-text' }, APP_NAME + ' is an educational tool only. It is not therapy, medical care, diagnosis, training or nutrition advice.'),
        h('p', { class: 'sheet-text muted' }, 'The GUS Experience, an educational brand of What-A-Rush Media LLC. Version ' + APP_VERSION + '.'),
        h('p', { class: 'credit-line' }, APP_CREDIT),
        h('p', { class: 'sheet-text' }, officialLink('More from Coach Gus: gusexperience.org'))));
    }
  });
}

/* College week setup: classes, tutoring, practice, clubs, and Work-Study / Job. */
function openCollegeSetupSheet() {
  const steps = [
    { kind: 'other', title: 'Classes and lectures', note: 'Add each class with the days and times it meets.' },
    { kind: 'tutor', title: 'Tutoring', note: 'Add tutor times so study blocks stay clear of them.' },
    { kind: 'practice', title: 'Sports and practice', note: 'Add basketball practice or any other team time.' },
    { kind: 'club', title: 'Clubs and organizations', note: 'Add club meetings and organization times.' },
    { kind: 'job', title: 'Work-Study / Job', note: 'Add campus work-study, a part time job, or an off campus job.' }
  ];
  const s = { step: 0 };
  openSheet({
    title: 'Set up my college week',
    build: function (body, api) {
      function draw() {
        clear(body);
        const step = steps[s.step];
        body.appendChild(h('p', { class: 'small-note' }, 'Step ' + (s.step + 1) + ' of ' + steps.length));
        body.appendChild(h('h3', { class: 'detail-title' }, step.title));
        body.appendChild(h('p', { class: 'sheet-text' }, step.note));
        const existing = Store.data.events.filter(function (e) { return e.type === step.kind; });
        if (existing.length) {
          body.appendChild(h('div', { class: 'list' }, existing.map(function (e) {
            return h('p', { class: 'sheet-text' }, e.title + (e.start ? ', ' + Dates.range(e.start, e.end) : '') + (e.repeat ? ', every week' : ''));
          })));
        } else {
          body.appendChild(h('p', { class: 'sheet-text' }, 'Nothing saved in this group yet.'));
        }
        body.appendChild(h('button', {
          class: 'btn btn-primary', type: 'button', 'data-k': 'setup-add',
          onclick: function () { api.close(); openAddSheet({ kind: step.kind }); }
        }, 'Add ' + Labels.kindName(step.kind)));
        body.appendChild(h('div', { class: 'btn-row' },
          s.step > 0 ? h('button', {
            class: 'btn btn-secondary', type: 'button', 'data-k': 'setup-back',
            onclick: function () { s.step -= 1; draw(); }
          }, 'Back') : null,
          h('button', {
            class: 'btn btn-secondary', type: 'button', 'data-k': 'setup-next',
            onclick: function () {
              if (s.step >= steps.length - 1) { api.close(); App.refresh(true); return; }
              s.step += 1;
              draw();
            }
          }, s.step >= steps.length - 1 ? 'Done' : 'Skip or next')));
      }
      draw();
    }
  });
}
