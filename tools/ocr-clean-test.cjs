// node tools/ocr-clean-test.cjs : the OCR text the AI reads must not carry line-break hyphens or footnote junk.
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
const src = fs.readFileSync(path.join(__dirname, '..', 'template', 'template.html'), 'utf8');
const a = src.indexOf('const aiCleanOcr='), b = src.indexOf('const aiPageText=', a);
assert.ok(a > 0 && b > a, 'aiCleanOcr is in the template');
const aiCleanOcr = new Function(src.slice(a, b) + ';return aiCleanOcr')();
const flat = t => aiCleanOcr(t).replace(/\s+/g, ' ');

// The sentence the AI called garbled (Aspinall 2019, p. 4): a word split at the line end, and a footnote number read as '* or '°.
assert.equal(flat("democracy was becoming con-\nsolidated in the 2000s,'* most scholars have emphasized the country’s democratic weak-\nnesses, and sources of continuity with the predecessor authoritarian regime.'* There is a"),
  "democracy was becoming consolidated in the 2000s, most scholars have emphasized the country’s democratic weaknesses, and sources of continuity with the predecessor authoritarian regime. There is a");
assert.equal(flat("institutions.'° A particularly influential"), "institutions. A particularly influential", "a degree sign after punctuation is junk");
assert.equal(flat("elites.\" *\nNext"), "elites.\" *\nNext".replace(/\s+/g, ' '), "a lone asterisk after a closing quote is left alone");

// Real text must survive.
for (const keep of ["the country’s democratic weaknesses", "He said, “yes.” Then left.", "pp. 12-15 and 3-4", "a well-known case", "Footnote 13 says so.", "2000s, most scholars", "state-\nOwned"])
  assert.equal(aiCleanOcr(keep), keep, 'unchanged: ' + JSON.stringify(keep));
assert.equal(aiCleanOcr(""), ""); assert.equal(aiCleanOcr(null), "");

// A hyphen before a capital is a real hyphen (a name or a compound), not a line-break split.
assert.equal(aiCleanOcr("Max-\nWeber"), "Max-\nWeber");
console.log('ocr-clean-test: ok');

// Old pages (no version stamp) are read again before the AI uses them: once, only the ones asked for, only when the reader has the PDF open.
(async () => {
  const f0 = src.indexOf('const aiFreshOcr='), f1 = src.indexOf('const aiRead=', f0);
  assert.ok(f0 > 0 && f1 > f0, 'aiFreshOcr is in the template');
  const calls = [], shown = [], toasts = [];
  const mk = o => new Function('ctx', 'with(ctx){' + src.slice(f0, f1) + ';return aiFreshOcr}')(Object.assign({
    cur: 'A', docC: {}, OCR: { busy: false, tried: new Set() }, OCR_V: 2, window: { pywebview: { api: { ocr_image() {} } } }, pywebview: { api: { ocr_image() {} } },
    progShow: (on, t) => shown.push([on, t]), toast: t => toasts.push(t),
    ocrScan: async (id, pages, onPage) => { calls.push([id, pages.slice()]); pages.forEach((n, i) => onPage(n, i)); return pages; },
  }, o));
  const scanned = () => ({ 1: { text: 'old' }, 2: { text: 'new', v: 2 }, 3: { text: 'old too', v: 1 }, 5: { text: 'old, not asked for' } });
  const s1 = scanned(), fresh = mk({});
  await fresh('A', [1, 2, 3, 4], s1);
  assert.deepEqual(calls, [['A', [1, 3]]], 'only the old pages the AI will read');
  assert.ok(shown.some(([on, t]) => on && /page 1 \(1 of 2\)/.test(t)) && shown.at(-1)[0] === false, 'progress shows, then hides');
  await fresh('A', [1, 3], s1);
  assert.equal(calls.length, 1, 'a page is tried once per session, so an old desktop build cannot loop');
  assert.ok(toasts.length === 1 && /older engine/.test(toasts[0]), 'a build that does not stamp pages says so');
  const c2 = [];
  await mk({ cur: 'B', ocrScan: async (...a) => { c2.push(a); return []; } })('A', [1], scanned());
  await mk({ docC: null, ocrScan: async (...a) => { c2.push(a); return []; } })('A', [1], scanned());
  await mk({ OCR: { busy: true, tried: new Set() }, ocrScan: async (...a) => { c2.push(a); return []; } })('A', [1], scanned());
  await mk({ pywebview: { api: {} }, window: { pywebview: { api: {} } }, ocrScan: async (...a) => { c2.push(a); return []; } })('A', [1], scanned());
  assert.equal(c2.length, 0, 'no refresh when the reader has another PDF, no PDF, is busy, or there is no desktop bridge');
  console.log('ocr-refresh-test: ok');
})().catch(e => { console.error(e); process.exit(1); });
