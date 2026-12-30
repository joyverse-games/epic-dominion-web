/* Diagnostic harness. Inert unless the page is opened with ?diag=1.
   It records uncaught errors, unhandled rejections and console.error/warn calls,
   and exposes the count on <html data-diag-errors> so a headless check can read it. */
(function () {
  var qs = new URLSearchParams(location.search);
  if (qs.get('diag') !== '1') return;
  var errs = [];
  var root = document.documentElement;
  function publish() {
    root.setAttribute('data-diag-errors', String(errs.length));
    var n = document.getElementById('__diag');
    if (!n) {
      n = document.createElement('pre');
      n.id = '__diag';
      n.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;margin:0;padding:4px 6px;' +
        'font:10px/1.3 ui-monospace,monospace;color:#7dffb0;background:rgba(0,0,0,.82);white-space:pre-wrap;' +
        'max-height:40%;overflow:auto';
      document.body.appendChild(n);
    }
    n.textContent = 'DIAG errors=' + errs.length + (errs.length ? '\n' + errs.join('\n') : '');
  }
  window.addEventListener('error', function (e) {
    errs.push('error: ' + (e.message || '?') + ' @ ' + (e.filename || '') + ':' + (e.lineno || 0));
    publish();
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    errs.push('rejection: ' + (r && r.message ? r.message : String(r)));
    publish();
  });
  ['error', 'warn'].forEach(function (k) {
    var orig = console[k].bind(console);
    console[k] = function () {
      try {
        errs.push('console.' + k + ': ' + Array.prototype.map.call(arguments, String).join(' '));
      } catch (_) {}
      publish();
      orig.apply(null, arguments);
    };
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', publish);
  else publish();
  setInterval(publish, 700);
})();
