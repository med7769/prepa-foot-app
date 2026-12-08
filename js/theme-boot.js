// Runs in <head>, before the page is drawn: applies the last theme used, so a
// light theme does not flash dark at startup. js/theme.js keeps this copy up to date.
(function () {
  try {
    var saved = JSON.parse(localStorage.getItem('foot-app-theme') || 'null');
    if (!saved) return;
    var root = document.documentElement;
    root.dataset.mode = saved.mode;
    root.style.colorScheme = saved.mode;
    root.style.setProperty('--bg', saved.palette.bg);
    root.style.setProperty('--surface', saved.palette.surface);
    root.style.setProperty('--surface-2', saved.palette.surface2);
    root.style.setProperty('--line', saved.palette.line);
  } catch (e) { /* keep the default dark theme */ }
}());
