// node tools/citations-view-test.cjs : the join key, the folding, the three views, on a small fixture.
const assert = require('node:assert/strict');
const CU = require('../lib/citations-view.js');

// The join: a library author "Last, First" must meet a cited author printed any other way, or the views are empty.
const k = CU.personKey;
assert.equal(k('Brenner, Robert'), 'brenner|r');
assert.equal(k('R. Brenner'), 'brenner|r');
assert.equal(k('Brenner, R.'), 'brenner|r');
assert.equal(k('Pérez, Ana'), k('Perez, A.'), 'accents must not split one person');
assert.equal(k('Brenner'), 'brenner|', 'a bare surname keeps an empty initial');
assert.equal(k(''), '');
// Forms the first version got wrong: "et al.", particles in either order, letters NFKD cannot split, "A; B" cited strings.
assert.equal(k('Alami et al.'), k('Alami, Ilias').replace('|i', '|'), '"et al." must not become a person called "al"');
assert.equal(k('van der Zanden, Jan Luiten'), k('Zanden, J.L. van der'));
assert.equal(k('de Soto, Hernando'), k('Hernando de Soto'));
assert.equal(k('Łukasiewicz, Jan'), k('Lukasiewicz, J.'));
assert.equal(k('O’Brien, P.'), k("O'Brien, P."), 'curly and straight apostrophes are one person');
assert.equal(k('Al-Sayyid, Mustafa'), k('Al Sayyid, M.'));
assert.equal(k('Dixon AD'), k('Dixon, Adam D'), 'Harvard "Surname INITIALS" joins "Surname, First"');
assert.equal(k('Peck I'), 'peck|i');
assert.equal(k('Al Gore'), 'gore|a', 'a mixed-case "Al Gore" is not read as initials');
assert.equal(k('Nguyen, Van'), k('Nguyen, V.'), 'a given name that is also a particle keeps its initial');
const Dd = CU.build({ d: [{ author: 'Marx, Karl', p: 1, loc: 'text', snippet: 'Marx' }] }, { d: { title: 'D', meta: { author: 'Smith, John; Smith, Jane', year: '2000' } } });
assert.equal(CU.universe(Dd, 'smith|j')[0].n, 1, 'one text listing two same-key authors must not double its mentions');
assert.deepEqual(CU.keysOf('Brenner, Robert; Aston, T.H.'), ['brenner|r', 'aston|t'], 'a cited string with two authors is two people');

const ev = (author, p, snippet, loc = 'footnote', year = '1976', title = '') => ({ author, p, loc, year, title, snippet });
const items = {
  b1: { title: 'Brenner 1976', meta: { author: 'Brenner, Robert', year: '1976' } },
  b2: { title: 'Brenner 1982', meta: { author: 'Brenner, Robert', year: '1982' } },
  a1: { title: 'Arrighi 1994', meta: { author: 'Arrighi, Giovanni', year: '1994' } },
  s1: { title: 'Survey', meta: { author: 'Other, Ann', year: '2020' } },
  s2: { title: 'Only Brenner', meta: { author: 'Else, Bo', year: '2021' } },
};
const cit = {
  b1: [ev('Marx, Karl', 3, 'see Marx Capital'), ev('Brenner, R.', 4, 'as I argued'), ev('Postan, M.', 5, 'Postan 1966')],
  b2: [ev('K. Marx', 2, 'Marx on rent'), ev('Marx', 9, 'Marx again'), ev('Wallerstein, Immanuel', 7, 'Wallerstein 1974')],
  a1: [ev('Marx, Karl', 1, 'Marx 1867'), ev('Wallerstein, I.', 2, 'Wallerstein world'), ev('Braudel, F.', 3, 'Braudel 1979')],
  s1: [ev('Brenner, Robert', 1, 'Brenner 1976'), ev('Arrighi, G.', 2, 'Arrighi 1994'), ev('Brenner, R.', 8, 'Brenner debate', 'text', '1982')],
  s2: [ev('Brenner, R.', 1, 'Brenner only')],
};
const D = CU.build(cit, items);

// Universe: self-citation is not a "person cited"; a bare "Marx" folds into the one Marx, K.
const u = CU.universe(D, 'brenner|r');
assert.equal(u.find(p => p.key === 'brenner|r'), undefined);
const marx = u.find(p => p.key === 'marx|k');
assert.equal(marx.n, 3, 'Marx, K. Marx and bare Marx are one person');
assert.equal(marx.texts, 2);
assert.equal(marx.first, 1976, 'first cited = earliest citing text');
assert.equal(u[0].key, 'marx|k', 'sorted by citations, most first');

// Shared: only people both cite, and the counts stay on the right side.
const sh = CU.shared(D, 'brenner|r', 'arrighi|g');
assert.deepEqual(sh.map(r => r.key).sort(), ['marx|k', 'wallerstein|i']);
const m = sh.find(r => r.key === 'marx|k');
assert.equal(m.a, 3); assert.equal(m.b, 1);

// Finder: the text citing both authors beats the one citing only one; the authors' own texts never appear.
const f = CU.finder(D, ['brenner|r', 'arrighi|g']);
assert.deepEqual(f.map(r => r.id), ['s1', 's2']);
assert.equal(f[0].authors, 2);
assert.equal(f[1].authors, 1);

// Compare: only-A / only-B / shared, Min and Sum from the two counts, Held from the whole library, Jaccard on persons.
const cmp = CU.compare(D, 'brenner|r', 'arrighi|g');
assert.deepEqual(cmp.both.map(r => r.key).sort(), ['marx|k', 'wallerstein|i']);
const cm = cmp.both.find(r => r.key === 'marx|k');
assert.equal(cm.min, 1); assert.equal(cm.sum, 4); assert.equal(cm.held, false, 'Marx has no text in the library');
assert.deepEqual(cmp.onlyA.map(r => r.key), ['postan|m'], 'only-A keeps what only A cites');
assert.deepEqual(cmp.onlyB.map(r => r.key), ['braudel|f']);
assert.equal(cmp.persons.inter, 2); assert.equal(cmp.persons.union, 4); assert.equal(cmp.persons.j, 0.5);
assert.equal(CU.compare(D, 'brenner|r', 'brenner|r').persons.j, 1, 'an author compared with themself is identical');
assert.equal(D.held.has('arrighi|g'), true, 'Held = has a text in the library');
assert.equal(CU.logRatio(10, 1), -1); assert.equal(CU.logRatio(1, 10), 1); assert.equal(CU.logRatio(5, 5), 0); assert.equal(CU.logRatio(1000, 1), -1, 'clamped at 10x');
assert.equal(CU.logRatio(0, 5), 1, 'cited only by B sits at the B end'); assert.equal(CU.logRatio(5, 0), -1); assert.equal(CU.logRatio(0, 0), 0);
// Coverage: groups by k of N, own texts excluded.
const cv = CU.coverage(D, ['brenner|r', 'arrighi|g']);
assert.deepEqual(Object.keys(cv.groups).sort(), ['1', '2']); assert.equal(cv.groups[2][0].id, 's1');
// A partial extraction must not flip a join: Lee, Tom has no extracted text yet, yet a bare "Lee" stays unjoined.
const D2 = CU.build({ x1: [ev('Lee', 1, 'Lee 2001')] }, { x1: { title: 'X', meta: { author: 'Else, Bo', year: '2000' } },
  l1: { title: 'L1', meta: { author: 'Lee, Joan', year: '1999' } }, l2: { title: 'L2', meta: { author: 'Lee, Tom', year: '1998' } } });
assert.equal(D2.fold('lee|'), 'lee|', 'two Lees in the library: a bare Lee stays apart');
// Cites layer: s1 cites Brenner 1976, Brenner 1982 and Arrighi; the year picks the right Brenner text; b1 citing itself makes no arrow.
const ce = CU.cites(D);
assert.equal(ce['s1|b1'].n, 1); assert.equal(ce['s1|b2'].n, 1); assert.equal(ce['s1|a1'].n, 1);
assert.equal(ce['b1|b2'], undefined, 'a cite matching its own text author and year is a self-cite');
assert.equal(ce['s2|b1'].n, 1); assert.equal(ce['s2|b2'], undefined, 'the year 1976 picks Brenner 1976, not Brenner 1982');
assert.equal(Object.keys(ce).some(k => k.split('|')[0] === k.split('|')[1]), false, 'never an arrow to itself');
// Empty data must be buildable and queryable (the overlay opens on it).
const D0 = CU.build({}, {});
assert.deepEqual(CU.universe(D0, 'x|y'), []);
assert.deepEqual(CU.finder(D0, ['x|y']), []);

// engagement is the user's to define but must return one of the four levels.
assert.ok(['central', 'substantive', 'supporting', 'passing'].includes(CU.engagement({ n: 1, texts: 1, pages: 1, bib: true })));
// A claim links to a citation only when the citation's quote sits inside the claim's quote on the same page.
Object.assign(globalThis, { LIBRARY: { items: { t1: {}, orig: {} } }, CITATION_DUPS: { 'orig (2)': 'orig' }, CITATIONS: {
  t1: [{ p: 4, author: 'Huntington, Samuel', year: '1991', snippet: 'the third wave (Huntington 1991)' }, { p: 4, author: 'Dahl, R.', snippet: 'Dahl on polyarchy elsewhere' }, { p: 5, author: 'Linz, J.', snippet: 'the third wave (Huntington 1991)' }],
  'orig (2)': [{ p: 2, author: 'Weber, Max', snippet: 'as Weber said long ago' }] } });
CU.reset();
const fc = CU.forClaim('t1', [4], 'Democracy spread in the third wave (Huntington, 1991) across Asia.');
assert.deepEqual(fc.cites.map(e => e.author), ['Huntington, Samuel'], 'punctuation differences do not break the quote match');
assert.equal(fc.more, 1, 'Dahl is on the page but not in the claim; Linz is on another page');
assert.deepEqual(CU.forClaim('t1', [], 'the third wave (Huntington 1991)'), { cites: [], more: 0 }, 'a claim with no page links to nothing');
assert.equal(CU.forClaim('orig', [2], 'X as Weber said long ago.').cites.length, 1, 'citations kept under a duplicate copy reach the original');
Object.assign(globalThis, { CITATION_DUPS: { 'o (2)': 'o', 'o (3)': 'o' }, LIBRARY: { items: { o: {} } }, CITATIONS: {
  o: [], 'o (2)': [{ p: 1, author: 'A, B', snippet: 'alpha beta gamma delta' }, { p: 1, author: 'C, D', snippet: 'same line in two copies' }],
  'o (3)': [{ p: 1, author: 'E, F', snippet: 'epsilon zeta eta theta' }, { p: 1, author: 'C, D', snippet: 'same line in two copies' }] } });
CU.reset();
const all3 = CU.forClaim('o', [1], 'alpha beta gamma delta; epsilon zeta eta theta; same line in two copies');
assert.deepEqual(all3.cites.map(e => e.author), ['A, B', 'C, D', 'E, F'], 'every copy counts, an empty list on the original hides none, and a citation in two copies shows once');
// One parenthetical cites several works: each is its own citation, and a copy of the text sees its siblings.
Object.assign(globalThis, { CITATION_DUPS: { 'o (2)': 'o', 'o (3)': 'o' }, CITATIONS: { o: [], 'o (2)': [], 'o (3)': [
  { p: 2, author: 'Alami', year: '2023', snippet: '(Alami and Dixon, 2023; Alami et al., 2022)' }, { p: 2, author: 'Dixon', year: '2023', snippet: '(Alami and Dixon, 2023; Alami et al., 2022)' },
  { p: 2, author: 'Alami', year: '2022', snippet: '(Alami and Dixon, 2023; Alami et al., 2022)' }] } });
CU.reset();
assert.equal(CU.forClaim('o', [2], 'as shown (Alami and Dixon, 2023; Alami et al., 2022).').cites.length, 3, 'three works in one parenthetical are three citations');
assert.equal(CU.forClaim('o (2)', [2], 'as shown (Alami and Dixon, 2023; Alami et al., 2022).').cites.length, 3, 'a claim keyed by one copy sees a sibling copy');
// Two works by one author in one quote stay two; the same author spelled two ways is one for the AI merge.
Object.assign(globalThis, { CITATION_DUPS: {}, CITATIONS: { b: [{ p: 6, author: 'Bendix, Reinhard', title: 'Nation-Building and Citizenship', snippet: 'Bendix in Nation-Building and Kings or People' },
  { p: 6, author: 'Bendix, Reinhard', title: 'Kings or People', snippet: 'Bendix in Nation-Building and Kings or People' }] } });
CU.reset();
assert.equal(CU.forClaim('b', [6], 'as Bendix in Nation-Building and Kings or People shows').cites.length, 2, 'two titles by one author are two citations');
// Persons map: units cut by first page, notes kept apart from the text, the bibliography left out, first appearance in the text marked.
{
  const D = CU.build({ t: [
    { p: 2, loc: 'text', author: 'Weber, Max' }, { p: 12, loc: 'footnote', author: 'Weber, M.' }, { p: 15, loc: 'text', author: 'Weber, Max' }, { p: 16, loc: 'text', author: 'Weber, Max' },
    { p: 11, loc: 'footnote', author: 'Marx, Karl' }, { p: 25, loc: 'text', author: 'Marx, Karl; Engels, F.' }, { p: 30, loc: 'bibliography', author: 'Durkheim, E.' }] }, { t: {} });
  const m = CU.personMap(D, 't', [{ title: 'Ch 1', from: 10 }, { title: 'Ch 2', from: 20 }]);
  assert.deepEqual(m.units.map(u => u.title), ['Before the first chapter', 'Ch 1', 'Ch 2'], 'pages before the first chapter get their own unit');
  const r = k => m.rows.find(x => x.key === D.fold(CU.personKey(k)));
  assert.deepEqual(r('Weber, Max').cells.map(c => [c.t, c.n]), [[1, 0], [2, 1], [0, 0]], 'Weber: 1 in the text before ch 1; 2 in the text and 1 note in ch 1');
  assert.equal(r('Weber, Max').cells[1].p, 12, 'a cell opens at its first page');
  assert.equal(r('Marx, Karl').first, 2, 'Marx is in a note in ch 1 but first named in the text in ch 2');
  assert.ok(r('Engels, F.'), 'a co-author is a person too');
  assert.ok(!r('Durkheim, E.'), 'the bibliography is not a mention');
}
// Schools: a bridge cites members of two schools; balance ranks the even ones first; a text that cites one school only is no bridge.
{
  globalThis.CITATION_DUPS = {};
  const D = CU.build({ even: [{ p: 3, author: 'Weber, Max' }, { p: 1, author: 'Marx, Karl' }], lop: [{ p: 1, author: 'Weber, Max' }, { p: 2, author: 'Weber, Max' }, { p: 3, author: 'Weber, Max' }, { p: 4, author: 'Marx, Karl' }],
    one: [{ p: 1, author: 'Weber, Max' }] }, { even: {}, lop: {}, one: {} });
  const k = n => D.fold(CU.personKey(n)), b = CU.bridges(D, [{ members: [k('Weber, Max')] }, { members: [k('Marx, Karl')] }]);
  assert.deepEqual(b.map(r => [r.id, r.balance]), [['even', 1], ['lop', 1 / 3]], 'even first, the one-school text left out');
  assert.equal(b[0].p, 1, 'a bridge opens at its first citation of a member');
  assert.equal(CU.people(D)[k('Marx, Karl')].texts.size, 2, 'people counts the texts that cite a person');
}
console.log('citations-view-test: ok');
