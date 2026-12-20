// One-off test: does the Fantastic.jobs Workday actor return complete, usable data for our blocked companies?
const TOKEN = process.env.APIFY_TOKEN;
if (!TOKEN) { console.error('APIFY_TOKEN secret is not set yet — add it under Settings > Secrets and variables > Actions, then re-run this workflow.'); process.exit(1); }
const ACTOR = 'fantastic-jobs~workday-jobs-api';
const TESTS = [
  { org: 'AstraZeneca', max: 1000 },
  { org: 'Sanofi', max: 1000 },
  { org: 'Regeneron', max: 1000 },
];
(async () => {
  // Look up the actor's real input field names (so we don't guess the limit parameter)
  try {
    const r = await fetch(`https://api.apify.com/v2/acts/${ACTOR}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    const a = (await r.json()).data || {};
    const tag = a.taggedBuilds && (a.taggedBuilds.latest || {}).buildId;
    const br = await fetch(`https://api.apify.com/v2/actor-builds/${tag}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    const b = (await br.json()).data || {};
    const props = (b.actorDefinition && b.actorDefinition.input && b.actorDefinition.input.properties) || {};
    console.log('INPUT FIELDS:', Object.keys(props).join(', '));
    for (const k of Object.keys(props)) if (/max|limit|count|items|jobs/i.test(k)) console.log(' ', k, JSON.stringify({ type: props[k].type, default: props[k].default, minimum: props[k].minimum, maximum: props[k].maximum, title: props[k].title }));
  } catch (e) { console.log('schema lookup failed:', e.message); }
  for (const t of TESTS) {
    console.log(`\n=== ${t.org} (maxJobs ${t.max}) ===`);
    const url = `https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items?timeout=280&memory=512`;
    const t0 = Date.now();
    let res;
    try {
      res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify({ organizationSearch: [t.org], maxJobs: t.max }) });
    } catch (e) { console.log('request error:', e.message); continue; }
    const txt = await res.text();
    if (!res.ok) { console.log(`HTTP ${res.status}:`, txt.slice(0, 400)); continue; }
    let jobs; try { jobs = JSON.parse(txt); } catch (e) { console.log('bad JSON:', txt.slice(0, 200)); continue; }
    const secs = Math.round((Date.now() - t0) / 1000);
    const byOrg = {}; jobs.forEach(j => byOrg[j.organization] = (byOrg[j.organization] || 0) + 1);
    const has = f => jobs.filter(j => j[f] && (!Array.isArray(j[f]) || j[f].length)).length;
    const dates = jobs.map(j => j.date_posted).filter(Boolean).sort();
    console.log(`jobs returned: ${jobs.length} in ${secs}s`);
    console.log('by organization:', JSON.stringify(byOrg));
    console.log(`has title ${has('title')}, url ${has('url')}, date_posted ${has('date_posted')}, locations_normalized ${has('locations_normalized')}`);
    console.log(`date_posted range: ${dates[0]} → ${dates[dates.length - 1]}`);
    console.log('sample:', JSON.stringify(jobs.slice(0, 3).map(j => ({ title: j.title, org: j.organization, url: j.url, posted: j.date_posted, loc: j.locations_normalized, modified: j.date_modified })), null, 1));
    console.log(`(hit the ${t.max} cap: ${jobs.length >= t.max ? 'YES — company may have more' : 'no — this is the full list in their database'})`);
  }
})();
