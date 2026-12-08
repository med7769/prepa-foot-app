// Runs in <head>, before the page is drawn: applies the last theme and language
// used, so a light theme does not flash dark at startup. js/theme.js and
// js/i18n.js keep these copies up to date.
(function () {
  try {
    var root = document.documentElement;
    var lang = localStorage.getItem('foot-app-lang');
    if (lang) root.lang = lang;
    var saved = JSON.parse(localStorage.getItem('foot-app-theme') || 'null');
    if (!saved || !saved.vars) return;
    root.dataset.mode = saved.mode;
    root.style.colorScheme = saved.mode;
    for (var name in saved.vars) root.style.setProperty(name, saved.vars[name]);
  } catch (e) { /* keep the default dark theme */ }
}());
