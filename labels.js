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
    other: 'Other',
    job: 'Job',
    jobLong: 'Job or work shift',
    classItem: 'Class',
    assignmentQ: 'What is the homework?',
    assignmentPh: 'Math worksheet 4.2',
    testQ: 'What is the test?',
    testPh: 'Science test: Gas laws',
    practiceQ: 'Name',
    practicePh: 'Practice',
    jobQ: 'Shift or job name',
    jobPh: 'After school job',
    jobRoleQ: 'Job or role (optional)',
    jobRolePh: 'Cashier',
    sportQ: 'Sport (optional)',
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
    practiceLong: 'Practice or club',
    game: 'Game',
    other: 'Class / Lecture',
    job: 'Work-Study / Job',
    jobLong: 'Work-Study / Job',
    classItem: 'Class / Lecture',
    assignmentQ: 'What is the assignment?',
    assignmentPh: 'History paper draft',
    testQ: 'What is the exam?',
    testPh: 'Chemistry midterm',
    practiceQ: 'Name',
    practicePh: 'Club meeting',
    jobQ: 'Shift or job name',
    jobPh: 'Library desk',
    jobRoleQ: 'Job or role (optional)',
    jobRolePh: 'Library assistant',
    sportQ: 'Team, club, or Work-Study / Job (optional)',
    dueToday: 'Due today',
    dueWeek: 'Assignments due',
    coming: 'Coming up',
    tonight: "Tonight's 10 minutes",
    parentShare: 'Share my week with a parent or mentor',
    mentorShare: 'Share my week with a parent or mentor',
    sportPrompt: 'Make it my sport / style',
    underAge: 'If you are under 18, use this app with a parent or guardian\'s OK.',
    sampleName: 'Alex',
    sampleSport: 'Club soccer'
  };

  function pack() { return college() ? COLLEGE : SCHOOL; }
  function t(key) { return pack()[key] || SCHOOL[key] || key; }

  function kindName(kind) {
    if (kind === 'homework') return t('homework');
    if (kind === 'test') return t('test');
    if (kind === 'practice') return t('practice');
    if (kind === 'game') return t('game');
    if (kind === 'job') return t('job');
    return t('other');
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

  return { level: level, college: college, t: t, kindName: kindName, countdown: countdown, dayCount: dayCount };
})();
