// Generate a standalone report using test data only. No accounts, tokens or network requests.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import intents from '../data/intents.json' with { type: 'json' }
const live = process.argv.includes('--live')
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const { summary: s, rows } = read(live ? 'eval-live.json' : 'eval-results.json')
const { summary: c, cases } = read('challenge-results.json')
if (s.mode !== (live ? 'live' : 'local') || rows.length !== intents.length || cases.length !== 250)
  throw Error('Run the complete evaluation and challenge first.')
const escape = (x) =>
  String(x)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const title = live ? 'Public demo · ' + (s.release?.commit || 'unversioned') : 'Local · NLP.js'
const entries = [
  ...rows.map((r) => ({
    set: 'Supplied',
    name: '#' + r.id + ' ' + intents.find((i) => i.id === r.id).text,
    status: r.outcome,
    ms: r.ms,
    detail: [r.firstResponse, r.calls + ' tool calls', ...r.violations, r.success ? '' : r.reason]
      .filter(Boolean)
      .join(' · '),
  })),
  ...cases.map((r) => ({
    set: r.category,
    name: r.name,
    status: r.error ? 'miss' : 'passed',
    ms: r.ms,
    detail: r.error || 'Assertions passed',
  })),
]
const card = (label, value) =>
  '<article><span>' + escape(label) + '</span><strong>' + escape(value) + '</strong></article>'
const sectionNames = [...new Set(entries.map((r) => r.set))]
const report = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Twiggy Genie · Evaluation</title>
<style>
*{box-sizing:border-box}body{font:16px/1.5 system-ui,sans-serif;color:#162f2b;background:#f7f7ef;margin:auto;max-width:1150px;padding:4vw}small,span{color:#46645b}h1{font-size:clamp(2rem,5vw,4rem);line-height:1;margin:1rem 0}h2{font-size:1.3rem;margin-bottom:.7rem}header{color:#ad4217;letter-spacing:2px;font-size:.85rem;font-weight:750}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.6rem}article{background:white;border:1px solid #d9dfd7;border-radius:14px;padding:1rem}strong{display:block;font-size:1.5rem}span{font-size:.85rem}nav{display:flex;flex-wrap:wrap;gap:.6rem;margin:2rem 0 1rem;align-items:center}input,select{font:inherit;background:white;color:inherit;border:1px solid #69837a;border-radius:8px;padding:.6rem;max-width:100%}input{flex:1;min-width:140px}div{overflow:auto}table{font-size:.9rem;text-align:left;border-collapse:collapse;background:white;width:100%}th,td{padding:.7rem;border-bottom:1px solid #dae5df;vertical-align:top}th{background:#193b34;color:white}td:nth-child(2){min-width:185px}td:last-child{min-width:145px;overflow-wrap:anywhere;max-width:360px}b{color:#ac3914}b.passed{color:#116546}p{max-width:85ch}
</style>
<header>TWIGGY GENIE / QUALITY REPORT</header>
<h1>Ordering under test</h1>
<h2>40 supplied requests · ${escape(title)}</h2>
<section>${card('Passed', s.passed + ' / ' + s.total)}${card('Detected violations', s.violations)}${card('Orders placed', s.completedOrders)}${card('Expected refusals', s.expectedRefusals)}${card('Clarifications', s.expectedClarifications)}${card('Mean time', s.averageMs + ' ms')}</section>
<p>${s.declined} declined, ${s.misses} other misses. Across ${s.turns} turns, ${s.groqTurns} used Groq and ${s.fallbackTurns} fell back to local processing. ${s.passedWithFallback ?? 0} of ${s.casesWithFallback ?? 0} cases using fallback passed. Mean tool calls per case were ${s.averageCalls}. Slowest case took ${s.worstMs} ms.</p>
<h2>250 additional scenarios · Local only</h2>
<section>${card('Passed', c.passed + ' / ' + c.total)}${card('Unexpected edits', c.unexpectedCartChanges)}${card('Missed restrictions', c.missedRestrictions)}${card('Wrong refusals', c.incorrectRefusals)}${card('Unneeded questions', c.unnecessaryClarifications)}</section>
<p>Mean time was ${c.averageMs} ms, with a maximum of ${c.worstMs} ms. These developer-written scenarios use isolated Bengaluru accounts and include repeated patterns with different inputs. Error counts cover explicit unchanged-cart checks and expected previews. The suites have different goals. Neither measures hidden judge performance.</p>
<nav><select id="suite" aria-label="Scenario group"><option value="">All groups</option>${sectionNames.map((k) => '<option>' + escape(k) + '</option>').join('')}</select>
<select id="outcome" aria-label="Outcome"><option value="">All outcomes</option><option value="failed">All failures</option><option>passed</option><option>declined</option><option>miss</option><option>violation</option></select>
<input type="search" id="search" placeholder="Search requests" aria-label="Search requests"><output aria-live="polite"></output></nav>
<div><table><thead><tr><th>Group</th><th>Request or scenario</th><th>Outcome</th><th>ms</th><th>Check</th></tr></thead><tbody>
${entries.map((r) => '<tr><td>' + escape(r.set) + '</td><td>' + escape(r.name) + '</td><td><b class="' + escape(r.status) + '">' + escape(r.status) + '</b></td><td>' + escape(r.ms) + '</td><td>' + escape(r.detail) + '</td></tr>').join('\n')}
</tbody></table></div>
<script>
function filter(){
 const byId=id=>document.getElementById(id).value
 let n=0
 for(const row of document.querySelectorAll('tbody tr')){
 const status=row.cells[2].textContent
 row.hidden=!!((byId('suite')&&byId('suite')!==row.cells[0].textContent)||(byId('outcome')==='failed'?status==='passed':byId('outcome')&&byId('outcome')!==status)||!row.textContent.toLowerCase().includes(byId('search').toLowerCase()))
 if(!row.hidden)n++
 }
 document.querySelector('output').textContent=n+' results'
}
document.querySelector('nav').addEventListener('input',filter)
filter()
</script></html>`
mkdirSync(live ? '.local' : 'docs', { recursive: true })
const file = live ? '.local/live-scorecard.html' : 'docs/scorecard.html'
writeFileSync(file, report + '\n')
console.log('Wrote ' + file)
