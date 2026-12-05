(function () {
  var root = document.documentElement;
  function isDark() { return root.classList.contains('sw-is-dark'); }
  function sync() {
    document.querySelectorAll('[data-sw-dark-toggle]').forEach(function (b) {
      b.setAttribute('aria-checked', isDark() ? 'true' : 'false');
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-sw-dark-toggle]');
    if (!b) return;
    root.classList.toggle('sw-is-dark');
    try { localStorage.setItem('sw-dark', isDark() ? '1' : '0'); } catch (err) {}
    sync();
    document.dispatchEvent(new CustomEvent('sw:theme'));
  });
  sync();
})();
