// Appearance: dark or light mode (or follow the phone), and a background colour
// for each mode. Saved in settings.theme, so it follows the account to every device.
// The text colours of each mode are in style.css ([data-mode="light"]); here we
// only set the four background shades.

export const MODES = [['sombre', 'Sombre'], ['clair', 'Clair'], ['auto', 'Comme le téléphone']];

// bg = page, surface = blocks, surface2 = buttons and fields, line = separators.
export const BACKGROUNDS = {
  sombre: {
    'vert-nuit': { label: 'Vert nuit', bg: '#0e1411', surface: '#17201b', surface2: '#202c25', line: '#2c3a32' },
    'bleu-nuit': { label: 'Bleu nuit', bg: '#0d1320', surface: '#151d2c', surface2: '#1e2838', line: '#2a3648' },
    anthracite: { label: 'Anthracite', bg: '#1b1d21', surface: '#24272c', surface2: '#2e3238', line: '#3a3f46' },
    noir: { label: 'Noir', bg: '#000000', surface: '#121212', surface2: '#1d1d1d', line: '#2a2a2a' },
  },
  clair: {
    blanc: { label: 'Blanc', bg: '#ffffff', surface: '#f1f4f2', surface2: '#e4eae6', line: '#d1dad4' },
    gris: { label: 'Gris clair', bg: '#eceff1', surface: '#ffffff', surface2: '#dfe4e8', line: '#cbd2d8' },
    'vert-pale': { label: 'Vert pâle', bg: '#e8f2ea', surface: '#ffffff', surface2: '#d8e9dc', line: '#c1d6c7' },
    'bleu-pale': { label: 'Bleu pâle', bg: '#e7eef7', surface: '#ffffff', surface2: '#d7e3f1', line: '#bfcfe4' },
  },
};

export const DEFAULT_THEME = { mode: 'sombre', sombre: 'vert-nuit', clair: 'blanc' };

const prefersLight = matchMedia('(prefers-color-scheme: light)');

/** "auto" becomes "sombre" or "clair" depending on the phone's setting. */
export function resolvedMode(theme) {
  if (theme.mode === 'auto') return prefersLight.matches ? 'clair' : 'sombre';
  return theme.mode === 'clair' ? 'clair' : 'sombre';
}

export function applyTheme(settingsTheme) {
  const theme = { ...DEFAULT_THEME, ...settingsTheme };
  const mode = resolvedMode(theme);
  const palette = BACKGROUNDS[mode][theme[mode]] || Object.values(BACKGROUNDS[mode])[0];
  const root = document.documentElement;
  root.dataset.mode = mode === 'clair' ? 'light' : 'dark';
  root.style.colorScheme = mode === 'clair' ? 'light' : 'dark';
  root.style.setProperty('--bg', palette.bg);
  root.style.setProperty('--surface', palette.surface);
  root.style.setProperty('--surface-2', palette.surface2);
  root.style.setProperty('--line', palette.line);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.bg);
  // Copy for js/theme-boot.js, which applies it before the page shows (no flash).
  localStorage.setItem('foot-app-theme', JSON.stringify({ mode: root.dataset.mode, palette }));
}

/** In "auto" mode, follow the phone when it switches between day and night. */
export function watchSystemTheme(getTheme) {
  prefersLight.addEventListener('change', () => {
    if ((getTheme() || DEFAULT_THEME).mode === 'auto') applyTheme(getTheme());
  });
}
