// Appearance: dark or light mode (or follow the phone), and a colour theme for
// each mode: the page background and the colour of the buttons go together.
// Saved in settings.theme, so it follows the account to every device.
// The text colours of each mode are in style.css ([data-mode="light"]); here we
// set the background shades and the button colour.


export const MODES = [['sombre', 'Sombre'], ['clair', 'Clair'], ['auto', 'Comme le téléphone']];

// bg = page, surface = blocks, surface2 = secondary buttons and fields, line = separators,
// accent = main buttons and badges, accentText = text on them,
// accentInk = accent used as text or line on the background (kept readable).
export const BACKGROUNDS = {
  sombre: {
    'vert-nuit': { label: 'Vert nuit', bg: '#0e1411', surface: '#17201b', surface2: '#202c25', line: '#2c3a32',
      accent: '#c8ee4c', accentText: '#15200b', accentInk: '#c8ee4c' },
    'bleu-nuit': { label: 'Bleu nuit', bg: '#0d1320', surface: '#151d2c', surface2: '#1e2838', line: '#2a3648',
      accent: '#5cc8ff', accentText: '#04263a', accentInk: '#7fd3ff' },
    anthracite: { label: 'Anthracite', bg: '#1b1d21', surface: '#24272c', surface2: '#2e3238', line: '#3a3f46',
      accent: '#ff9f43', accentText: '#2a1400', accentInk: '#ffb36b' },
    noir: { label: 'Noir', bg: '#000000', surface: '#121212', surface2: '#1d1d1d', line: '#2a2a2a',
      accent: '#ffcc33', accentText: '#2a2000', accentInk: '#ffd45c' },
  },
  clair: {
    blanc: { label: 'Blanc', bg: '#ffffff', surface: '#f1f4f2', surface2: '#e4eae6', line: '#d1dad4',
      accent: '#128a72', accentText: '#ffffff', accentInk: '#0f7461' },
    gris: { label: 'Gris clair', bg: '#eceff1', surface: '#ffffff', surface2: '#dfe4e8', line: '#cbd2d8',
      accent: '#2f6fd6', accentText: '#ffffff', accentInk: '#2a5fb8' },
    'vert-pale': { label: 'Vert pâle', bg: '#e8f2ea', surface: '#ffffff', surface2: '#d8e9dc', line: '#c1d6c7',
      accent: '#c8ee4c', accentText: '#15200b', accentInk: '#4a6a00' },
    'bleu-pale': { label: 'Bleu pâle', bg: '#e7eef7', surface: '#ffffff', surface2: '#d7e3f1', line: '#bfcfe4',
      accent: '#2347a8', accentText: '#ffffff', accentInk: '#2347a8' },
  },
};

export const DEFAULT_THEME = { mode: 'sombre', sombre: 'vert-nuit', clair: 'blanc' };

// CSS variable for each palette entry.
const VARS = { bg: '--bg', surface: '--surface', surface2: '--surface-2', line: '--line',
  accent: '--accent', accentText: '--accent-text', accentInk: '--accent-ink' };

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
  const vars = {};
  for (const [key, name] of Object.entries(VARS)) {
    root.style.setProperty(name, palette[key]);
    vars[name] = palette[key];
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.bg);
  // Copy for js/theme-boot.js, which applies it before the page shows (no flash).
  localStorage.setItem('foot-app-theme', JSON.stringify({ mode: root.dataset.mode, vars }));
}

/** In "auto" mode, follow the phone when it switches between day and night. */
export function watchSystemTheme(getTheme) {
  prefersLight.addEventListener('change', () => {
    if ((getTheme() || DEFAULT_THEME).mode === 'auto') applyTheme(getTheme());
  });
}
