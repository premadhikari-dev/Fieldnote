// Run with node tools/audit-planner.mjs from the project root.
// Executes the trusted local planner's inline JavaScript. Never use on third-party HTML.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const filename = new URL('../GMB-Post-Planner_Winter-2026-27.html', import.meta.url);
const html = readFileSync(filename, 'utf8');
const start = html.indexOf('<script>');
const stop = html.indexOf('if (document.readyState', start);
assert(start >= 0 && stop > start, 'Planner script layout changed. Update the audit loader.');
const source = html.slice(start + '<script>'.length, stop);
const storage = new Map();
const context = {
  URL,
  localStorage: {
    setItem: (key, value) => storage.set(key, value),
    getItem: key => storage.get(key) ?? null,
    removeItem: key => storage.delete(key)
  }
};
// Skip browser initialization. Use the existing functions and an empty in-memory store.
const planner = runInNewContext(source + `
  return { makeStarterPlan, generateNewPlan, renewCurrentPlan, extractTrustSignals,
           store, PROFILE_ORDER, LIBRARY };
})();`, context, { timeout: 3000, filename: 'planner-inline.js' });

const starter = planner.makeStarterPlan();
const profiles = planner.PROFILE_ORDER;
const blueprintCount = Object.values(planner.LIBRARY).reduce((total, library) =>
  total + library.generic.length + Object.values(library.seasonal).flat().length, 0);
const generate = month => planner.generateNewPlan(month, new Set(), starter);
const months = Array.from({ length: 12 }, (_, index) => '2027-' + String(index + 1).padStart(2, '0'));
const plans = months.map(generate);
const rows = plans.flatMap(plan => plan.posts);
assert.equal(starter.posts.length, 48);
for (const plan of plans) {
  assert.equal(new Set(plan.posts.map(row => row.id)).size, plan.posts.length);
  for (const profile of profiles) {
    assert.equal(plan.posts.filter(row => row.profileId === profile).length, 8);
  }
  assert.deepEqual(generate(plan.monthKey).posts, plan.posts);
}
console.log('Starter briefs:', starter.posts.length, 'Profiles:', profiles.length,
  'Library entries:', blueprintCount, '2027 briefs:', rows.length);

function repeats(profile, field) {
  return plans.slice(1).reduce((count, current, i) => {
    const previous = new Set(plans[i].posts.filter(row => row.profileId === profile).map(row => row[field]));
    return count + current.posts.filter(row => row.profileId === profile && previous.has(row[field])).length;
  }, 0);
}
const results = profiles.map(profile => {
  const ownRows = rows.filter(row => row.profileId === profile);
  return {
    profile, annualBriefs: ownRows.length,
    uniqueTitles: new Set(ownRows.map(row => row.title)).size,
    comparisons: ownRows.length - plans[0].posts.filter(row => row.profileId === profile).length,
    repeatedTitle: repeats(profile, 'title'),
    repeatedBlueprint: repeats(profile, 'blueprintKey')
  };
});
console.table(results);
for (const field of ['comparisons', 'repeatedTitle', 'repeatedBlueprint']) {
  console.log(field, results.reduce((total, row) => total + row[field], 0));
}
console.log('Outside intended month:', plans.flatMap(plan =>
  plan.posts.filter(row => !row.date.startsWith(plan.monthKey)).map(row => [plan.monthKey, row.date, row.profileId])));

const sample = 'We do not provide financing. Our website is online 24/7.';
console.log('Extracted claims for', JSON.stringify(sample), planner.extractTrustSignals(sample, {}));
const id = 'site_example';
planner.store.profiles[id] = {
  tableName: 'Example Heating', city: 'Pittsburgh', industry: 'hvac',
  analysis: { url: 'https://example.org/', services: [
    { name: 'Furnace repair', url: 'https://example.org/furnace-repair' }
  ] }
};
const site = planner.generateNewPlan(months[0], new Set(), starter, [id]);
planner.store.plans[site.id] = site;
planner.store.currentPlanId = site.id;
const original = new Set(site.posts.map(row => row.title));
console.log('Promotion candidates with no supplied offer:', site.posts.filter(row => row.variation === 'Sale').map(row => row.title));
const renewed = planner.renewCurrentPlan();
console.log('Site renewal:', renewed.refreshed, 'refreshed,',
  renewed.plan.posts.filter(row => original.has(row.title)).length, 'titles reused');

// Warm generator only. Excludes UI rendering, persistence, network and AI.
const times = Array.from({ length: 120 }, (_, index) => {
  const before = performance.now();
  generate(months[index % months.length]);
  return performance.now() - before;
}).sort((a, b) => a - b);
console.log('Milliseconds per 48-brief plan (120 warm runs):',
  'median', ((times[59] + times[60]) / 2).toFixed(2), 'p95', times[113].toFixed(2));
