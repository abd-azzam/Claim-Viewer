// node tools/citations-ui-smoke.cjs : renders every Citations tab against a stub DOM and drives the author picker.
// It proves nothing throws and each tab prints something; it does not check layout (open the app for that).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const els = {}, handlers = {};
const makeEl = () => ({ style: {}, dataset: {}, hidden: false, innerHTML: '', cls: new Set(),
  get classList() { const c = this.cls; return { add: x => c.add(x), remove: x => c.delete(x), contains: x => c.has(x) }; }, append() {}, setAttribute() {}, addEventListener(t, f) { if (this.id !== 'cu-ctl') (handlers[t] = handlers[t] || []).push(f); } });  // #cu-ctl skipped: one dispatch per event, as in a real DOM
const byId = id => els[id] || (els[id] = makeEl());
const btns = [];
const document = {
  readyState: 'complete', body: makeEl(), addEventListener() {}, getElementById: byId,
  querySelector: s => (s === '.tabs' ? makeEl() : null), querySelectorAll: () => [],
  createElement: () => { const e = makeEl(); btns.push(e); return e; },
};

const ev = (author, p, snippet, extra = {}) => ({ author, p, loc: 'text', year: '1976', title: 'A Work', snippet, how: 'explicit', role: 'cites', ...extra });
const win = {
  document,
  CITATIONS: {
    b1: [ev('Marx, Karl', 3, 'see Marx Capital'), ev('Postan, M.', 5, 'Postan 1966', { loc: 'bibliography', how: 'not_named' })],
    a1: [ev('Marx, Karl', 1, 'Marx 1867', { role: 'builds_on' }), ev('Braudel, F.', 3, 'Braudel 1979', { title: '' })],
    s1: [ev('Brenner, Robert', 1, 'Brenner 1976'), ev('Arrighi, G.', 2, 'Arrighi 1994')],
    empty: [],
  },
  CITATION_STATS: { b1: { raw: 3, kept: 2, pages: 9, chunks: 1, secs: 12 }, a1: { raw: 2, kept: 2, pages: 7, chunks: 1, secs: 9 }, s1: { raw: 2, kept: 2, pages: 5, chunks: 1, secs: 8 }, empty: { raw: 0, kept: 0, pages: 2, chunks: 1, secs: 3 } },
  CITATION_DUPS: { 'b1 (2)': 'b1' },
  LIBRARY: { items: {
    b1: { title: 'Brenner 1976', meta: { author: 'Brenner, Robert', year: '1976' } }, a1: { title: 'Arrighi 1994', meta: { author: 'Arrighi, Giovanni', year: '1994' } },
    s1: { title: 'Survey', meta: { author: 'Other, Ann', year: '2020' } }, empty: { title: 'Blank', meta: { author: 'Else, Bo', year: '2021' } },
  } },
};
win.window = win;
vm.createContext(win);
vm.runInContext(fs.readFileSync(__dirname + '/../lib/citations-view.js', 'utf8'), win);

// The app's show('cite') marks the body and draws the view in the middle column.
const shown = [];
win.show = m => { shown.push(m); document.body.cls.clear(); document.body.cls.add(m); if (m === 'cite') win.CU.view(); };
win.show('cite');
const click = h => handlers.click.forEach(f => f({ target: { closest: s => h[s] || null } }));
const out = () => byId('cu-out').innerHTML;
const TABS = ['universe', 'people', 'works', 'timeline', 'texts', 'ledger', 'shared', 'find', 'coverage', 'check', 'edit'];

TABS.forEach(m => {
  click({ '[data-mode]': { dataset: { mode: m } } });
  assert.ok(out().length > 20, m + ' rendered nothing');
  assert.ok(!/undefined|NaN|\[object/.test(out()), m + ' printed a broken value: ' + out().match(/.{0,40}(undefined|NaN|\[object).{0,40}/));
});

// Check tab: 'b1 (2)' is not a library item, so it must not shrink the total; all 4 items have stats.
click({ '[data-mode]': { dataset: { mode: 'check' } } });
assert.ok(out().includes('Read by the AI: 4 of 4 Library texts. Not read yet: 0.'), out().slice(0, 200));
win.CITATION_DUPS = { empty: 'b1' };  // a library copy that has stats is left out of the read count, and nothing is lost from the not-yet count
click({ '[data-mode]': { dataset: { mode: 'check' } } });
assert.ok(out().includes('Read by the AI: 3 of 3 Library texts. Not read yet: 0. Duplicate copies counted once: 1.'), out().slice(0, 200));
win.CITATION_DUPS = { 'b1 (2)': 'b1' };
// Shared needs a second author; coverage and find need two. Pick through the same path a click takes.
const pick = (slot, k) => click({ '[data-pick]': { dataset: { pick: k }, closest: () => ({ dataset: { slot } }) } });
click({ '[data-mode]': { dataset: { mode: 'shared' } } }); pick('B', 'arrighi|g');
assert.ok(/both cite|Nobody/.test(out()), 'shared view after picking B: ' + out().slice(0, 120));
click({ '[data-mode]': { dataset: { mode: 'coverage' } } }); pick('M', 'brenner|r'); pick('M', 'arrighi|g');
assert.ok(/of 2 authors/.test(out()) && /of these 2 authors/.test(out()), 'coverage buckets');
click({ '[data-mode]': { dataset: { mode: 'find' } } });
assert.ok(out().length > 20);
// Remove a chip, focus the box, type: none of it may throw.
click({ '[data-rm]': { dataset: { rm: 'arrighi|g' }, closest: () => ({ dataset: { slot: 'M' } }) } });
assert.ok(/Add two or more/.test(out()) || out().length > 20, 'find after removing a chip');
const box = { dataset: { slot: 'A' }, querySelector: s => (s === 'input' ? { value: 'mar' } : { innerHTML: '', hidden: true }) };
(handlers.focusin || []).forEach(f => f({ target: { tagName: 'INPUT', closest: () => box } }));
(handlers.input || []).forEach(f => f({ target: { closest: () => box } }));

// Add or edit: a hand entry must reach the author views, edits replace in place, and nothing claims a save without the desktop app.
(async () => {
  const submit = vals => handlers.submit.forEach(f => f({ preventDefault() {}, target: { id: 'cu-f', elements: Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, { value: v }])) } }));
  const tick = () => new Promise(r => setImmediate(r));
  const msg = () => { const m = byId('cu-msg'), t = (m.innerHTML || '') + '|' + (m.textContent || ''); m.innerHTML = ''; m.textContent = ''; return t; };  // read once, then clear
  click({ '[data-mode]': { dataset: { mode: 'edit' } } });  // no reading open in the stub, so it starts on the first extracted text, b1
  submit({ p: '4', author: '', loc: 'text' });
  assert.match(msg(), /cited author/, 'an entry with no author is refused');
  assert.equal(win.CITATIONS_MANUAL, undefined, 'a refused entry writes nothing');
  submit({ p: '4', author: 'Hobsbawm, Eric', year: '1962', loc: 'footnote', snippet: 'Age of Revolution' }); await tick();
  assert.equal(win.CITATIONS_MANUAL.b1.length, 3, 'the extracted two plus the new one');
  assert.ok(win.CU.universe(win.CU.data(), 'brenner|r').some(p => p.key === 'hobsbawm|e'), 'a hand entry joins the author universe');
  assert.match(msg(), /Not saved/, 'without pywebview the page must not claim a save');
  click({ '[data-ed]': { dataset: { ed: '2' } } });
  submit({ p: '5', author: 'Hobsbawm, E.', loc: 'text' }); await tick();
  assert.equal(win.CITATIONS_MANUAL.b1.length, 3, 'an edit replaces, it does not add');
  assert.equal(win.CITATIONS_MANUAL.b1[2].p, 5);
  click({ '[data-del]': { dataset: { del: '0' } } }); await tick();
  assert.equal(win.CITATIONS_MANUAL.b1.length, 3, 'the first Delete click only asks, in the row');
  assert.ok(out().includes('data-del-yes="0"'), 'the row asks "Delete it / Keep"');
  win.CU.add('a1', 2, ''); assert.ok(!out().includes('data-del-yes'), 'a Delete mark never moves to another text');
  win.CU.add('b1', 2, ''); click({ '[data-del]': { dataset: { del: '0' } } });
  click({ '[data-del-yes]': { dataset: { delYes: '0' } } }); await tick();
  assert.deepEqual(win.CITATIONS_MANUAL.b1.map(e => e.author), ['Postan, M.', 'Hobsbawm, E.']);
  // From the reader: a duplicate copy maps to its original, page and selected quote prefill, and the Citations view opens.
  win.CITATION_DUPS = { 'a1 (2)': 'a1' };
  shown.length = 0; win.CU.add('a1 (2)', 7, 'Braudel on the long run');
  assert.deepEqual(shown, ['cite'], 'the reader button opens the Citations view');
  assert.ok(out().includes('value="7"') && out().includes('Braudel on the long run'), 'page and quote prefilled: ' + out().slice(0, 300));
  assert.ok(byId('cu-ctl').innerHTML.includes('<option value="a1" selected'), 'the copy maps to its original (the text picker sits in the sidebar)');
  handlers.change.forEach(f => f({ target: { id: 'cu-text', value: 'b1' } }));
  assert.ok(!out().includes('Braudel on the long run'), 'a quote from one text must not follow you to another');
  win.CU.add('loose.pdf', 3, 'QZ quote');  // a PDF opened outside the Library
  assert.ok(!out().includes('QZ quote'), 'a quote from a reading outside the Library must not land on another text');
  assert.match(msg(), /not in the Library/);
  // Two quick saves, the first slow on disk: the file must end with the newer map, not the older one.
  const writes = [], delay = [40, 0];
  win.pywebview = { api: { save_citations_manual: body => new Promise(r => setTimeout(() => { writes.push(JSON.parse(body)); r({ ok: true }); }, delay.shift() || 0)) } };
  click({ '[data-mode]': { dataset: { mode: 'edit' } } });
  submit({ p: '1', author: 'First, A.', loc: 'text' });
  submit({ p: '2', author: 'Second, B.', loc: 'text' });
  for (let t = 0; writes.length < 2 && t < 200; t++) await new Promise(r => setTimeout(r, 10));  // chained saves: wait for both, up to 2 s, not a fixed delay
  assert.equal(writes.length, 2);
  assert.ok(writes[1].b1.some(e => e.author === 'Second, B.'), 'the last write to disk holds the newest entry');
  const done = msg();
  assert.match(done, /Added/);
  assert.ok(done.includes('data-goto="brenner|r"') && done.includes('data-k="second|b"'), 'the save says where the entry shows: ' + done);
  click({ '[data-goto]': { dataset: { goto: 'brenner|r', k: 'second|b' } } });
  assert.ok(out().includes('Whom Robert') || out().includes('Whom Brenner'), 'Show in Universe opens that author: ' + out().slice(0, 160));
  assert.ok(out().includes('Second, B.'), 'and lists the entry beside the bubbles');
  // Read with AI: a quote that is not on its page is dropped, a second run adds nothing twice, and the hand entries stay.
  const PAGES = [[1, 'Alpha text. As Weber argued in Economy and Society the state holds force.'], [2, 'More text with Durkheim 1912 cited plainly in the body.']], read = [];
  win.readerPages = async (id, a = 1, b = Infinity) => { read.push([id, a, b]); return PAGES.filter(([n]) => n >= a && n <= b); };
  win.readerInfo = () => ({ id: 'a1', pages: 2, page: 1 });  // the reader shows another text
  let asked = 0;
  win.pywebview.api.ai_chat = async () => { asked++; return { ok: true, text: 'Here: [{"p":1,"author":"Weber, Max","year":"1922","snippet":"As Weber argued in Economy and Society","role":"builds_on"},'
    + '{"p":2,"author":"Fake, A.","snippet":"this sentence is not on the page at all"},{"p":2,"author":"Durkheim, Emile","year":"1912","snippet":"Durkheim 1912 cited plainly"}]' }; };
  click({ '[data-mode]': { dataset: { mode: 'edit' } } });
  const before = win.CITATIONS_MANUAL.b1.length, hand = win.CITATIONS_MANUAL.b1.filter(e => e.by === 'you').length;
  assert.ok(out().includes('data-ai-open') && !out().includes('data-ai="1"'), 'the AI reads only the PDF open in the reader');
  win.readerInfo = () => ({ id: 'b1', pages: 2, page: 1 });
  click({ '[data-mode]': { dataset: { mode: 'edit' } } });
  click({ '[data-ai]': {} });
  assert.equal(asked, 0, 'Read with AI only opens the choice, it sends nothing');
  assert.ok(out().includes('This page (p. 1)') && out().includes('1 page, about 1 request'), 'the default is the page you are on: ' + out().slice(0, 400));
  handlers.change.forEach(f => f({ target: { id: 'cu-ai-scope', value: 'all' } }));
  assert.ok(out().includes('2 pages, about 1 request'), 'the whole PDF says its cost');
  win.readerInfo = () => ({ id: 'a1', pages: 2, page: 1 }); click({ '[data-ai-go]': {} }); await tick();
  assert.equal(read.length, 0, 'Start reads nothing once the reader shows another PDF');
  win.readerInfo = () => ({ id: 'b1', pages: 2, page: 1 }); click({ '[data-ai]': {} });
  handlers.change.forEach(f => f({ target: { id: 'cu-ai-scope', value: 'all' } }));
  click({ '[data-ai-go]': {} }); await new Promise(r => setTimeout(r, 60));
  assert.deepEqual(read.pop(), ['b1', 1, 2]);
  assert.equal(asked, 1, 'both short pages go in one request');
  const ai = win.CITATIONS_MANUAL.b1.filter(e => e.by === 'ai');
  assert.deepEqual(ai.map(e => e.author), ['Weber, Max', 'Durkheim, Emile'], 'the quote not on its page is dropped');
  assert.equal(win.CITATIONS_MANUAL.b1.length, before + 2);
  assert.equal(win.CITATIONS_MANUAL.b1.filter(e => e.by === 'you').length, hand, 'hand entries stay');
  assert.match(out(), /Done\. Added 2\. Dropped 1: quote not on its page\./);
  click({ '[data-ai]': {} }); handlers.change.forEach(f => f({ target: { id: 'cu-ai-scope', value: 'all' } }));
  click({ '[data-ai-go]': {} }); await new Promise(r => setTimeout(r, 60));
  assert.equal(win.CITATIONS_MANUAL.b1.length, before + 2, 'a second read adds nothing twice');
  assert.match(out(), /Added 0\. Dropped 1: quote not on its page\. Already listed: 2\./);
  assert.ok(win.CU.universe(win.CU.data(), 'brenner|r').some(p => p.key === 'weber|m'), 'an AI citation reaches the author views');
  // An AI read that ends while you edit a citation must not cancel the edit.
  win.pywebview.api.ai_chat = async () => ({ ok: true, text: '[{"p":2,"author":"Mauss, Marcel","snippet":"More text with Durkheim"}]' });
  click({ '[data-ed]': { dataset: { ed: '0' } } });
  assert.match(out(), /Save changes/);
  win.readerInfo = () => ({ id: 'b1', pages: 2, page: 2 });
  click({ '[data-ai]': {} });  // after a whole-PDF run, the choice opens on this page again
  assert.ok(out().includes('<option value="page" selected>This page (p. 2)'), 'the scope resets to This page');
  click({ '[data-ai-go]': {} }); await new Promise(r => setTimeout(r, 60));
  assert.deepEqual(read.pop(), ['b1', 2, 2], 'This page reads only the page open in the reader');
  assert.ok(win.CITATIONS_MANUAL.b1.some(e => e.author === 'Mauss, Marcel'), 'the AI entry is saved');
  assert.match(out(), /Save changes/, 'the open edit survives the AI merge');
  // Persons map: with no PDF outline it falls back to page blocks, lists the cited persons, and the order switch works.
  click({ '[data-mode]': { dataset: { mode: 'map' } } }); await tick(); await tick();
  assert.match(out(), /persons named/, 'the map draws once the units are known: ' + out().slice(0, 200));
  assert.ok(out().includes('cu-mc') && out().includes('page blocks'), 'cells and page blocks');
  click({ '[data-mapsort]': { dataset: { mapsort: 'entrance' } } });
  assert.ok(out().includes('class="cu-btn sm pri" data-mapsort="entrance"'), 'the order switch marks First appearance');
  // Schools: make two, fill them through the picker, and the text that cites both shows as a bridge.
  click({ '[data-mode]': { dataset: { mode: 'schools' } } });
  const school = n => handlers.submit.forEach(f => f({ preventDefault() {}, target: { id: 'cu-sf', elements: { name: { value: n } } } }));
  school('Classics'); school('Annales'); school('classics');
  assert.equal((out().match(/data-sck=/g) || []).length, 2, 'two schools; a repeated name is not added twice');
  const pk = (slot, n) => pick(slot, win.CU.data().fold(win.CU.personKey(n)));
  pk('S0', 'Marx, Karl'); pk('S1', 'Braudel, F.');
  assert.ok(out().includes('Texts that cite Classics and Annales') && out().includes('Arrighi 1994') && out().includes('100%'), 'a1 cites Marx and Braudel: ' + out().slice(-600));
  click({ '[data-scdel]': { dataset: { scdel: '1' } } }); assert.ok(out().includes('data-scyes="1"'), 'Delete asks in the row');
  click({ '[data-scyes]': { dataset: { scyes: '1' } } }); assert.equal((out().match(/data-sck=/g) || []).length, 1, 'and then deletes');
  // Schools with AI: a suggested school can be added whole; suggested members join one by one or all at once.
  const wait = () => new Promise(r => setTimeout(r, 30));
  win.pywebview.api.ai_chat = async msgs => { const sys = JSON.parse(msgs)[0].content;
    return { ok: true, text: sys.startsWith('You group') ? '[{"name":"Long run","members":[1,2]},{"name":"Bad","members":[999]}]' : sys.startsWith('You get a school') ? '[1]'
      : sys.startsWith('You sort') ? '[{"i":1,"kind":"figure"}]' : '[{"i":1,"introduced":false}]' }; };
  const nSchools = () => (out().match(/data-sck=/g) || []).length, before2 = nSchools();
  click({ '[data-sj]': {} }); await wait();
  assert.ok(out().includes('Suggested by the AI') && out().includes('Long run') && !out().includes('>Bad<'), 'a suggestion with members outside the list is dropped');
  click({ '[data-sga]': { dataset: { sga: '0' } } }); assert.equal(nSchools(), before2 + 1, 'Add school takes the suggestion');
  const sIdx = String(before2), chipsN = () => (out().match(/data-rm=/g) || []).length, m0 = chipsN();
  click({ '[data-sm]': { dataset: { sm: sIdx } } }); await wait();
  assert.ok(out().includes('The AI suggests'), 'member suggestions show under the school');
  click({ '[data-sma]': { dataset: { sma: sIdx } } });
  assert.equal(chipsN(), m0 + 1, 'Add all adds the suggested member');
  assert.ok(!out().includes('The AI suggests'), 'and the suggestion box closes');
  // Persons map with AI: kinds give a filter and a label; a first mention with no introduction gets the dashed mark.
  click({ '[data-mode]': { dataset: { mode: 'map' } } }); await tick(); await tick();
  click({ '[data-mj]': {} }); assert.match(out(), /to sort, .* to check: about/);
  click({ '[data-mj-go]': {} }); await wait(); await wait();
  assert.ok(out().includes('Public figures 1') && out().includes('class="cu-kind">figure'), 'the kind filter and label appear: ' + out().slice(0, 300));
  assert.ok(out().includes('cu-noi'), 'a first mention with no introduction is marked');
  console.log('citations-ui-smoke: ok');
})().catch(e => { console.error(e); process.exit(1); });
