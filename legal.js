'use strict';
/* Privacy Policy, Terms of Use and About. Plain data: each page is a list of sections,
   each section has a heading and short paragraphs. Pages are built with the safe DOM helpers. */

const LEGAL_UPDATED = 'December 27, 2026';

function antiScamLine() {
  return APP_SHORT_NAME + ' never asks for your password or payment. The optional name field stays on this phone. The only official site is gusexperience.org.';
}

const LEGAL_PAGES = {
  privacy: {
    title: 'Privacy Policy',
    sections: [
      { h: 'Who we are', p: [
        'What-A-Rush Media LLC, doing business as The GUS Experience, makes ' + APP_NAME + '. You can reach us only through gusexperience.org.'
      ] },
      { h: 'What the app does with your information', p: [
        'Everything you type stays on this phone unless you choose to share, copy, back up, or open a calendar or website link. That includes your name, sport, student level, theme, homework, tests, study plans, classes, tutoring, practices, clubs, Work-Study / Job shifts, games, notes, reviews, study-guide progress, streak, and Time Detective cases. The app saves them in the browser storage for this app.',
        'If you tap Share my week, copy a question, save a backup file, add an event to Google Calendar, upload a week calendar file, or open a saved schedule link, that other app or website can receive what you chose to send. We never see it.',
        'We do not have accounts. We do not receive, collect, copy, store, sell, share or look at what you type.',
        'There are no ads, no analytics, no trackers and no cookies. No code, fonts or images load from other sites. The photo reader is open source code (Tesseract.js) that is stored with the app and runs on your phone.',
        'The app also keeps a copy of its own files on your phone so it can open with no internet.'
      ] },
      { h: 'Children and families', p: [
        'This app is made for students. It does not ask for an account, and it does not send what you type to us.',
        'The parent switch and the 13 or older box are checks someone taps on this phone. They do not prove who the person is or how old they are.',
        'Parents and guardians can erase everything at any time. Open Settings and tap Erase everything. You can also clear the site data in the browser or delete the app from the home screen.',
        'If you are under 18, please use the app with a parent or guardian\'s OK.'
      ] },
      { h: 'The name field', p: [
        'Your name is optional. The app never asks for your password or payment. If you type a name or nickname, it stays on the phone. The app uses it to say hello on the Today screen, and, if you share your week, to put your first name on that summary.',
        'Tip: you can leave it blank or use a nickname.'
      ] },
      { h: 'Photos', p: [
        'Snap a schedule reads the words in a photo right on your phone. The photo is never uploaded, never sent to us and never saved by the app. Only the items you check and save are kept, like anything else you type.',
        'Import a calendar file reads an .ics file on this phone. The file is not uploaded. Only the events you pick and save are kept.',
        'Saved schedule links stay on this phone. If you tap a link, that website opens and has its own privacy policy. We never see the link.',
        'The app asks for the camera only through your phone\'s normal photo picker. It cannot see your camera or photos any other way.'
      ] },
      { h: 'Calendar files and Google Calendar', p: [
        'Add to my calendar opens Google Calendar with the event filled in, unless you pick Apple Calendar or another app in Settings. We never see it.',
        'The Google Calendar link is optional. If you tap it, Google can receive the title, the day, the start and end time, the subject, the sport, home or away, the location, a short note that it came from Full Score, and the weekly repeat if you add every week. If some days were skipped, those dates may be in the note. Google has its own privacy policy.',
        'Upload week to Google Calendar saves a whole week .ics file on this phone. The file can include classes, tutoring, practices, clubs, Work-Study / Job shifts, games, tests, homework due dates, and study sessions, with reminders. Google Calendar or Apple Calendar sees that file only if you pick it. If you open Google Calendar Import, Google has its own privacy policy. We never see the file.',
        'A copy already in your phone calendar does not change when you edit or delete the plan here. Change that copy in the calendar too.'
      ] },
      { h: 'Share my week with a parent', p: [
        'Share my week writes a short summary on your phone. It leaves the phone only if you choose to share, copy, or text it. The app you send it with then gets the message. We never see it.',
        'Share week image draws a picture of the week on this phone. It leaves the phone only if you share or download it. We never see it.',
        'Share Full Score sends only the public app link and a short description. It does not include your plans, name, or anything you typed. We never see it.',
        'The summary can include your first name if you typed one, plus dates, titles, whether homework is done, the sport, and times. It does not include homework notes, the location field, reviews, or Time Detective cases. Titles and sport names are included as you typed them, so leave private details out of those.'
      ] },
      { h: 'Make it my sport', p: [
        'This stays off until someone turns it on in Settings, and the screen asks the student to say they are 13 or older. Those are checks on this phone. The app cannot verify a parent or an age. Student level, including College, does not skip those checks.',
        'It writes a study question that you can copy. The app never sends it anywhere. It tries to remove common personal details, such as emails, phone numbers, street addresses, school numbers, and some names. It can miss some. Read the question before you copy it, and do not paste a raw schedule.',
        'If you paste it into an AI chatbot like ChatGPT or Gemini, that company gets what you paste. Those services have their own privacy policies, terms and age rules. Follow your school\'s rules about AI.'
      ] },
      { h: 'Backups', p: [
        'The Back up button saves a file on your phone. We never see it. Anyone who gets the file can read it, so treat it like any personal file.',
        'Only restore files you made yourself with this app.'
      ] },
      { h: 'The web host', p: [
        'The web host that delivers the app files may see your device\'s IP address and keep normal web server logs when you open or update the app. Every website works this way. We do not use that to track or identify you.'
      ] },
      { h: 'Links', p: [
        'The link to gusexperience.org leaves the app. So do the optional Google Calendar links, including Google Calendar Import, and the GUS Sunday Huddle link. Those sites have their own policies.'
      ] },
      { h: 'Schools', p: [
        'The app has no school accounts and does not receive student data. If a school wants to use it, the school should contact us through gusexperience.org first. Then we can look at school data privacy rules together, for example New York Education Law 2-d.'
      ] },
      { h: 'Please do not type sensitive information', p: [
        'Do not type passwords, payment card numbers, Social Security numbers or health information into the app.'
      ] },
      { h: 'Changes and questions', p: [
        'If we change this policy, we post the new version in the app with a new date. Questions go through gusexperience.org.'
      ] }
    ]
  },

  terms: {
    title: 'Terms of Use',
    sections: [
      { h: 'What this app is', p: [
        APP_NAME + ' is an educational planning tool from What-A-Rush Media LLC (The GUS Experience). It is free to use while we offer this test build and later releases. There is no paywall, no ads and no in-app purchases. We may change or stop offering the app, as described under Changes.'
      ] },
      { h: 'What it is not', p: [
        'It is not medical, mental health, therapy, diagnosis, training, nutrition, legal or professional advice. It is not tutoring.',
        'We do not promise any grade, eligibility, playing time, scholarship or other result.',
        'Time Detective builds awareness. It is not a test and it is not a diagnosis.'
      ] },
      { h: 'Your schedule is your job', p: [
        'You are responsible for your own schedule, deadlines and school rules. Check with your teachers and coaches.',
        'Reminders come from your own calendar app, after you add a calendar file. Check that they were added. Do not rely on the app or your phone to wake you up or alert you.',
        'Snap a schedule can misread a photo. Check every item before you save it.'
      ] },
      { h: 'Your data', p: [
        'Your data is stored on your device only. You can lose it if you clear browser data, change phones or delete the app. Back up sometimes. We cannot recover it for you.'
      ] },
      { h: 'Study guides and Make it my sport', p: [
        'Study guides are study help, not a replacement for your class. Your teacher\'s notes and rules come first.',
        'Make it my sport only writes a question. Answers from AI chatbots can be wrong. You are responsible for following the rules of any AI service you use and your school\'s rules about AI and honest work.'
      ] },
      { h: 'Use by minors', p: [
        'If you are under 18, you need a parent or guardian\'s OK to use the app.'
      ] },
      { h: 'Acceptable use', p: [
        'Do not copy, resell, rebrand or reverse engineer the first-party app. Do not misuse the brand. Do not try to break or attack the app.',
        'Personal use and classroom or other educational use are allowed. Third-party open-source components listed in the Open source licenses screen and in THIRD-PARTY-NOTICES.txt stay under their own licenses. Those licenses control those components, even when this paragraph talks about the rest of the app.',
        '© 2026 What-A-Rush Media LLC. All rights reserved in the first-party code, branding, mascot, and content. The GUS Experience name and mascot are brand marks of What-A-Rush Media LLC.'
      ] },
      { h: 'No warranty', p: [
        'THE APP IS PROVIDED AS IS AND AS AVAILABLE. WE MAKE NO WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, TO THE FULLEST EXTENT ALLOWED BY LAW. THAT INCLUDES ANY WARRANTY THAT THE APP WILL WORK WITHOUT ERRORS, WITHOUT INTERRUPTION OR FOR ANY PARTICULAR PURPOSE.'
      ] },
      { h: 'Limit of liability', p: [
        'To the fullest extent allowed by law, What-A-Rush Media LLC and its owners, employees and contractors are not liable for indirect, incidental, special, consequential or punitive damages. That includes lost data, lost grades and lost opportunities.',
        'Our total liability for anything related to the app is limited to 0 dollars, since the app is free.',
        'Some places do not allow these limits. If that is where you live, they may not apply to you.'
      ] },
      { h: 'Governing law', p: [
        'New York law applies to these Terms. Disputes go to the courts located in New York State, except where the law says otherwise for consumers.'
      ] },
      { h: 'Changes', p: [
        'We can change or stop the app and these Terms. If you keep using the app after a change, you accept the new Terms.',
        'Contact us only through gusexperience.org.'
      ] }
    ]
  },

  about: {
    title: 'About ' + APP_SHORT_NAME + '™',
    sections: [
      { h: 'Stay safe', p: [ null ] },
      { h: 'What it is for', p: [
        APP_NAME_TM + ' is an educational tool only. It is not therapy, medical care, diagnosis, training or nutrition advice.'
      ] },
      { h: 'Version', p: [ null ] },
      { h: 'Credits', p: [
        APP_CREDIT,
        'Made by Coach Gus Kennedy and The GUS Experience™, an educational brand of What-A-Rush Media LLC.',
        'Full Score and The GUS Experience are trademarks of What-A-Rush Media LLC.',
        'Built with plain HTML, CSS and JavaScript. Nothing loads from other sites.',
        'The photo reader uses Tesseract.js and other open source parts. Open Open source licenses in About or Settings to read the notices on this phone, even with no internet.',
        'Study guides are written for student practice and checked by Coach Gus. Flashcards, quizzes, and readiness scores stay on this phone.'
      ] }
    ]
  }
};

/* Paragraphs that depend on the app name or version are filled in here, when the page opens. */
function legalText(key, sectionIndex, text) {
  if (text) return text;
  if (key === 'about' && sectionIndex === 0) return antiScamLine();
  if (key === 'about' && sectionIndex === 2) return APP_NAME_TM + ' version ' + APP_VERSION + '.';
  return '';
}

function openLegalPage(key) {
  const page = LEGAL_PAGES[key];
  if (!page) return;
  openSheet({
    title: page.title,
    page: true,
    docTitle: page.title + ' | ' + APP_NAME,
    build: function (body) {
      body.appendChild(h('p', { class: 'muted' }, 'Last updated: ' + LEGAL_UPDATED));
      page.sections.forEach(function (sec, i) {
        body.appendChild(h('section', { class: 'legal-sec' },
          h('h2', null, sec.h),
          sec.p.map(function (text) { return h('p', null, legalText(key, i, text)); })));
      });
      if (key === 'about') {
        body.appendChild(h('button', {
          class: 'btn btn-secondary', type: 'button',
          onclick: function () { openLicenses(); }
        }, 'Open source licenses'));
      }
      body.appendChild(h('p', { class: 'legal-sec' }, officialLink('Visit gusexperience.org')));
    }
  });
}

/* Offline license view. The service worker caches THIRD-PARTY-NOTICES.txt with the app. */
function openLicenses() {
  openSheet({
    title: 'Open source licenses',
    page: true,
    docTitle: 'Open source licenses | ' + APP_NAME,
    build: function (body) {
      const status = h('p', { class: 'sheet-text' }, 'Loading the license notices saved with this app.');
      const pre = h('pre', { class: 'license-text', tabindex: '0' });
      body.appendChild(status);
      body.appendChild(pre);
      const show = function (text) {
        status.textContent = 'These notices cover the open source parts bundled with Full Score. First-party code stays under the Full Score LICENSE.';
        pre.textContent = text;
      };
      const fail = function () {
        status.textContent = 'Could not load the license notices. Open THIRD-PARTY-NOTICES.txt from the app folder if you need a copy.';
      };
      if (typeof fetch !== 'function') { fail(); return; }
      fetch('./THIRD-PARTY-NOTICES.txt', { cache: 'force-cache' }).then(function (res) {
        if (!res || !res.ok) throw new Error('missing');
        return res.text();
      }).then(show, fail);
    }
  });
}

/* A small list of the three pages. Opened from the welcome screen and from Settings. */
function legalButtons(afterOpen) {
  return ['privacy', 'terms', 'about'].map(function (key) {
    return h('button', {
      class: 'row legal-row', type: 'button',
      onclick: function () { if (afterOpen) afterOpen(); openLegalPage(key); }
    }, h('span', { class: 'row-title' }, LEGAL_PAGES[key].title), h('span', { class: 'go' }, icon('right')));
  });
}

function openLegalMenu() {
  openSheet({
    title: 'Privacy and Terms',
    build: function (body) {
      body.appendChild(h('p', { class: 'scam-line' }, antiScamLine()));
      body.appendChild(h('div', { class: 'list' }, legalButtons()));
      body.appendChild(h('button', {
        class: 'btn btn-secondary', type: 'button',
        onclick: function () { openLicenses(); }
      }, 'Open source licenses'));
    }
  });
}
