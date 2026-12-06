'use strict';
/* Frame guard. Runs first. If another site puts this page in a frame, hide the app and
   point to the official site. This covers hosts that cannot send frame-ancestors headers. */

(function () {
  let framed = false;
  try { framed = window.top !== window.self; } catch (err) { framed = true; }
  if (!framed) return;

  window.GUS_FRAMED = true;
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  if (app) app.hidden = true;
  if (toastEl) toastEl.hidden = true;

  const box = document.createElement('main');
  box.className = 'framed';
  const msg = document.createElement('p');
  msg.textContent = 'For your safety, this page does not run inside another site. Please open the official site.';
  const link = document.createElement('a');
  link.href = 'https://gusexperience.org';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'gusexperience.org';
  box.appendChild(msg);
  box.appendChild(link);
  document.body.appendChild(box);
})();
