// One-time pull: full job lists for companies Workday blocks us from, via the Fantastic.jobs Workday actor on Apify.
// Writes public/jobs-apify.json. The nightly baseline never touches that file.
const fs = require('fs'), path = require('path');
const TOKEN = process.env.APIFY_TOKEN;
if (!TOKEN) { console.error('APIFY_TOKEN secret is not set'); process.exit(1); }
const OUT = path.join(__dirname, '..', 'public', 'jobs-apify.json');
const ACTOR = 'fantastic-jobs~workday-jobs-api';
const LIMIT = 3000;                 // full pull for FULL_PULL companies (actor max is 5000)
const SAMPLE_LIMIT = 200;           // coverage check for everyone else (actor minimum is 200, so 150 isn't allowed)
const FULL_PULL = new Set(['AstraZeneca','Sanofi','Novartis']);
const TOTAL_CAP = 25000;            // hard stop on total jobs pulled (cost guard: ~ $30)
// name on bioboard → search term, and a filter so we only keep that company's own postings
const TARGETS = [
  ['AstraZeneca','AstraZeneca',/astrazeneca/i], ['Sanofi','Sanofi',/sanofi/i], ['BMS','Bristol Myers Squibb',/bristol/i],
  ['Takeda','Takeda',/takeda/i], ['Regeneron','Regeneron',/regeneron/i], ['Alnylam','Alnylam',/alnylam/i],
  ['Argenx','argenx',/argenx/i], ['Ultragenyx','Ultragenyx',/ultragenyx/i], ['Insmed','Insmed',/insmed/i],
  ['Genmab','Genmab',/genmab/i], ['Lonza','Lonza',/lonza/i], ['Novartis','Novartis',/novartis/i],
  ['Roche','Roche',/roche/i], ['Biogen','Biogen',/biogen/i], ['Amgen','Amgen',/amgen/i], ['Eli Lilly','Eli Lilly',/lilly/i],
];
function locFromPath(u) {                       // same logic as the nightly baseline
  const m = (u || '').match(/\/job\/([^\/]+)\//); if (!m) return '';
  const slug = m[1]; if (/multiple|various|global|worldwide/i.test(slug)) return '';
  if (slug.includes('---')) return slug.split('---').map(s => s.replace(/-/g, ' ')).join(', ');
  return slug.replace(/--/g, ', ').replace(/-/g, ' ');
}
function postedText(iso, now) {                 // same wording Workday uses, so the page's date logic keeps working
  if (!iso) return '';
  const d = Math.floor((now - Date.parse(iso)) / 86400000);
  if (isNaN(d)) return '';
  if (d <= 0) return 'Posted Today'; if (d === 1) return 'Posted Yesterday';
  return d > 30 ? 'Posted 30+ Days Ago' : `Posted ${d} Days Ago`;
}
(async () => {
  const now = Date.now(), today = new Date().toISOString().slice(0, 10);
  const jobs = [], companies = {}; let total = 0;
  for (const [name, term, rx] of TARGETS) {
    const LIM = FULL_PULL.has(name) ? LIMIT : SAMPLE_LIMIT;
    if (total >= TOTAL_CAP) { console.log(`[${name}] skipped — total cap reached`); continue; }
    const r = await fetch(`https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items?timeout=290&memory=1024`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ organizationSearch: [term], limit: LIM }) });
    if (!r.ok) { console.log(`[${name}] HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`); continue; }
    const raw = await r.json(); total += raw.length;
    const seen = new Set(); let kept = 0, other = {};
    for (const j of raw) {
      if (!rx.test(j.organization || '')) { other[j.organization] = (other[j.organization] || 0) + 1; continue; }
      if (!j.url || seen.has(j.url) || !/myworkdayjobs\.com|myworkdaysite\.com/.test(j.url)) continue;
      seen.add(j.url);
      const p = j.url.replace(/^https?:\/\/[^\/]+/, '');
      jobs.push({ id: `${name}__${p.replace(/\//g, '_')}`, company: name, title: j.title || '', dept: '', location: locFromPath(j.url) || (j.locations_normalized || [])[0] || '', posted: postedText(j.date_posted, now), url: j.url });
      kept++;
    }
    companies[name] = { count: kept, retrievedAt: today, source: 'apify', hitLimit: raw.length >= LIM };
    console.log(`[${name}] returned ${raw.length}, kept ${kept}${raw.length >= LIM ? '  ⚠ HIT LIMIT' : ''}${Object.keys(other).length ? '  dropped other orgs: ' + JSON.stringify(other) : ''}`);
  }
  fs.writeFileSync(OUT, JSON.stringify({ pulledAt: new Date().toISOString(), companies, jobs }), 'utf8');
  console.log(`\n✓ ${jobs.length} jobs from ${Object.keys(companies).length} companies written to ${OUT}  (pulled ${total} records ≈ $${(total * 0.0012).toFixed(2)})`);
})();
