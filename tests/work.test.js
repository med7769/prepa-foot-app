// Work schedule import. Example data only, not a real schedule.
process.env.TZ = 'Europe/Paris';

const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { readFileSync } = await import('node:fs');
const { parseICS } = await import('../js/work-ics.js');
const { planWeek } = await import('../js/planner.js');

const defaults = JSON.parse(readFileSync(new URL('../data/defaults.json', import.meta.url)));
const WEEK = '2026-12-07';

const SAMPLE = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'DTSTART:20261209T130000Z',
  'DTEND:20261209T193000Z',
  'SUMMARY:Shift',
  'LOCATION:Magasin\\, exemple',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;TZID=Europe/Paris:20261212T140000',
  'DTEND;TZID=Europe/Paris:20261212T2',
  ' 03000',
  'SUMMARY:Shift',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART:20261213T050000Z',
  'DTEND:20261213T120000Z',
  'STATUS:CANCELLED',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

test('reads shifts in local time, handles folded lines and skips cancelled ones', () => {
  const shifts = parseICS(SAMPLE);
  assert.equal(shifts.length, 2);
  assert.deepEqual(shifts[0], { date: '2026-12-09', start: '14:00', end: '20:30', title: 'Shift', location: 'Magasin, exemple' });
  assert.equal(shifts[1].date, '2026-12-12');
  assert.equal(shifts[1].end, '20:30');
});

test('shifts tick "Taff", pick the work transport and warn about a clash with a match', () => {
  const data = structuredClone({ ...defaults, weeks: {}, work: { shifts: parseICS(SAMPLE) } });
  const days = planWeek(WEEK, data);
  const wed = days[2];
  const sat = days[5];
  assert.equal(wed.work, true);
  assert.equal(wed.transport.home, '13:00'); // "Voiture (taff l'après-midi)"
  assert.equal(days[0].work, false);
  assert.ok(sat.warnings.some((w) => w.includes('Match U20')));
});

test('the "Taff" switch still wins over the imported schedule', () => {
  const data = structuredClone({
    ...defaults, weeks: { [WEEK]: { work: { wed: false } } }, work: { shifts: parseICS(SAMPLE) },
  });
  assert.equal(planWeek(WEEK, data)[2].work, false);
});
