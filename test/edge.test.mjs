// Checks store/edge/ against Partner Center's limits, the Chrome listing and
// the package. Run: npm run test:edge   (after a change to store/listing.md's
// description: npm run test:edge -- --write copies it over first)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

process.chdir(new URL('..', import.meta.url).pathname);
const read = (f) => readFileSync(f, 'utf8');
let failed = 0;
const check = (name, ok, note = '') => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !note ? '' : `: ${note}`}`);
  if (!ok) failed++;
};
// The ``` block that follows a heading or a bold label.
const block = (text, label) => {
  const at = text.indexOf(`\n${label}\n`);
  const m = at < 0 ? null : /```\n([\s\S]*?)\n```/.exec(text.slice(at));
  return m ? m[1] : '';
};

// The Edge description is the Chrome one with this one change: Microsoft
// doesn't allow a listing to name another browser.
const CHROME = 'which Chrome may sync to your other computers if Chrome sync is on';
const EDGE = 'which Microsoft Edge may sync to your other computers if its sync is on';
const chromeText = /\*\*Description\*\*\n\n([\s\S]*?)\n\n\*\*Category/.exec(read('store/listing.md'))[1];
const wanted = chromeText.replace(CHROME, EDGE);
if (process.argv.includes('--write')) {
  const old = read('store/edge/listing.md');
  writeFileSync('store/edge/listing.md', old.replace(block(old, '## Description'), () => wanted));
}
const listing = read('store/edge/listing.md');
const privacy = read('store/edge/privacy-answers.md');
const otherBrowser = /\b(chrome|chromium|firefox|safari|opera|brave)\b/i;

console.log('Listing');
const description = block(listing, '## Description');
check('description matches the Chrome one', description === wanted, 'run npm run test:edge -- --write');
check('description is 250 to 10,000 characters', description.length >= 250 && description.length <= 10000, String(description.length));
const terms = block(listing, '## Search terms').split('\n');
check('at most 7 search terms, none twice', terms.length <= 7 && new Set(terms).size === terms.length);
check('search terms: 30 characters each, 21 words in all', terms.every((t) => t && t.length <= 30) && terms.join(' ').split(' ').length <= 21);

console.log('Images');
const size = (f) => { const b = readFileSync(f); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
for (const [f, px] of [['store/edge/logo-300.png', '300x300'], ['store/promo-440x280.png', '440x280'], ['brand/exports/cws-marquee-1400x560.png', '1400x560']]) check(`${f} is ${px}`, size(f) === px, size(f));

console.log('The Chrome package, as it is');
execFileSync('scripts/package.sh');
const zip = `dist/search-grid-${JSON.parse(read('manifest.json')).version}.zip`;
const inZip = (f) => execFileSync('unzip', ['-p', zip, f], { encoding: 'utf8' });
const m = JSON.parse(inZip('manifest.json'));
check('no update_url in the manifest', !('update_url' in m));
check('name and descriptions name no other browser', ![m.name, m.short_name, m.description, m.action.default_title].some((t) => otherBrowser.test(t)));
// Only the extension APIs it uses may carry the word; comments don't count. chrome.tabs is
// the popup asking the open page a question, which needs no permission.
const code = ['background.js', 'content.js', 'popup.js', 'popup.html', 'grid.css'].map(inZip).join('\n');
check('no other browser in its files', !otherBrowser.test(code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\bchrome\.(storage|runtime|tabs)\b/g, '')));
check('uses no extension API but storage, runtime and tabs', [...code.matchAll(/\bchrome\.(\w+)/g)].every(([, api]) => ['storage', 'runtime', 'tabs'].includes(api)));
const PAGES = 'https://owensappliedthinking.com/tools/search-grid/';
check('removing it opens the goodbye page, with nothing added to the address', inZip('background.js').includes(`setUninstallURL('${PAGES}goodbye/')`));
check('the popup links the feedback page, in a new tab', inZip('popup.html').includes(`href="${PAGES}feedback/" target="_blank" rel="noopener">Send feedback</a>`));
check('asks for no permission but storage', JSON.stringify(m.permissions) === '["storage"]' && !m.host_permissions && !m.optional_permissions);
check('makes no network request', !/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|importScripts|\beval\(|new Function/.test(code));

console.log('Privacy answers');
const asked = [...(m.permissions || []), ...(m.host_permissions || []), ...m.content_scripts.flatMap((c) => c.matches)];
const answered = [...privacy.matchAll(/^### (.+)$/gm)].map(([, p]) => p);
check('one answer for each permission, and no more', asked.sort().join() === answered.sort().join(), `asked ${asked}, answered ${answered}`);
check('every answer has text', answered.every((p) => block(privacy, `### ${p}`)));
const pasted = [...`${listing}\n${privacy}\n${read('store/edge/checklist.md')}`.matchAll(/```\n([\s\S]*?)\n```/g)].map(([, t]) => t);
check('nothing to paste names another browser', !pasted.some((t) => otherBrowser.test(t)));

console.log(failed ? `\n${failed} failed.` : '\nAll passed.');
process.exit(failed ? 1 : 0);
