// Minimal line chart drawn as an SVG string: no library to download,
// and it works offline. Points are { date: "YYYY-MM-DD", value: number }.

import { parseISO, fmtShort } from './dates.js';
import { t } from './i18n.js';

const W = 320;
const H = 150;
const PAD = { top: 10, right: 10, bottom: 22, left: 34 };

export function lineChart(points, { min, max, band, unit = '' } = {}) {
  if (points.length === 0) return `<p class="muted">${t('Pas encore de données.')}</p>`;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const values = sorted.map((p) => p.value);
  const lo = min ?? Math.floor(Math.min(...values, ...(band || [])) - 1);
  const hi = max ?? Math.ceil(Math.max(...values, ...(band || [])) + 1);
  const t0 = parseISO(sorted[0].date).getTime();
  const t1 = parseISO(sorted.at(-1).date).getTime();

  const x = (date) => {
    if (t1 === t0) return PAD.left + (W - PAD.left - PAD.right) / 2;
    return PAD.left + ((parseISO(date).getTime() - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
  };
  const y = (v) => PAD.top + (1 - (v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);

  const bandRect = band
    ? `<rect class="chart-band" x="${PAD.left}" width="${W - PAD.left - PAD.right}"
        y="${y(band[1])}" height="${y(band[0]) - y(band[1])}"/>` : '';
  const line = sorted.map((p) => `${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');

  return `
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Graphique">
      ${bandRect}
      <line class="chart-axis" x1="${PAD.left}" x2="${W - PAD.right}" y1="${H - PAD.bottom}" y2="${H - PAD.bottom}"/>
      <text class="chart-label" x="${PAD.left - 6}" y="${y(hi) + 4}" text-anchor="end">${hi}${unit}</text>
      <text class="chart-label" x="${PAD.left - 6}" y="${y(lo)}" text-anchor="end">${lo}${unit}</text>
      <text class="chart-label" x="${PAD.left}" y="${H - 6}">${fmtShort(sorted[0].date)}</text>
      <text class="chart-label" x="${W - PAD.right}" y="${H - 6}" text-anchor="end">${fmtShort(sorted.at(-1).date)}</text>
      <polyline class="chart-line" points="${line}"/>
      ${sorted.map((p) => `<circle class="chart-dot" cx="${x(p.date).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3.5"/>`).join('')}
    </svg>`;
}
