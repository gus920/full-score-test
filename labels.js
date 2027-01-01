'use strict';
/* Level-aware labels. College keeps the same planner, with wording that fits campus life. */

const Labels = (function () {
  function level() {
    return typeof Store !== 'undefined' && Store.levelPref ? Store.levelPref() : 'high';
  }
  function college() { return level() === 'college'; }

  const SCHOOL = {
    homework: 'Homework',
    homeworkLong: 'Homework',
    test: 'Test',
    testLong: 'Test / Exam',
    practice: 'Practice',
    practiceLong: 'Practice or rehearsal',
    game: 'Game',
    other: 'Activity',
    classItem: 'Class',
    assignmentQ: 'What is the homework?',
    assignmentPh: 'Math worksheet 4.2',
    testQ: 'What is the test?',
    testPh: 'Science test: Gas laws',
    practiceQ: 'Name',
    practicePh: 'Practice',
    sportQ: 'Team sport (optional)',
    activityQ: 'What is it?',
    activityPh: 'Band rehearsal',
    activityExtraQ: 'Club, band, or group (optional)',
    activityExtraPh: 'Band, theater, or robotics club',
    profileSportQ: 'Sport or activity (optional)',
    profileSportHint: 'Team sport, club, band, theater, or similar.',
    profileSportSettings: 'Sport or activity',
    dueToday: 'To do today',
    dueWeek: 'Homework due',
    coming: 'Coming up',
    tonight: "Tonight's 10 minutes",
    parentShare: 'Share my week with a parent',
    mentorShare: 'Share my week with a parent',
    sportPrompt: 'Make it my sport',
    underAge: 'If you are under 18, use this app with a parent or guardian\'s OK.',
    sampleName: 'Jordan',
    sampleSport: 'Basketball'
  };

  const COLLEGE = {
    homework: 'Paper / Lab',
    homeworkLong: 'Paper, lab, or assignment',
    test: 'Exam / Test',
    testLong: 'Exam / Test',
    practice: 'Practice',
    practiceLong: 'Sports or practice',
    game: 'Game',
    other: 'Class / Lecture',
    classItem: 'Class / Lecture',
    tutor: 'Tutoring',
    tutorLong: 'Tutoring or tutor time',
    club: 'Club',
    clubLong: 'Club or organization',
    job: 'Work-Study / Job',
    jobLong: 'Work-Study / Job',
    assignmentQ: 'What is the assignment?',
    assignmentPh: 'History paper draft',
    testQ: 'What is the exam?',
    testPh: 'Chemistry midterm',
    practiceQ: 'Name',
    practicePh: 'Basketball practice',
    sportQ: 'Team or sport (optional)',
    tutorQ: 'Tutor or subject',
    tutorPh: 'Chemistry tutoring',
    clubQ: 'Club or organization',
    clubPh: 'Debate club',
    clubNameQ: 'Club meeting name',
    clubExtraQ: 'Group (optional)',
    profileSportQ: 'Team, club, or Work-Study / Job (optional)',
    profileSportHint: 'Team, club, or job name. You can leave it blank.',
    profileSportSettings: 'Team, club, or Work-Study / Job',
    jobQ: 'Workplace or role',
    jobPh: 'Campus library desk',
    dueToday: 'Due today',
    dueWeek: 'Assignments due',
    coming: 'Coming up',
    tonight: "Tonight's 10 minutes",
    parentShare: 'Share my week with a parent or mentor',
    mentorShare: 'Share my week with a parent or mentor',
    sportPrompt: 'Make it my sport / style',
    underAge: 'If you are under 18, use this app with a parent or guardian\'s OK.',
    sampleName: 'Alex',
    sampleSport: 'Basketball'
  };

  function pack() { return college() ? COLLEGE : SCHOOL; }
  function t(key) { return pack()[key] || SCHOOL[key] || key; }

  function kindName(kind) {
    if (kind === 'homework') return t('homework');
    if (kind === 'test') return t('test');
    if (kind === 'practice') return t('practice');
    if (kind === 'game') return t('game');
    if (kind === 'tutor') return college() ? t('tutor') : 'Tutoring';
    if (kind === 'club') return college() ? t('club') : 'Club';
    if (kind === 'job') return college() ? t('job') : 'Job';
    return t('other');
  }

  function eventName(type) {
    if (type === 'practice') return college() ? t('practiceLong') : t('practice');
    if (type === 'game') return t('game');
    if (type === 'tutor') return college() ? t('tutorLong') : 'Tutoring';
    if (type === 'club') return college() ? t('clubLong') : 'Club';
    if (type === 'job') return college() ? t('jobLong') : 'Job';
    return t('other');
  }

  function addKinds() {
    if (college()) {
      return [
        ['homework', t('homework')],
        ['test', t('test')],
        ['other', t('other')],
        ['tutor', t('tutor')],
        ['practice', t('practice')],
        ['club', t('club')],
        ['job', t('job')],
        ['game', t('game')]
      ];
    }
    return [
      ['homework', t('homework')],
      ['test', t('test')],
      ['practice', t('practice')],
      ['game', t('game')],
      ['other', t('other')]
    ];
  }

  function countdown(days, testWord) {
    const word = testWord || (college() ? 'Exam' : t('test'));
    if (days <= 0) return word + ' today';
    if (days === 1) return word + ' tomorrow';
    return 'Next ' + word.toLowerCase() + ' in ' + days + ' days';
  }

  function dayCount(days) {
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    if (days < 0) return Math.abs(days) + ' days ago';
    return days + ' days';
  }

  return { level: level, college: college, t: t, kindName: kindName, eventName: eventName, addKinds: addKinds, countdown: countdown, dayCount: dayCount };
})();
