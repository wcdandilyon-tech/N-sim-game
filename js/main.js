/* N-Sim — boot. */
(function (NS) {
  'use strict';
  function boot() {
    try {
      NS.UI.init();
    } catch (err) {
      console.error(err);
      document.body.insertAdjacentHTML('afterbegin', `<p style="padding:1em;color:#ff6b6b">N-Sim failed to start: ${NS.U ? NS.U.esc(err.message) : err.message}</p>`);
    }
    // Cache files for offline play when served over http(s). (Not available from file://, where everything is local anyway.)
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && window.NSIM_ENV !== 'artifact') {
      navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker not registered:', e));
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.NS);
