/* Citation universe: whom an author cites, what two authors share, who cites a set of authors.
   Data: window.CITATIONS = {itemId: [{p,loc,author,year,title,snippet}]} (tools/extract_citations.py -> citations.js)
   and window.LIBRARY.items (meta.author "Last, First; Last, First"). Logic is pure so tools/citations-view-test.cjs can load it. */
(function (root) {
  const strip = s => String(s || '').replace(/[‘’`´]/g, "'").replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').replace(/[đĐ]/g, 'd').replace(/ß/g, 'ss')
    .replace(/æ/gi, 'ae').replace(/œ/gi, 'oe').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const PART = new Set(['de', 'van', 'der', 'den', 'von', 'ten', 'ter', 'di', 'da', 'du', 'del', 'della', 'la', 'le', 'al', 'el', 'bin', 'ibn', 'dos', 'das', 'do']);
  const noPart = t => t.filter(w => !PART.has(w.replace(/[^a-z]/g, '')));
  // One key for both sides of the join: surname|first initial. "Brenner, Robert", "R. Brenner" and "Brenner, R." agree;
  // particles ("van der Zanden" / "Zanden, J. van der") and "et al." do not split or merge people.
  function personKey(name) {
    const h = String(name || '').trim().match(/^([^,;]+?)\s+([A-Z]{1,3})\.?$/);  // "Dixon AD", "Peck I"
    if (h && h[1].length > 1 && !PART.has(h[2].toLowerCase())) name = h[1] + ', ' + h[2];
    const s = strip(name).replace(/\bet\.?\s*al\b\.?/g, ' ').replace(/[^a-z,.\s'-]/g, ' ').replace(/-/g, ' ').replace(/'/g, '').replace(/\s+/g, ' ').trim();  // Al-Sayyid = Al Sayyid; O'Brien = OBrien
    if (!s) return '';
    let sur, first;
    if (s.includes(',')) { const q = s.split(',', 2).map(x => x.trim()); sur = q[0]; first = q[1] || ''; }
    else { const w = s.split(' '); sur = w.pop(); first = w.join(' '); }
    const sw = sur.split(' ');
    sur = (noPart(sw).pop() || sw.pop()).replace(/[^a-z]/g, '');
    const fw = first.split(' '), ini = ((noPart(fw).join(' ') || first).match(/[a-z]/) || [''])[0];  // "Nguyen, Van": the particle is the name
    return sur ? sur + '|' + ini : '';
  }
  const keysOf = name => String(name || '').split(';').map(personKey).filter(Boolean);  // "A; B" is two people
  const authorsOf = it => keysOf((it.meta || {}).author);

  // ponytail: a bare surname ("Brenner 1976") joins the one person with that surname, else stays apart.
  function foldKeys(keys) {
    const full = {};
    keys.forEach(k => { if (!k.endsWith('|')) (full[k.split('|')[0]] = full[k.split('|')[0]] || new Set()).add(k); });
    return k => {
      if (!k.endsWith('|')) return k;
      const c = full[k.slice(0, -1)];
      return c && c.size === 1 ? [...c][0] : k;
    };
  }

  // Everything the data says, indexed once: texts by author, events by text.
  function build(citations, items) {
    const ids = Object.keys(citations || {}).filter(i => items[i]);
    const byAuthor = {}, names = {};
    ids.forEach(i => {
      const raw = String((items[i].meta || {}).author || '').split(';');
      raw.forEach(r => { const k = personKey(r); if (k) { const a = byAuthor[k] = byAuthor[k] || []; if (!a.includes(i)) a.push(i); names[k] = names[k] || r.trim(); } });
    });
    const libKeys = Object.values(items).flatMap(authorsOf);  // ambiguity is judged on the whole library, so a partial extraction cannot flip a join
    const all = ids.flatMap(i => citations[i].flatMap(e => keysOf(e.author)));
    const fold = foldKeys(all.concat(libKeys));
    const libBy = {};
    Object.keys(items).forEach(i => authorsOf(items[i]).forEach(k => { k = fold(k); (libBy[k] = libBy[k] || []).includes(i) || libBy[k].push(i); }));
    const held = new Set(libKeys.map(fold));
    return { citations, items, ids, byAuthor, names, fold, held, libBy, keysOf: n => keysOf(n).map(fold),
             noAuthor: ids.filter(i => !authorsOf(items[i]).length).length };
  }

  // TODO(human): set the thresholds that decide how deeply a source is engaged with.
  // st = {n: citation events, texts: distinct citing texts, pages: distinct pages, bib: true if it only appears in a bibliography}
  // Return 'central' | 'substantive' | 'supporting' | 'passing'. The tweet's tool split 2,742 works 20 / 197 / 1,515 / 741.
  function engagement(st) {
    return 'supporting';
  }

  // A cited work, as far as the extraction can tell: person + year + the start of the title.
  const workKey = (k, e) => k + '|' + (e.year || '') + '|' + strip(e.title).slice(0, 30);

  // Whom `author` cites across all their texts in the library.
  function universe(D, author) {
    const texts = D.byAuthor[author] || [], P = {};
    texts.forEach(id => (D.citations[id] || []).forEach(e => D.keysOf(e.author).forEach(k => {
      if (k === author) return;
      const p = P[k] = P[k] || { key: k, name: e.author, n: 0, textSet: new Set(), pageSet: new Set(), nonBib: 0, first: 9999, last: 0, workSet: new Set(), events: [] };
      p.n++; p.textSet.add(id); p.pageSet.add(id + ':' + e.p); if (e.loc !== 'bibliography') p.nonBib++;
      const y = +(D.items[id].meta || {}).year || 9999; if (y < p.first) p.first = y; if (y < 9999 && y > p.last) p.last = y;
      const wk = workKey(k, e); p.workSet.add(wk);
      p.events.push({ id, p: e.p, loc: e.loc, year: e.year, title: e.title, snippet: e.snippet, how: e.how || '', role: e.role || '', cy: y, wk });
    })));
    const rows = Object.values(P).map(p => {
      p.texts = p.textSet.size; p.pages = p.pageSet.size; p.works = p.workSet.size;
      p.level = engagement({ n: p.n, texts: p.texts, pages: p.pages, bib: p.nonBib === 0 });
      return p;
    });
    return rows.sort((a, b) => b.n - a.n);
  }

  // People both authors cite, with how often each does.
  function shared(D, a, b) {
    const ub = new Map(universe(D, b).map(p => [p.key, p]));
    return universe(D, a).filter(p => ub.has(p.key)).map(p => ({
      key: p.key, name: p.name, a: p.n, aTexts: p.texts, b: ub.get(p.key).n, bTexts: ub.get(p.key).texts
    })).sort((x, y) => Math.min(y.a, y.b) - Math.min(x.a, x.b) || (y.a + y.b) - (x.a + x.b));
  }

  // Texts (outside the authors' own) that cite the most of the set at once.
  function finder(D, authors) {
    const set = new Set(authors), own = new Set(authors.flatMap(a => D.byAuthor[a] || []));
    return D.ids.filter(id => !own.has(id)).map(id => {
      const hit = {}, works = new Set(); let n = 0;
      D.citations[id].forEach(e => D.keysOf(e.author).forEach(k => {
        if (!set.has(k)) return;
        hit[k] = (hit[k] || 0) + 1; n++;
        works.add(k + '|' + (e.year || '') + '|' + strip(e.title).slice(0, 30));
      }));
      return { id, authors: Object.keys(hit).length, per: hit, works: works.size, n };
    }).filter(r => r.n).sort((x, y) => y.authors - x.authors || y.works - x.works || y.n - x.n);
  }

  // A cited work, as far as the extraction can tell: person + year + the start of the title.
  const jac = (a, b) => { const i = [...a].filter(x => b.has(x)).length, u = a.size + b.size - i; return { inter: i, union: u, j: u ? i / u : 0 }; };

  // Two authors side by side: split into only-A, only-B and shared, with Min/Sum/Held per person and Jaccard on persons and on works.
  function compare(D, a, b) {
    const ua = universe(D, a), ub = universe(D, b), mb = new Map(ub.map(p => [p.key, p]));
    const ma = new Map(ua.map(p => [p.key, p]));
    const row = (p, q) => ({ key: p.key, name: p.name, a: p.n, b: q ? q.n : 0, min: q ? Math.min(p.n, q.n) : 0, sum: p.n + (q ? q.n : 0), held: D.held.has(p.key) });
    const both = ua.filter(p => mb.has(p.key)).map(p => row(p, mb.get(p.key))).sort((x, y) => y.min - x.min || y.sum - x.sum);
    const onlyA = ua.filter(p => !mb.has(p.key)).map(p => row(p, null));
    const onlyB = ub.filter(p => !ma.has(p.key)).map(p => ({ ...row(p, null), a: 0, b: p.n }));
    const works = u => new Set(u.flatMap(p => p.events.map(e => workKey(p.key, e))));
    return { both, onlyA, onlyB, persons: jac(new Set(ma.keys()), new Set(mb.keys())), works: jac(works(ua), works(ub)) };
  }
  // x for the split bubble: -1 = A cites ten times more, +1 = B does, 0 = equal.
  const logRatio = (a, b) => a && b ? Math.max(-1, Math.min(1, Math.log10(b / a))) : (b ? 1 : a ? -1 : 0);  // one-sided = the far end

  // Coverage matrix: which texts cite which of the chosen authors, grouped by how many of them (k of N).
  function coverage(D, authors) {
    const own = new Set(authors.flatMap(a => D.byAuthor[a] || []));
    const rows = finder(D, authors).filter(r => !own.has(r.id));
    const groups = {};
    rows.forEach(r => (groups[r.authors] = groups[r.authors] || []).push(r));
    return { rows, groups, n: authors.length };
  }

  // Computed "cites": a text that cites an author whose own text is in the library gets an arrow to that text.
  // The year picks the right text of an author with several; a cite that matches the citing text's own year is a self-cite and is dropped.
  function cites(D) {
    const out = {}, yr = i => String((D.items[i].meta || {}).year || '');
    D.ids.forEach(a => D.citations[a].forEach(e => {
      const seen = new Set();
      D.keysOf(e.author).forEach(k => {
        const all = D.libBy[k] || [];
        if (e.year && all.includes(a) && yr(a) === String(e.year)) return;
        const rest = all.filter(b => b !== a), hit = rest.filter(b => e.year && yr(b) === String(e.year));
        (hit.length ? hit : rest).forEach(b => {
          if (seen.has(b)) return; seen.add(b);
          const x = out[a + '|' + b] = out[a + '|' + b] || { a, b, n: 0, g: [] };
          x.n++; if (x.g.length < 3) x.g.push(e.snippet);
        });
      });
    }));
    return out;
  }

  // A text and all its duplicate copies, each entry once (only the same entry in two copies collapses).
  function entriesOf(c, src) {
    const dup = root.CITATION_DUPS || {}, o = dup[src] || src, seen = new Set();
    return [o, ...Object.keys(dup).filter(k => dup[k] === o)].flatMap(i => c[i] || []).filter(e => { const k = JSON.stringify([Number(e.p), e.loc, e.snippet, e.author, e.year, e.title, e.note]); return !seen.has(k) && seen.add(k); });
  }
  // Persons map: whom one text names, unit by unit (chapters, or page blocks). A unit runs from its first page to the next unit's.
  function personMap(D, id, units) {
    const u = units.filter(x => x.from > 0).sort((a, b) => a.from - b.from);
    if (!u.length || u[0].from > 1) u.unshift({ title: 'Before the first chapter', from: 1 });
    const at = p => { let i = 0; u.forEach((x, j) => { if (p >= x.from) i = j; }); return i; }, P = {};
    entriesOf(D.citations, id).forEach(e => {
      const pg = Number(e && e.p); if (!(pg > 0) || e.loc === 'bibliography') return;  // a bibliography lists everyone once; it says nothing about the chapters
      const inNote = /foot|end/.test(e.loc || '');
      String(e.author || '').split(';').forEach(raw => {
        const k0 = personKey(raw); if (!k0) return;
        const k = D.fold(k0), r = P[k] = P[k] || { key: k, name: raw.trim(), text: 0, notes: 0, cells: u.map(() => ({ t: 0, n: 0, p: 0 })) }, c = r.cells[at(pg)];
        if (inNote) { c.n++; r.notes++; } else { c.t++; r.text++; }
        if (!c.p || pg < c.p) c.p = pg;
      });
    });
    const rows = Object.values(P).map(r => Object.assign(r, { first: r.cells.findIndex(c => c.t), units: r.cells.filter(c => c.t || c.n).length }));
    return { units: u, rows };
  }
  // Every person the Library cites (and every Library author), with a printed name and the texts that cite them.
  function people(D) {
    const P = {};
    D.ids.forEach(id => (D.citations[id] || []).forEach(e => String(e.author || '').split(';').forEach(raw => {
      const k0 = personKey(raw); if (!k0) return;
      const k = D.fold(k0), p = P[k] = P[k] || { name: raw.trim(), texts: new Set() }; p.texts.add(id);
    })));
    Object.keys(D.names).forEach(k => { P[k] = P[k] || { name: D.names[k], texts: new Set() }; });
    return P;
  }
  // Schools: groups of persons you name. A bridge is a text that cites members of two or more of them; balance = fewest / most mentions.
  function bridges(D, schools) {
    const sets = schools.map(x => new Set(x.members)), dup = root.CITATION_DUPS || {};
    return [...new Set(D.ids.map(i => dup[i] || i))].map(id => {
      const per = sets.map(() => 0), who = sets.map(() => new Set()); let p = 0;
      entriesOf(D.citations, id).forEach(e => D.keysOf(e.author).forEach(k => sets.forEach((m, i) => {
        if (m.has(k)) { per[i]++; who[i].add(k); if (!p || +e.p < p) p = +e.p; }
      })));
      const hit = per.filter(Boolean);
      return { id, per, persons: who.map(w => w.size), p: p || 1, schools: hit.length, balance: hit.length ? Math.min(...hit) / Math.max(...hit) : 0, n: per.reduce((a, b) => a + b, 0) };
    }).filter(r => r.schools >= 2).sort((a, b) => b.schools - a.schools || b.balance - a.balance || b.n - a.n);
  }
  const squash = t => String(t || '').normalize('NFKC').toLowerCase().replace(/­/g, '').replace(/[^\p{L}\p{N}]+/gu, '');  // as tools/extract_citations.py
  // The AI merge: one quote can cite several works, and the AI spells a name differently each run ("Alami, I." / "Alami, Ilias").
  const ckey = e => [Number(e.p), squash(e.snippet), personKey(e.author).split('|')[0] || squash(e.author), (String(e.year || '').match(/\d{4}/) || [''])[0]].join('|');  // 1991a = 1991; a name personKey cannot read keys as itself
  const api = { personKey, cites, keysOf, authorsOf, build, engagement, universe, shared, finder, compare, logRatio, coverage, personMap, people, bridges };
  let shared_ = null;  // one index for the overlay and the graph
  api.data = () => shared_ || (shared_ = (() => {
    // A text you edited by hand (citations-manual.js) replaces its extracted list whole, so a re-run never undoes your fixes.
    const d = build(Object.assign({}, root.CITATIONS, root.CITATIONS_MANUAL), (root.LIBRARY && root.LIBRARY.items) || {});
    d.keys = Object.keys(d.byAuthor).filter(k => d.byAuthor[k].length).sort((a, b) => d.byAuthor[b].length - d.byAuthor[a].length || a.localeCompare(b));
    return d;
  })());
  api.edges = () => cites(api.data());
  api.reset = () => { shared_ = null; };
  // A claim's citations: those whose quote sits inside the claim's quote, and a count of the others on its pages.
  api.forClaim = (src, pages, quote) => {
    const ps = new Set((pages || []).map(Number)), q = squash(quote);
    const on = entriesOf(api.data().citations, src).filter(e => ps.has(Number(e.p)));
    const cites = on.filter(e => { const s = squash(e.snippet); return s.length >= 8 && q.includes(s); });
    return { cites, more: on.length - cites.length };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CU = api;

  // ---- screen: only in the page ----
  if (typeof document === 'undefined') return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const COL = { central: 'var(--dn)', substantive: 'var(--acc)', supporting: 'var(--dp)', passing: 'var(--ctl)' };
  let D = null, sel = null;
  const $ = id => document.getElementById(id);
  const title = id => ((D.items[id] || {}).title || id);
  const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  function bubbles(rows, authorName) {
    const top = rows.slice(0, 60).sort((a, b) => a.first - b.first || b.n - a.n), N = top.length;
    if (!N) return '<p class="cu-lead">No citations from this author\'s texts yet.</p>';
    const max = top.reduce((m, p) => Math.max(m, p.n), 1), W = 760, cx = W / 2, cy = 380;  // the viewBox is 760 square; three rings keep 60 bubbles apart
    let s = `<svg viewBox="0 0 ${W} 760" style="width:100%;max-width:${W}px;max-height:80vh;display:block;margin:0 auto" role="img" aria-label="Whom ${esc(authorName)} cites">`;
    s += `<circle cx="${cx}" cy="${cy}" r="46" fill="var(--panel)" stroke="var(--line)"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="15" font-weight="600" fill="var(--ink)">${esc(authorName.split(',')[0])}</text>`;
    top.forEach((p, i) => {
      const t = 2 * Math.PI * i / N - Math.PI / 2, R = [200, 270, 340][i % 3], r = 6 + 22 * Math.sqrt(p.n / max);
      const x = cx + R * Math.cos(t), y = cy + R * Math.sin(t);
      s += `<g class="cu-b" data-k="${esc(p.key)}" tabindex="0" role="button" aria-label="${esc(p.name)}, ${pl(p.n, 'mention')}" style="cursor:pointer"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${COL[p.level]}" fill-opacity=".72" stroke="${p.key === sel ? 'var(--ink)' : 'none'}" stroke-width="2"/>`
        + `<title>${esc(p.name)}: ${p.n} mentions in ${p.texts} texts, first cited ${p.first < 9999 ? p.first : '?'} (${p.level})</title>`
        + (r > 16 ? `<text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle" font-size="14" fill="#fff" stroke="rgba(0,0,0,.6)" stroke-width="3" paint-order="stroke">${esc(p.name.split(',')[0].slice(0, 10))}</text>` : '')  // the halo keeps white text readable on every bubble colour + '</g>';
    });
    return s + '</svg>';
  }

  function eventList(p) {
    const sorted = p.events.slice().sort((a, b) => a.id.localeCompare(b.id) || a.p - b.p);
    return `<h3>${esc(p.name)}: ${pl(p.n, 'mention')}, ${pl(p.texts, 'text')}</h3>` + sorted.map(e =>
      `<div ${open1(e.id, e.p)} style="cursor:pointer;padding:6px 0;border-top:1px solid var(--line)"><b>${esc(title(e.id).slice(0, 90))}</b> · p.${e.p} · ${esc(e.loc)}<br><span style="color:var(--mute)">${esc(e.snippet)}</span></div>`).join('');
  }

  function ranked(rows) {  // every bubble is reachable here, labelled or not
    return '<h3>Most cited</h3>' + rows.slice(0, 40).map(p => `<div class="cu-b" data-k="${esc(p.key)}" tabindex="0" role="button" style="cursor:pointer;padding:3px 0;border-top:1px solid var(--line)"><i style="display:inline-block;width:10px;height:10px;border-radius:5px;background:${COL[p.level]}"></i> ${esc(p.name)} <span style="color:var(--mute)">${pl(p.n, 'mention')}, ${pl(p.texts, 'text')}</span></div>`).join('');
  }

  function bar(a, b) {
    const m = Math.max(a, b, 1);
    return `<div style="display:flex;height:10px;gap:2px"><div style="flex:1;display:flex;justify-content:flex-end"><i style="width:${a / m * 100}%;background:var(--acc)"></i></div><div style="flex:1"><i style="display:block;width:${b / m * 100}%;height:10px;background:var(--dn)"></i></div></div>`;
  }

  const S = { mode: 'universe', A: '', B: '', M: [] };
  const TABS = [['universe', 'Universe'], ['people', 'People'], ['works', 'Works'], ['timeline', 'Timeline'], ['texts', 'Texts'], ['ledger', 'Citation ledger'], ['shared', 'Shared'], ['find', 'Find texts'], ['coverage', 'Coverage'], ['check', 'Check'], ['map', 'Persons map'], ['schools', 'Schools'], ['edit', 'Add or edit']];
  const NEED = { universe: 'A', people: 'A', works: 'A', timeline: 'A', texts: 'A', ledger: 'A', shared: 'AB', find: 'M', coverage: 'M', check: '', map: '', schools: '', edit: '' };
  const nt = k => D.byAuthor[k].length;
  // Your schools, saved through the app's store (state.json next to the exe, localStorage as its cache). Filled in init(): the store is defined after this file loads.
  const SCH = [], ST = () => (typeof store !== 'undefined' ? store : null);
  const loadSchools = () => { try { const t = ST() ? ST().get('cv:schools') : localStorage.getItem('cv:schools'), v = JSON.parse(t || '[]'); return Array.isArray(v) ? v.filter(x => x && typeof x.name === 'string' && Array.isArray(x.members)) : []; } catch (e) { return []; } };
  const saveSchools = () => { const t = JSON.stringify(SCH); try { if (ST()) ST().set('cv:schools', t); else localStorage.setItem('cv:schools', t); } catch (e) { /* no storage: the schools last until the app closes */ } };
  let SDEL = -1, PP = null, PPD = null;
  const pool = () => PPD === D ? PP : (PPD = D, PP = people(D));
  const NAME = k => D.names[k] || (pool()[k] || {}).name || SCH.map(x => (x.names || {})[k]).find(Boolean) || k;  // a member no text cites any more keeps the name it was added with
  const vals = slot => slot[0] === 'S' ? (SCH[+slot.slice(1)] || { members: [] }).members : slot === 'M' ? S.M : (S[slot] ? [S[slot]] : []);
  const chip = (k, rm) => `<span class="cu-c">${esc(NAME(k))}${rm ? `<button type="button" data-rm="${esc(k)}" aria-label="Remove ${esc(NAME(k))}">&times;</button>` : ''}</span>`;
  function pk(slot, label, ph, rm) {
    const v = vals(slot);
    return `<div class="cu-pk" data-slot="${slot}"><label>${label}<span class="cu-box">${v.map(k => chip(k, rm)).join('')}<input type="text" autocomplete="off" placeholder="${v.length && slot !== 'M' && slot[0] !== 'S' ? '' : ph}"></span></label><div class="cu-sg" hidden></div></div>`;
  }
  // Which text Add or edit works on: the one asked for, else the reading open in the reader, else the first with citations.
  function editTarget() {
    const dup = root.CITATION_DUPS || {}, ids = Object.keys(D.items).filter(i => !dup[i]).sort((a, b) => title(a).localeCompare(title(b)));
    if (ids.length && (!D.items[E.id] || dup[E.id])) { const o = document.getElementById('pdfsel'); E.id = o && D.items[o.value] && !dup[o.value] ? o.value : (D.ids.find(i => !dup[i]) || ids[0]); E.i = -1; E.pre = null; }  // a prefill belongs to the text it came from
    return ids;
  }
  function controls() {
    if (S.mode === 'edit' || S.mode === 'map') { const ids = editTarget(); return ids.length ? `<label class="cu-field">Text<select id="cu-text">${ids.map(i => `<option value="${esc(i)}"${i === E.id ? ' selected' : ''}>${esc(title(i).slice(0, 120))}</option>`).join('')}</select></label>` : ''; }
    const n = NEED[S.mode];
    return (n.includes('A') ? pk('A', 'Author', 'Search authors', false) : '') + (n.includes('B') ? pk('B', 'Compared with', 'Search authors', true) : '')
      + (n === 'M' ? pk('M', 'Authors', 'Search and add authors', true) : '');
  }
  function suggest(box) {
    const slot = box.dataset.slot, q = strip(box.querySelector('input').value).trim(), taken = new Set(vals(slot)), sch = slot[0] === 'S', P = sch ? pool() : null;
    const keys = sch ? Object.keys(P).sort((a, b) => P[b].texts.size - P[a].texts.size || NAME(a).localeCompare(NAME(b))) : D.keys, n = k => sch ? P[k].texts.size : nt(k);  // a school takes any cited person, not only Library authors
    const hits = keys.filter(k => !taken.has(k) && (!q || strip(NAME(k)).includes(q))).slice(0, 8), sg = box.querySelector('.cu-sg');
    sg.innerHTML = hits.map(k => `<button type="button" data-pick="${esc(k)}"><span style="color:var(--ink)">${esc(NAME(k))}</span><span>${pl(n(k), 'text')}</span></button>`).join('') || `<div class="cu-no" style="padding:6px 10px">No ${sch ? 'person' : 'author'} matches.</div>`;
    sg.hidden = false;
  }
  // Graph's pattern: the main modes as a row of tabs, the rest behind "More views".
  const MAIN = ['universe', 'people', 'find', 'map', 'schools', 'edit'], LABEL = Object.fromEntries(TABS);
  function head() {
    const more = TABS.filter(([m]) => !MAIN.includes(m)), inMore = !MAIN.includes(S.mode);
    return `<h1 id="cu-t">Citations</h1><div class="cu-row"><div class="tabs cu-tabs" role="tablist" aria-label="Citation views">${MAIN.map(m => `<button type="button" role="tab" data-mode="${m}" class="${m === S.mode ? 'on' : ''}" aria-selected="${m === S.mode}">${LABEL[m]}</button>`).join('')}</div>`
      + `<details class="cu-more"><summary class="${inMore ? 'on' : ''}">${inMore ? LABEL[S.mode] : 'More views'}<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div class="cu-menu">${more.map(([m, l]) => `<button type="button" data-mode="${m}" class="${m === S.mode ? 'on' : ''}">${l}</button>`).join('')}</div></details></div>`;
  }
  function draw(focusSlot) {
    $('cu-head').innerHTML = head();
    $('cu-ctl').innerHTML = controls();
    render();
    const i = focusSlot && document.querySelector(`.cu-pk[data-slot="${focusSlot}"] input`); if (i) i.focus();
  }
  function choose(slot, k) { if (slot[0] === 'S') { const m = vals(slot); if (!m.includes(k)) { const x = SCH[+slot.slice(1)]; m.push(k); (x.names = x.names || {})[k] = NAME(k); saveSchools(); } draw(slot); return; } if (slot === 'M') { if (!S.M.includes(k)) S.M.push(k); } else S[slot] = k; sel = null; draw(slot === 'M' ? 'M' : ''); }
  function unchoose(slot, k) { if (slot[0] === 'S') { const m = vals(slot), i = m.indexOf(k); if (i >= 0) { m.splice(i, 1); saveSchools(); } draw(slot); return; } if (slot === 'M') S.M = S.M.filter(x => x !== k); else S[slot] = ''; sel = null; draw(slot); }

  // Shared people on one axis: left = A cites more, right = B cites more; a bubble's size = the smaller of the two counts.
  function splitChart(rows, an, bn) {
    const H = 22, W = 760, x0 = 230, x1 = 740, mid = (x0 + x1) / 2, top = 34, mx = rows.reduce((m, r) => Math.max(m, r.min), 1);
    let s = `<svg viewBox="0 0 ${W} ${top + rows.length * H + 8}" style="width:100%;max-width:${W}px;display:block" role="img" aria-label="Shared people by who cites them more">`
      + `<text x="${x0}" y="14" font-size="11" fill="var(--acc)">10× ${esc(an)}</text><text x="${mid}" y="14" font-size="11" text-anchor="middle" fill="var(--mute)">equal</text><text x="${x1}" y="14" font-size="11" text-anchor="end" fill="var(--dn)">10× ${esc(bn)}</text>`
      + `<line x1="${mid}" x2="${mid}" y1="20" y2="${top + rows.length * H}" stroke="var(--line)"/>`;
    rows.forEach((r, i) => {
      const y = top + i * H + H / 2, x = mid + logRatio(r.a, r.b) * (x1 - mid), q = 4 + 8 * Math.sqrt(r.min / mx);
      s += `<g><title>${esc(r.name)}: ${esc(an)} ${r.a}, ${esc(bn)} ${r.b}</title><text x="${x0 - 8}" y="${y + 4}" font-size="12" text-anchor="end" fill="var(--ink)">${esc(r.name.slice(0, 28))}</text>`
        + `<path d="M${x},${y - q} A${q},${q} 0 0 0 ${x},${y + q}Z" fill="var(--acc)"/><path d="M${x},${y - q} A${q},${q} 0 0 1 ${x},${y + q}Z" fill="var(--dn)"/></g>`;
    });
    return s + '</svg>';
  }

  // Columns: Person, A events, B events, Min (desc), Sum, Held. Only-A / only-B lists reuse it without Min.
  function table(rows, an, bn, withMin) {
    if (!rows.length) return '<p class="cu-lead">None.</p>';
    return `<table style="width:100%;border-collapse:collapse"><tr><th align="left">Person</th><th>${esc(an)} events</th><th>${esc(bn)} events</th>${withMin ? '<th>Min ↓</th>' : ''}<th>Sum</th><th>Held</th></tr>`
      + rows.map(r => `<tr style="border-top:1px solid var(--line)"><td>${esc(r.name)}</td><td align="center">${r.a}</td><td align="center">${r.b}</td>${withMin ? `<td align="center">${r.min}</td>` : ''}<td align="center">${r.sum}</td><td align="center">${r.held ? 'yes' : ''}</td></tr>`).join('') + '</table>';
  }

  const RANK = ['central', 'substantive', 'supporting', 'passing'];
  const grid = (cols, rows) => rows.length ? `<div style="overflow:auto"><table style="width:100%;border-collapse:collapse"><tr>${cols.map((c, i) => `<th${i ? '' : ' align="left"'}>${esc(c)}</th>`).join('')}</tr>${rows.join('')}</table></div>` : '<p class="cu-lead">Nothing to show yet.</p>';
  const row = (cells, attrs) => `<tr ${attrs || ''} style="border-top:1px solid var(--line)${attrs ? ';cursor:pointer' : ''}">${cells.map((c, i) => `<td${i ? ' align="center"' : ''}>${c}</td>`).join('')}</tr>`;
  const open1 = (id, pg, cls) => `class="cu-e${cls ? ' ' + cls : ''}" data-id="${esc(id)}" data-p="${pg || 1}" tabindex="0" role="link"`;  // Enter opens it too (keydown handler in init)
  const span = (a, b) => a >= 9999 ? '?' : a === b ? a : a + '–' + b;
  const tally = (ev, f) => { const c = {}; ev.forEach(e => { if (e[f]) c[e[f]] = (c[e[f]] || 0) + 1; }); return Object.entries(c).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k.replace('_', ' ')} ${n}`).join(', '); };
  const dot = l => `<i style="display:inline-block;width:10px;height:10px;border-radius:5px;background:${COL[l]}"></i> ${l}`;
  const lead = s => `<p class="cu-lead">${s}</p>`;
  // A text's units: its PDF outline when it has 2 or more entries and 3 pages or more for each, else about 12 blocks of 5 pages or more. null = still reading.
  const MAPU = {};
  async function loadUnits(id) {
    if (id in MAPU) return; MAPU[id] = null; await null;  // never draw inside the draw that asked
    let o = { pages: 0, items: [] };
    try { if (root.readerOutline) o = await root.readerOutline(id) || o; } catch (e) { /* no PDF on disk: page blocks */ }
    const last = Math.max(o.pages || 0, ...entriesOf(D.citations, id).map(e => Number(e.p) || 0), 1), ol = (o.items || []).length >= 2 && o.items.length <= last / 3, w =  // an outline with an entry for every page is no chapter list
      Math.max(5, Math.ceil(last / 12 / 5) * 5);  // about 12 page blocks
    MAPU[id] = { outline: ol, items: ol ? o.items : Array.from({ length: Math.ceil(last / w) }, (_, i) => ({ title: `pp. ${i * w + 1}–${Math.min(last, i * w + w)}`, from: i * w + 1 })) };
    if (S.mode === 'map' && E.id === id) render();
  }
  const heat = n => n >= 16 ? 55 : n >= 8 ? 46 : n >= 4 ? 36 : n >= 2 ? 26 : 16;  // % of the accent in a cell; 55% keeps the dark-theme text at 4.79:1
  const VIEW = {
    schools() {
      const on = SCH.filter(x => x.on && x.members.length);
      const busy = !!SJ.on, chips = ks => ks.map(k => `<span class="cu-c">${esc(NAME(k))}</span>`).join('');
      let h = lead('Group the persons your texts cite. Tick two or more schools to find the texts between them.')
        + `<form id="cu-sf" class="cu-act"><label class="cu-field">New school<input name="name" maxlength="80" autocomplete="off" placeholder="For example: Developmental state"></label><button type="submit" class="cu-btn pri">Add school</button>`
        + (SJ.on === 'schools' ? `<button type="button" class="cu-btn" data-sj-stop="1">Stop</button><span class="cu-lead" role="status">Asking the AI…</span>` : `<button type="button" class="cu-btn" data-sj="1"${busy ? ' disabled' : ''}>Suggest schools with AI</button>`) + `</form>`
        + (SJ.msg ? `<p class="cu-lead" role="status">${esc(SJ.msg)}</p>` : '')
        + (SJ.sug.length ? `<div class="cu-ai"><h3>Suggested by the AI</h3>${SJ.sug.map((x, j) => `<div class="cu-sug"><div class="cu-act"><b>${esc(x.name)}</b><span class="cu-lead">${pl(x.members.length, 'person')}</span><button type="button" class="cu-btn sm pri" data-sga="${j}">Add school</button><button type="button" class="cu-btn sm" data-sgd="${j}">Drop</button></div><div class="cu-box">${chips(x.members)}</div></div>`).join('')}</div>` : '')
        + SCH.map((x, i) => `<div class="cu-school"><div class="cu-act"><label class="cu-tick"><input type="checkbox" data-sck="${i}"${x.on ? ' checked' : ''}><b>${esc(x.name)}</b><span>${pl(x.members.length, 'person')}</span></label>`
          + (SJ.on === x.name ? `<button type="button" class="cu-btn sm" data-sj-stop="1">Stop</button>` : `<button type="button" class="cu-btn sm" data-sm="${i}"${busy ? ' disabled' : ''}>Suggest members</button>`)
          + (SDEL === i ? `<button type="button" class="cu-btn sm del" data-scyes="${i}">Delete it</button><button type="button" class="cu-btn sm" data-scno="1">Keep</button>` : `<button type="button" class="cu-btn sm del" data-scdel="${i}">Delete</button>`)
          + `</div>${pk('S' + i, 'Persons', 'Search and add persons', true)}`
          + (SJ.mem[x.name] ? `<div class="cu-sug"><div class="cu-act"><span class="cu-lead">The AI suggests:</span><button type="button" class="cu-btn sm pri" data-sma="${i}">Add all ${SJ.mem[x.name].length}</button><button type="button" class="cu-btn sm" data-smd="${i}">Drop</button></div><div class="cu-box">${SJ.mem[x.name].map(k => `<button type="button" class="cu-c cu-add" data-smk="${i}" data-k="${esc(k)}" aria-label="Add ${esc(NAME(k))}">+ ${esc(NAME(k))}</button>`).join('')}</div></div>` : '')
          + `</div>`).join('');
      if (on.length < 2) return h + (SCH.length ? lead('Tick two or more schools that have persons.') : '');
      const rows = bridges(D, on);
      if (!rows.length) return h + lead('No text in your Library cites two of these schools yet.');
      return h + `<h3>Texts that cite ${on.length > 2 ? 'two or more of ' : ''}${on.map(x => esc(x.name)).join(on.length > 2 ? ', ' : ' and ')}</h3>` + lead('Balance 100% means the text cites each school equally often.')
        + grid(['Text', ...on.map(x => x.name), 'Balance ↓', 'Mentions'], rows.slice(0, 200).map(r => row([esc(title(r.id)), ...r.per.map((n, i) => n ? `${n} <span style="color:var(--mute)">(${pl(r.persons[i], 'person')})</span>` : ''), Math.round(r.balance * 100) + '%', r.n], open1(r.id, r.p))));
    },
    map() {
      editTarget();
      const U = MAPU[E.id];
      if (!U) { loadUnits(E.id); return lead('Reading the chapter list…'); }
      const m = personMap(D, E.id, U.items), byT = (a, b) => b.text - a.text || b.notes - a.notes || a.name.localeCompare(b.name);
      if (!m.rows.length) return lead('No citations in this text yet. Add some in Add or edit.');
      const into = PI.intro[E.id] || {}, kind = r => PI.kinds[r.key] || '', K = S.mapKind || '';
      const shown = m.rows.filter(r => !K || (K === '?' ? !kind(r) : kind(r) === K));
      const rows = shown.sort(S.mapSort === 'entrance' ? (a, b) => (a.first < 0) - (b.first < 0) || a.first - b.first || byT(a, b) : byT), inText = m.rows.filter(r => r.text).length;
      const vis = m.units.map((_, i) => i).filter(i => m.rows.some(r => r.cells[i].t || r.cells[i].n));  // a title page or an index names nobody: no column
      const perU = vis.map(i => m.rows.filter(r => r.cells[i].t).length), newU = vis.map(i => m.rows.filter(r => r.first === i).length);
      const th = x => `<th class="cu-mh" title="${esc(x.title)} (from PDF p. ${x.from})"><span ${open1(E.id, x.from)}>${esc(x.title.slice(0, 28))}</span></th>`;
      const cell = (r, c, i) => {
        if (!c.t && !c.n) return '<td></td>';
        const noi = i === r.first && into[r.key] === 0, tip = `${r.name}: ${c.t} in the text, ${c.n} in the notes, from p. ${c.p}${i === r.first ? (noi ? '. First named here, with no word of who they are' : '. First named here') : ''}`;
        return `<td><span ${open1(E.id, c.p, 'cu-mc' + (i === r.first ? ' cu-new' : '') + (noi ? ' cu-noi' : ''))} aria-label="${esc(tip)}" title="${esc(tip)}"${c.t ? ` style="background:color-mix(in srgb,var(--acc) ${heat(c.t)}%,transparent)"` : ''}>${c.t || '○'}</span></td>`;
      };
      const chipB = (attr, v, cur, l) => `<button type="button" class="cu-btn sm${cur === v ? ' pri' : ''}" ${attr}="${v}" aria-pressed="${cur === v}">${l}</button>`;
      const counts = Object.keys(KINDS).map(k => [k, m.rows.filter(r => kind(r) === k).length]).filter(([, n]) => n), untagged = m.rows.filter(r => !kind(r)).length;
      return `<div class="cu-stats"><div><b>${m.rows.length}</b>persons named</div><div><b>${inText}</b>in the text</div><div><b>${m.rows.length - inText}</b>in the notes only</div><div><b>${vis.length}</b>${U.outline ? 'chapters' : 'page blocks'}</div></div>`
        + mapBox(E.id, m.rows)
        + `<div class="cu-act" role="group" aria-label="Order and filter">${chipB('data-mapsort', 'text', S.mapSort || 'text', 'Most mentioned')}${chipB('data-mapsort', 'entrance', S.mapSort || 'text', 'In order of entrance')}`
        + (counts.length ? `<span class="cu-sep" aria-hidden="true"></span>${chipB('data-mapkind', '', K, `All ${m.rows.length}`)}${counts.map(([k, n]) => chipB('data-mapkind', k, K, `${KINDS[k]} ${n}`)).join('')}${untagged ? chipB('data-mapkind', '?', K, `Not sorted ${untagged}`) : ''}` : '') + '</div>'
        + `<div class="cu-legend"><span><i class="cu-mc" style="background:color-mix(in srgb,var(--acc) 42%,transparent)">4</i>mentions in the text</span><span><i class="cu-mc">○</i>notes only</span><span><i class="cu-mc cu-new"></i>first named here</span>${Object.keys(into).length ? '<span><i class="cu-mc cu-new cu-noi"></i>first named, not introduced</span>' : ''}${U.outline ? '' : '<span>Columns are page blocks: this PDF has no chapter list.</span>'}</div>`
        + `<div class="cu-map"><table><thead><tr><th></th><th>Text</th>${vis.map(i => th(m.units[i])).join('')}<th>Notes</th><th>Units</th></tr>`
        + `<tr class="cu-sub"><td>Persons in the text</td><td></td>${perU.map(n => `<td>${n || ''}</td>`).join('')}<td></td><td></td></tr><tr class="cu-sub"><td>New there</td><td></td>${newU.map(n => `<td>${n || ''}</td>`).join('')}<td></td><td></td></tr></thead>`
        + `<tbody>${rows.slice(0, 300).map(r => `<tr><td class="cu-mn" style="font-size:${r.text >= 20 ? 15 : r.text >= 5 ? 14 : 13}px">${esc(r.name)}${kind(r) && kind(r) !== 'thinker' ? ` <span class="cu-kind">${esc(kind(r))}</span>` : ''}</td><td>${r.text}</td>${vis.map(i => cell(r, r.cells[i], i)).join('')}<td>${r.notes || ''}</td><td>${r.units}</td></tr>`).join('')}</tbody></table></div>`
        + (rows.length > 300 ? lead(`Showing 300 of ${rows.length}.`) : '');
    },
    people(A) {
      const rows = universe(D, A).sort((a, b) => RANK.indexOf(a.level) - RANK.indexOf(b.level) || b.n - a.n);
      return lead(`${esc(D.names[A])} cites ${rows.length} people, deepest engagement first.`) + grid(['Person', 'Depth of engagement ↓', 'Citations', 'In texts', 'Works cited', 'First–last cited', 'Held', 'How cited'],
        rows.slice(0, 300).map(p => row([esc(p.name), dot(p.level), p.n, p.texts, p.works, span(p.first, p.last), D.held.has(p.key) ? 'yes' : '', esc(tally(p.events, 'how'))])));
    },
    works(A) {
      const m = new Map();
      universe(D, A).forEach(p => p.events.forEach(e => {
        const w = m.get(e.wk) || { name: p.name, key: p.key, year: e.year, title: '', n: 0, texts: new Set(), first: 9999, last: 0 };
        w.n++; w.texts.add(e.id); if (!w.title && e.title) w.title = e.title;
        if (e.cy < w.first) w.first = e.cy; if (e.cy < 9999 && e.cy > w.last) w.last = e.cy; m.set(e.wk, w);
      }));
      const rows = [...m.values()].sort((a, b) => b.n - a.n);
      return lead(`${esc(D.names[A])} cites ${rows.length} works. Two editions of one book can show as two rows.`)
        + grid(['Work', 'Person', 'Year', 'Citations', 'In texts', 'First–last cited', 'Held'], rows.slice(0, 300).map(w => row([esc(w.title || '(no title given)'), esc(w.name), esc(w.year), w.n, w.texts.size, span(w.first, w.last), D.held.has(w.key) ? 'yes' : ''])));
    },
    timeline(A) {
      const rows = universe(D, A), ev = rows.flatMap(p => p.events.map(e => ({ k: p.key, cy: e.cy }))).filter(e => e.cy < 9999);
      if (!ev.length) return lead('None of this author’s texts has a year in the Library, so there is no timeline.');
      const ys = [...new Set(ev.map(e => e.cy))].sort((a, b) => a - b), x0 = 190, x1 = 740, xs = y => ys.length === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * ys.indexOf(y) / (ys.length - 1);
      const per = {}; ev.forEach(e => { per[e.cy] = (per[e.cy] || 0) + 1; });
      const mx = Math.max(...Object.values(per)), bh = 90, top = rows.slice(0, 12), H = bh + 50 + top.length * 22 + 10, every = Math.ceil(ys.length / 14);
      let s = `<svg viewBox="0 0 760 ${H}" style="width:100%;max-width:760px;display:block" role="img" aria-label="Citations by year of the citing text">`;
      ys.forEach((y, i) => {
        const h = per[y] / mx * bh, x = xs(y);
        s += `<rect x="${(x - 8).toFixed(1)}" y="${(bh + 10 - h).toFixed(1)}" width="16" height="${h.toFixed(1)}" fill="var(--acc)"><title>${y}: ${per[y]} citations</title></rect>`;
        if (i % every === 0) s += `<text x="${x.toFixed(1)}" y="${bh + 24}" font-size="10" text-anchor="middle" fill="var(--mute)">${y}</text>`;
      });
      s += `<text x="8" y="${bh + 10}" font-size="11" fill="var(--mute)">citations per year of the citing text</text>`;
      top.forEach((p, i) => {
        const y = bh + 48 + i * 22, c = {}; p.events.forEach(e => { if (e.cy < 9999) c[e.cy] = (c[e.cy] || 0) + 1; });
        const m = Math.max(1, ...Object.values(c));
        s += `<text x="${x0 - 12}" y="${y + 4}" font-size="12" text-anchor="end" fill="var(--ink)">${esc(p.name.slice(0, 26))}</text><line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" stroke="var(--line)"/>`;
        Object.entries(c).forEach(([yr, n]) => { s += `<circle cx="${xs(+yr).toFixed(1)}" cy="${y}" r="${(3 + 6 * Math.sqrt(n / m)).toFixed(1)}" fill="${COL[p.level]}"><title>${esc(p.name)}, ${yr}: ${n}</title></circle>`; });
      });
      return lead(`Citations by the year of ${esc(D.names[A])}’s texts, with the 12 people cited most.`) + s + '</svg>';
    },
    texts(A) {
      const st = root.CITATION_STATS || {};
      return lead(`${esc(D.names[A])}’s texts that have citations. Click one to open it.`)
        + grid(['Text', 'Year', 'Citations', 'Found by AI', 'Pages', 'Roles'], D.byAuthor[A].map(id => {
          const s = st[id] || {}, ev = D.citations[id] || [];
          return row([esc(title(id)), esc((D.items[id].meta || {}).year || ''), ev.length, s.raw == null ? '' : s.raw, s.pages == null ? '' : s.pages, esc(tally(ev, 'role'))], open1(id, 1));
        }));
    },
    ledger(A) {
      const rows = universe(D, A);
      return lead(`Every citation by ${esc(D.names[A])}, grouped by person. Click a place to open the PDF there.`)
        + rows.slice(0, 60).map(p => `<details style="border-top:1px solid var(--line);padding:4px 0"><summary style="cursor:pointer">${esc(p.name)} <span style="color:var(--mute)">${p.n} events, ${p.texts} texts, ${span(p.first, p.last)}</span></summary>`
          + p.events.slice().sort((a, b) => a.cy - b.cy || a.p - b.p).map(e => `<div ${open1(e.id, e.p)} style="padding:4px 0 4px 16px"><b>${esc(title(e.id).slice(0, 80))}</b> · p.${e.p} · ${esc(e.loc)}${e.role ? ' · ' + esc(e.role.replace('_', ' ')) : ''}${e.how ? ' · ' + esc(e.how.replace('_', ' ')) : ''}<br><span style="color:var(--mute)">${esc(e.snippet)}</span></div>`).join('') + '</details>').join('');
    },
    coverage() {
      const A = S.M;
      if (A.length < 2) return lead('Add two or more authors to see which texts cite them.');
      const c = coverage(D, A), N = A.length;
      if (!c.rows.length) return lead('No other text cites these authors yet.');
      let h = lead(`${c.rows.length} texts cite at least one of these ${N} authors, grouped by how many of them they cite.`);
      for (let k = N; k >= 1; k--) {
        const g = c.groups[k]; if (!g) continue;
        h += `<h3>${k} of ${N} authors (${g.length} text${g.length > 1 ? 's' : ''})</h3>` + grid(['Text', ...A.map(a => D.names[a].split(',')[0]), 'Cites', 'Mentions'],
          g.slice(0, 25).map(r => row([esc(title(r.id)), ...A.map(a => r.per[a] || ''), r.authors, r.n], open1(r.id, (D.citations[r.id].find(e => D.keysOf(e.author).some(x => A.includes(x))) || {}).p))))
          + (g.length > 25 ? `<p class="cu-lead">${g.length - 25} more in this group.</p>` : '');
      }
      return h;
    },
    check() {
      const st = root.CITATION_STATS || {}, copies = new Set(Object.keys(root.CITATION_DUPS || {}).filter(i => D.items[i])), ids = Object.keys(st).filter(i => D.items[i] && !copies.has(i)), lib = Object.keys(D.items).length - copies.size;
      const man = root.CITATIONS_MANUAL || {}, by = w => { const t = Object.keys(man).filter(i => D.items[i] && man[i].some(e => e.by === w)); return { t: t.length, n: t.reduce((s, i) => s + man[i].filter(e => e.by === w).length, 0) }; }, mine = by('you'), ai = by('ai');
      const sum = f => ids.reduce((s, i) => s + (st[i][f] || 0), 0), raw = sum('raw'), kept = sum('kept'), none = ids.filter(i => !st[i].kept);
      return lead(`Read by the AI: ${ids.length} of ${lib} Library texts. Not read yet: ${lib - ids.length}.${copies.size ? ` Duplicate copies counted once: ${copies.size}.` : ''}`)
        + lead(`Kept ${kept} of ${raw} found${raw ? ' (' + Math.round(kept / raw * 100) + '%)' : ''}: a citation stays only if its quote is on its page.`)
        + lead(`${Math.round(sum('secs') / 60)} minutes over ${pl(sum('chunks'), 'request')}.${mine.n ? ` Yours: ${pl(mine.n, 'citation')} in ${pl(mine.t, 'text')}.` : ''}${ai.n ? ` AI in the app: ${pl(ai.n, 'citation')} in ${pl(ai.t, 'text')}.` : ''}`)
        + `<h3>Texts with no citations (${none.length})</h3>` + (none.length ? grid(['Text', 'Pages', 'Requests'], none.slice(0, 100).map(i => row([esc(title(i)), st[i].pages, st[i].chunks]))) : '<p class="cu-lead">None.</p>');
    },
    edit() {
      const ids = editTarget();
      if (!ids.length) return lead('Add readings to the Library first.');
      const ev = D.citations[E.id] || [], f = E.i >= 0 && ev[E.i] ? ev[E.i] : { p: lastPage(E.id), loc: 'text', ...E.pre };
      const opt = (v, cur, label) => `<option value="${esc(v)}"${v === (cur || '') ? ' selected' : ''}>${esc(label || v.replace('_', ' ') || '(none)')}</option>`;
      const fld = (n, label, extra) => `<label>${label}<input name="${n}" value="${esc(f[n] == null ? '' : f[n])}" ${extra || ''}></label>`;
      return lead('Add a citation from this text. The other views show it at once.') + aiBox()
        + (authorsOf(D.items[E.id]).length ? '' : lead('This text has no author in the Library, so its citations stay out of the author views.'))
        + `<form id="cu-f" class="cu-form" data-k="${esc(E.id + '|' + E.i)}" novalidate>${fld('p', 'Page', 'type="number" min="1" required')}`
        + `<label>Where<select name="loc">${['text', 'footnote', 'endnote', 'bibliography'].map(v => opt(v, f.loc)).join('')}</select></label>`
        + fld('author', 'Cited author', 'required placeholder="Surname, First"') + fld('year', 'Year', 'inputmode="numeric"') + fld('title', 'Title of the cited work')
        + `<label>Role<select name="role">${['', 'builds_on', 'criticizes', 'defines', 'evidence', 'subject', 'answers', 'cites'].map(v => opt(v, f.role)).join('')}</select></label>`
        + `<label>How cited<select name="how">${['', 'explicit', 'parenthetical', 'not_named'].map(v => opt(v, f.how)).join('')}</select></label>`
        + `<label class="wide">Quote from the page<textarea name="snippet" rows="2">${esc(f.snippet || '')}</textarea></label>`
        + `<div class="cu-act"><button type="submit" class="cu-btn pri">${E.i >= 0 ? 'Save changes' : 'Add citation'}</button><button type="button" class="cu-btn" data-fill="1">Fill with AI</button>${E.i >= 0 ? '<button type="button" class="cu-btn" data-cancel="1">Cancel</button>' : ''}<span id="cu-msg" role="status"></span></div></form>`
        + (ev.length ? `<h3>${pl(ev.length, 'citation')} in this text</h3>` : lead('No citations in this text yet.'))
        + (!ev.length ? '' : grid(['Cited author', '', 'Page', 'Where', 'Year', 'Title', 'Quote'], ev.map((e, i) => [e, i]).sort((a, b) => a[0].p - b[0].p).map(([e, i]) => row([  // actions second: a narrow column clips the last columns
          esc(e.author) + (e.by === 'you' ? ' <span style="color:var(--mute)">(yours)</span>' : e.by === 'ai' ? ' <span style="color:var(--mute)">(AI)</span>' : ''), `<span style="white-space:nowrap"><button type="button" class="cu-btn sm" data-ed="${i}">Edit</button> ${DELI === i ? `<button type="button" class="cu-btn sm del" data-del-yes="${i}">Delete it</button> <button type="button" class="cu-btn sm" data-del-no="1">Keep</button>` : `<button type="button" class="cu-btn sm del" data-del="${i}">Delete</button>`}</span>`,
          e.p, esc(e.loc), esc(e.year), esc((e.title || '').slice(0, 60)), `<span style="color:var(--mute)">${esc((e.snippet || '').slice(0, 90))}</span>`]))));
    }
  };
  const E = { id: '', i: -1, pre: null };  // the text being edited, the citation index in the form (-1 = a new one), reader prefill
  let DELI = -1, shownId = '';  // the row asking "delete it?", and the text it belongs to
  const onView = () => document.body.classList && document.body.classList.contains('cite');
  // The Citations tab: it takes the middle column, so the reader stays open beside it.
  api.view = () => { if (!D) { D = api.data(); S.A = D.keys[0] || ''; } if ($('cu-head')) draw(''); };
  // From the reader: open the Add or edit view on this reading, with page and quote filled in.
  api.add = (id, page, quote) => {
    const f = $('cu-f'), auto = () => { if (quote && D.items[id] && root.pywebview && root.pywebview.api && root.pywebview.api.ai_chat) fillForm(); };  // a quote from the reader fills the rest by itself
    id = (root.CITATION_DUPS || {})[id] || id;
    if (onView() && S.mode === 'edit' && E.id === id && E.i < 0 && f && f.elements) {  // already open: keep what you typed
      f.elements.p.value = page || 1; if (quote) f.elements.snippet.value = quote; f.elements.author.focus(); auto(); return;
    }
    S.mode = 'edit'; E.id = id; E.i = -1; E.pre = { p: page || 1, snippet: quote || '' };
    if (f && f.dataset) f.dataset.k = '';  // the new page and quote replace what the old form held
    if (typeof root.show === 'function') root.show('cite'); else api.view();
    const g = $('cu-f'); if (g && g.elements) g.elements.author.focus();
    if (!D.items[id]) note('This PDF is not in the Library. Add it there to save citations.');
    auto();
  };
  const lastPage = id => { try { return JSON.parse(localStorage.getItem('cv:lastpg') || '{}')[id] || 1; } catch (e) { return 1; } };  // the page the reader was on
  const note = s => { const m = $('cu-msg'); if (m) m.textContent = s; };
  let saving = Promise.resolve();

  // ---- Read this PDF with AI: optional, the hand form stays the main way in ----
  // Same prompt and the same rule as tools/extract_citations.py: the model proposes, the page decides.
  const PROMPT = "You extract citations from pages of a scholarly text. Pages are marked '=== PAGE n ==='. "
    + "List every place the text cites another work or person's work: in-text (Author Year), footnotes, endnotes, and each entry of a bibliography. "
    + 'Reply with ONLY a JSON array, no prose. Each item: {"p": <page number from the marker>, "loc": "text"|"footnote"|"endnote"|"bibliography", '
    + '"author": "<cited author surname, first name or initials as printed>", "year": "<year or empty>", "title": "<short title or empty>", '
    + '"snippet": "<an exact 5-15 word string copied from that page that holds the citation>", "how": "explicit"|"parenthetical"|"not_named", '
    + '"role": "builds_on"|"criticizes"|"defines"|"evidence"|"subject"|"answers"|"cites", "note": "<footnote or endnote number, else empty>"}. '
    + '"how": explicit = the author is named in the sentence; parenthetical = author-year in brackets or a short in-text pointer; not_named = a footnote, endnote or bibliography entry with no mention in the prose. '
    + '"role" = the one best fit for what the citing text does with the work (cites if it only gives a reference). '
    + 'One item per cited work per place. Several authors of one work: one item for each author. Do not invent. If the pages have no citations, reply [].';
  const ROLES = ['builds_on', 'criticizes', 'defines', 'evidence', 'subject', 'answers', 'cites'], HOWS = ['explicit', 'parenthetical', 'not_named'];
  function partsOf(pages, size = 9000) {  // 2-3 pages per request, like the script; a page over 9000 characters goes alone
    const out = []; let cur = [], n = 0;
    pages.forEach(([p, t]) => { if (!t.trim()) return; if (cur.length && n + t.length > size) { out.push(cur); cur = []; n = 0; } cur.push([p, t]); n += t.length; });
    if (cur.length) out.push(cur);
    return out;
  }
  function parseList(text) {  // a cut-off reply still gives back its complete items
    const a = text.indexOf('['), b = text.lastIndexOf(']');
    if (a >= 0 && b > a) { try { const v = JSON.parse(text.slice(a, b + 1)); if (Array.isArray(v)) return v; } catch (e) {} }
    const items = (text.match(/\{[^{}]*\}/g) || []).map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean);
    return items.length || /\[\s*\]/.test(text) ? items : null;
  }
  function keep(events, part) {
    const page = Object.fromEntries(part.map(([p, t]) => [p, squash(t)]));
    return events.filter(e => e && typeof e === 'object').map(e => ({ e, p: Number(e.p), q: squash(e.snippet) }))
      .filter(x => Number.isInteger(x.p) && x.q.length >= 8 && (page[x.p] || '').includes(x.q))
      .map(({ e, p }) => ({ p, loc: ['text', 'footnote', 'endnote', 'bibliography'].includes(e.loc) ? e.loc : 'text', author: String(e.author || '').trim(), year: String(e.year || '').trim(),
        title: String(e.title || '').trim(), snippet: String(e.snippet).trim(), how: HOWS.includes(e.how) ? e.how : '', role: ROLES.includes(e.role) ? e.role : '', note: String(e.note || '').trim(), by: 'ai' }))
      .filter(e => keysOf(e.author).length);  // unlike the script: an entry with no author joins nobody, so it is dropped
  }
  const AI = { id: '', on: false, stop: false, done: 0, total: 0, kept: 0, raw: 0, msg: '', ask: false, scope: 'page', pg: 1, from: 1, to: 1 };
  const reader = () => (typeof root.readerInfo === 'function' && root.readerInfo()) || { id: '', pages: 0, page: 1 };
  function aiSpan(r) {  // [from, to] of the pages the AI will read
    const last = Math.max(1, r.pages || 1), c = n => Math.max(1, Math.min(last, Math.round(+n) || 1));
    return AI.scope === 'all' ? [1, last] : AI.scope === 'range' ? [c(Math.min(AI.from, AI.to)), c(Math.max(AI.from, AI.to))] : [c(AI.pg), c(AI.pg)];  // the page named in the choice, even if the reader moved on
  }
  const aiCost = r => { const [a, b] = aiSpan(r), n = b - a + 1; return `${pl(n, 'page')}, about ${pl(Math.max(1, Math.round(n / 3.4)), 'request')}.`; };
  function aiStatus() {
    if (!AI.on) return AI.msg || 'Finds the citations on the pages you pick. Keeps one only if its quote is on that page.';
    const of = AI.id === E.id ? '' : ` (${esc(title(AI.id).slice(0, 60))})`;
    return AI.total ? `Reading part ${Math.min(AI.done + 1, AI.total)} of ${AI.total}${of}. ${pl(AI.kept, 'citation')} kept so far.` : `Opening the PDF${of}…`;
  }
  function aiBox() {
    const msg = `<p id="cu-ai-msg" class="cu-lead" role="status">${aiStatus()}</p>`, r = reader();
    if (AI.on) return `<div class="cu-ai"><div class="cu-act"><button type="button" class="cu-btn" data-ai-stop="1">Stop</button>${AI.total ? `<progress id="cu-ai-bar" max="${AI.total}" value="${AI.done}"></progress>` : ''}</div>${msg}</div>`;
    if (r.id !== E.id || !r.pages) return `<div class="cu-ai"><div class="cu-act"><button type="button" class="cu-btn" data-ai-open="1">Open in the reader</button><span class="cu-lead">Read with AI works on the PDF open in the reader.</span></div></div>`;
    if (!AI.ask) return `<div class="cu-ai"><div class="cu-act"><button type="button" class="cu-btn" data-ai="1">Read with AI</button></div>${msg}</div>`;
    const o = (v, l) => `<option value="${v}"${AI.scope === v ? ' selected' : ''}>${l}</option>`, [a, b] = aiSpan(r);
    return `<div class="cu-ai"><div class="cu-ai-ask"><label class="cu-field">Pages<select id="cu-ai-scope">${o('page', `This page (p. ${AI.pg})`)}${o('range', 'A range of pages')}${o('all', `The whole PDF (${r.pages} pages)`)}</select></label>`
      + (AI.scope === 'range' ? `<label class="cu-field">From<input id="cu-ai-from" type="number" min="1" max="${r.pages}" value="${a}"></label><label class="cu-field">To<input id="cu-ai-to" type="number" min="1" max="${r.pages}" value="${b}"></label>` : '')
      + `</div><p id="cu-ai-cost" class="cu-lead">${aiCost(r)}</p><div class="cu-act"><button type="button" class="cu-btn pri" data-ai-go="1">Start</button><button type="button" class="cu-btn" data-ai-cancel="1">Cancel</button></div></div>`;
  }
  const aiPaint = () => { const m = $('cu-ai-msg'), b = $('cu-ai-bar'); if (m) m.innerHTML = aiStatus(); if (b) b.value = AI.done; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // One request to the app's AI connection (the model picked in Ask AI), answered with a JSON list.
  async function ask(system, user, stopped) {
    const a = root.pywebview && root.pywebview.api, model = (document.getElementById('aimodel') || {}).value || '';
    if (!a || !a.ai_chat) return { error: 'needs the desktop app' };
    const msgs = JSON.stringify([{ role: 'system', content: system }, { role: 'user', content: user }]);
    let last = '';
    for (const wait of [0, 3000, 9000]) {  // empty replies, rate limits and bad JSON get two more tries
      if (wait) await sleep(wait);
      if (stopped()) return { stopped: true };
      let r; try { r = await a.ai_chat(msgs, model); } catch (e) { r = { error: String(e) }; }
      if (r && r.ok) { const v = parseList(String(r.text || '')); if (v) return { ev: v }; last = 'the AI did not answer with a list'; }
      else last = (r && r.error) || 'no answer';
    }
    return { error: last };
  }
  const askPart = part => ask(PROMPT, part.map(([p, t]) => `=== PAGE ${p} ===\n${t}`).join('\n\n'), () => AI.stop);
  // ---- Fill the form with AI: the quote is yours, the AI reads its page for the rest ----
  const FILL = "You fill in one citation form. You get a page of a scholarly text (marked '=== PAGE n ===') and QUOTE, an exact string from that page that holds a citation. "
    + 'Reply with ONLY a JSON array with ONE item: {"loc": "text"|"footnote"|"endnote"|"bibliography", "author": "<cited author surname, first name or initials as printed>", "year": "<year or empty>", "title": "<title or empty>", '
    + '"how": "explicit"|"parenthetical"|"not_named", "role": "builds_on"|"criticizes"|"defines"|"evidence"|"subject"|"answers"|"cites"}. '
    + 'The citation is the work the quote cites, not the text it sits in. Take the year and title from the page (a footnote or bibliography entry on it often gives them). Leave a field empty if the page does not show it. Do not invent. If the quote cites nothing, reply [].';
  let filling = false;
  async function fillForm() {
    const f = $('cu-f'); if (!f || !f.elements || filling) return;
    const k = f.dataset.k, quote = String(f.elements.snippet.value || '').trim(), p = Math.max(1, Math.round(+f.elements.p.value) || 1), id = E.id;
    if (!quote) return note('Select or type the quote first.');
    const NAMES = ['p', 'snippet', 'loc', 'how', 'role', 'author', 'year', 'title'], was = Object.fromEntries(NAMES.map(n => [n, (f.elements[n] || {}).value]));
    let got;
    filling = true; note('Filling in…');
    try {
      let page = ''; try { page = ((await root.readerPages(id, p, p))[0] || [])[1] || ''; } catch (e) { /* no page text: the quote alone */ }
      got = await ask(FILL, `=== PAGE ${p} ===\n${page.slice(0, 9000)}\n\nQUOTE: ${quote}`, () => false);
    } finally { filling = false; }
    const g = $('cu-f'); if (!g || !g.elements || g.dataset.k !== k || was.p !== g.elements.p.value || was.snippet !== g.elements.snippet.value) return note('Not filled: the form changed.');  // the form moved on (another text, quote or page, a save) while the AI worked
    const e = got.ev && got.ev[0];
    if (!e || typeof e !== 'object' || !keysOf(String(e.author || '')).length) return note(got.error ? `The AI could not fill it: ${got.error}.` : 'The AI found no citation in this quote.');
    const put = (n, v, ok) => { v = String(v || '').trim(); if (v && (!ok || ok.includes(v)) && g.elements[n].value === was[n]) g.elements[n].value = v; };  // page and quote stay as you set them; so does a field you changed meanwhile
    put('loc', e.loc, ['text', 'footnote', 'endnote', 'bibliography']); put('how', e.how, HOWS); put('role', e.role, ROLES); put('author', e.author); put('year', e.year); put('title', e.title);
    note('Filled by the AI. Check it, then add.');
  }
  async function aiRead(id, from, to) {
    const a = root.pywebview && root.pywebview.api, done = s => { AI.on = false; AI.msg = s; render(); };
    if (!a || !a.ai_chat || typeof root.readerPages !== 'function') return done('Reading with AI needs the desktop app.');
    if (!D.items[id]) return done('This PDF is not in the Library. Add it there first.');
    Object.assign(AI, { id, on: true, ask: false, stop: false, done: 0, total: 0, kept: 0, raw: 0, msg: '' }); render();
    let pages; try { pages = await root.readerPages(id, from, to); } catch (e) { console.error('readerPages', e); return done('Could not open this PDF.'); }
    const parts = partsOf(pages);
    if (!parts.length) return done(`${from === to ? `Page ${from} has` : 'These pages have'} no text the AI can read. Scan ${from === to ? 'it' : 'them'} with OCR in the reader first.`);
    AI.total = parts.length; aiPaint(); render();
    const found = []; let next = 0, err = '';
    const worker = async () => {
      while (!AI.stop && next < parts.length) {
        const part = parts[next++], got = await askPart(part);
        if (got.stopped) break;
        if (got.error) { err = got.error; AI.stop = true; break; }
        const k = keep(got.ev, part); AI.raw += got.ev.length; AI.kept += k.length; found.push(...k); AI.done++; aiPaint();
      }
    };
    await Promise.all([worker(), worker(), worker()]);  // ponytail: 3 at a time, raise it if the provider allows more
    const seen = new Set((D.citations[id] || []).map(ckey)), fresh = found.filter(e => !seen.has(ckey(e)) && seen.add(ckey(e)));
    const dropped = AI.raw - AI.kept, how = `Added ${fresh.length}.${dropped ? ` Dropped ${dropped}: quote not on its page.` : ''}${found.length - fresh.length ? ` Already listed: ${found.length - fresh.length}.` : ''}`;
    if (err) console.error('AI read', err);
    const end = err ? `Stopped at part ${AI.done} of ${AI.total}: the AI connection failed. ${how}` : AI.done < AI.total ? `Stopped at part ${AI.done} of ${AI.total}. ${how}` : `Done. ${how}`;
    AI.on = false; AI.msg = end;
    if (fresh.length) await saveManual((D.citations[id] || []).concat(fresh), '', '', id, false); else render();  // the AI box shows the outcome
  }
  async function saveManual(list, done, cited, id = E.id, fromForm = true) {  // fromForm false: an AI merge leaves the open form alone
    root.CITATIONS_MANUAL = Object.assign({}, root.CITATIONS_MANUAL, { [id]: list });
    api.reset(); D = api.data(); delete MAPU[id];  // new pages can need new page blocks
    if (fromForm && id === E.id) { E.i = -1; E.pre = null; const f = $('cu-f'); if (f && f.dataset) f.dataset.k = ''; }  // a saved form starts empty
    render();
    const a = root.pywebview && root.pywebview.api, body = JSON.stringify(root.CITATIONS_MANUAL);
    // one save at a time, in click order: each sends the whole map, so the last to finish must be the newest
    const r = await (saving = saving.then(async () => { try { return a && a.save_citations_manual ? await a.save_citations_manual(body) : { error: 'saving needs the desktop app' }; } catch (e) { return { error: String(e) }; } }));
    if (!(r && r.ok)) { console.error('save_citations_manual', r && r.error); return note('Not saved. Your change stays until you close the app.'); }
    if (!fromForm) return;  // an AI merge reports in its own box
    // Where the entry shows up: under the author of this text, as a person that author cites.
    const owner = D.keysOf(((D.items[id] || {}).meta || {}).author).find(k => D.byAuthor[k]), k = cited && D.keysOf(cited)[0];
    const m = $('cu-msg'); if (!m) return;
    if (!k || !owner) m.textContent = done + (k ? ' It stays out of the author views: this text has no author in the Library.' : '');
    else if (k === owner) m.textContent = done + ' Self-citation: the author views leave it out.';
    else m.innerHTML = `${esc(done)} <button type="button" class="cu-link" data-goto="${esc(owner)}" data-k="${esc(k)}">Show in ${esc(D.names[owner].split(',')[0])}’s Universe</button>`;
  }
  // ---- Persons map with AI: the kind of each person, and whether the first mention says who they are ----
  const PI = { kinds: {}, intro: {} }, KINDS = { thinker: 'Thinkers', figure: 'Public figures', journalist: 'Journalists', institution: 'Institutions' };
  const loadPI = () => { try { const v = JSON.parse((ST() ? ST().get('cv:persons') : localStorage.getItem('cv:persons')) || '{}'); Object.assign(PI.kinds, v.kinds || {}); Object.assign(PI.intro, v.intro || {}); } catch (e) { /* unreadable: start empty */ } };
  const savePI = () => { const t = JSON.stringify(PI); try { if (ST()) ST().set('cv:persons', t); else localStorage.setItem('cv:persons', t); } catch (e) { /* no storage: lasts until the app closes */ } };
  const KPROMPT = 'You sort persons named in a scholarly text. For each numbered person, choose one kind: '
    + 'thinker (a scholar, theorist or writer whose ideas or research are cited), figure (a politician, official, business leader or other public actor the text discusses), '
    + 'journalist (a reporter, columnist or commentator), institution (an organization, agency or corporate author, not a person). '
    + 'The quote shows how the text cites them. Reply with ONLY a JSON array: [{"i": <number>, "kind": "thinker"|"figure"|"journalist"|"institution"}]. If unsure, use thinker.';
  const IPROMPT = 'For each numbered person you get the passage where a scholarly text first names them in its main text. '
    + 'Decide whether the passage says who the person is: a role, profession, affiliation or description (for example "the sociologist Max Weber", "Trump, then president"). '
    + 'A bare name or a bare reference such as (Weber 1922) is not an introduction. Reply with ONLY a JSON array: [{"i": <number>, "introduced": true|false}].';
  const MJ = { on: false, ask: false, stop: false, done: 0, total: 0, msg: '' };
  const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
  const firstText = (id, k) => entriesOf(D.citations, id).filter(e => !/foot|end|bibl/.test(e.loc || '') && D.keysOf(e.author).includes(k)).sort((a, b) => a.p - b.p)[0];
  function around(text, snippet, name) {  // about 600 characters of the page around the quote, else around the surname
    const t = String(text || '').replace(/\s+/g, ' '), w = String(snippet || '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    let at = w.length && w[0] ? t.search(new RegExp(w.join('\\s*'), 'i')) : -1;
    if (at < 0) { const sur = String(name || '').split(',')[0].trim().toLowerCase(); at = sur ? t.toLowerCase().indexOf(sur) : -1; }
    return at < 0 ? String(snippet || '') : t.slice(Math.max(0, at - 350), at + 250);
  }
  const mapTodo = (id, rows) => ({ kinds: rows.filter(r => !PI.kinds[r.key]), intro: rows.filter(r => r.first >= 0 && (PI.intro[id] || {})[r.key] == null) });
  const mapCost = t => Math.ceil(t.kinds.length / 60) + Math.ceil(t.intro.length / 12);
  async function mapAI(id, rows) {
    const t = mapTodo(id, rows), kb = chunk(t.kinds, 60), ib = chunk(t.intro, 12), ev = entriesOf(D.citations, id), stop = () => MJ.stop;
    Object.assign(MJ, { on: true, ask: false, stop: false, done: 0, total: kb.length + ib.length, msg: '' }); render();
    let err = '';
    for (const b of kb) {
      const g = await ask(KPROMPT, b.map((r, i) => `${i + 1}. ${r.name}: "${(ev.find(e => D.keysOf(e.author).includes(r.key)) || {}).snippet || ''}"`).join('\n'), stop);
      if (g.stopped) break; if (g.error) { err = g.error; break; }
      g.ev.forEach(x => { const r = x && b[Number(x.i) - 1]; if (r && KINDS[x.kind]) PI.kinds[r.key] = x.kind; });
      savePI(); MJ.done++; render();
    }
    if (!err && !MJ.stop && ib.length) {
      const firsts = t.intro.map(r => firstText(id, r.key)), ps = firsts.filter(Boolean).map(e => +e.p), page = {};
      try { (await root.readerPages(id, Math.min(...ps), Math.max(...ps))).forEach(([n, x]) => { page[n] = x; }); } catch (e) { err = 'could not open the PDF'; }
      for (let j = 0; !err && j < ib.length && !MJ.stop; j++) {
        const b = ib[j], ctx = b.map(r => { const e = firstText(id, r.key); return e ? around(page[e.p], e.snippet, r.name) : ''; });
        const g = await ask(IPROMPT, b.map((r, i) => `${i + 1}. ${r.name}\nPassage: ${ctx[i]}`).join('\n\n'), stop);
        if (g.stopped) break; if (g.error) { err = g.error; break; }
        const into = PI.intro[id] = PI.intro[id] || {};
        g.ev.forEach(x => { const r = x && b[Number(x.i) - 1]; if (r && typeof x.introduced === 'boolean') into[r.key] = x.introduced ? 1 : 0; });
        savePI(); MJ.done++; render();
      }
    }
    if (err) console.error('persons map AI', err);
    Object.assign(MJ, { on: false, msg: err ? `Stopped: ${err === 'needs the desktop app' ? 'this needs the desktop app' : 'the AI connection failed'}. Results so far are kept.` : MJ.stop ? 'Stopped. Results so far are kept.' : 'Done.' });
    render();
  }
  function mapBox(id, rows) {
    const t = mapTodo(id, rows), n = mapCost(t);
    if (MJ.on) return `<div class="cu-ai"><div class="cu-act"><button type="button" class="cu-btn" data-mj-stop="1">Stop</button><progress max="${MJ.total}" value="${MJ.done}"></progress><span class="cu-lead">Part ${Math.min(MJ.done + 1, MJ.total)} of ${MJ.total}</span></div></div>`;
    if (!n) return MJ.msg ? `<p class="cu-lead" role="status">${MJ.msg}</p>` : '';
    if (!MJ.ask) return `<div class="cu-ai"><div class="cu-act"><button type="button" class="cu-btn" data-mj="1">Check persons with AI</button><span class="cu-lead" role="status">${MJ.msg || 'Sorts them by kind and flags names the text never introduces.'}</span></div></div>`;
    return `<div class="cu-ai"><p class="cu-lead">${pl(t.kinds.length, 'person')} to sort, ${pl(t.intro.length, 'first mention')} to check: about ${pl(n, 'request')}.</p><div class="cu-act"><button type="button" class="cu-btn pri" data-mj-go="1">Start</button><button type="button" class="cu-btn" data-mj-cancel="1">Cancel</button></div></div>`;
  }
  // ---- Schools with AI: suggested schools from the persons your texts cite, and more members for one school ----
  const SPROMPT = 'You group persons cited in a reading list into schools of thought: intellectual traditions, debates or research programs. '
    + 'Use only the numbered persons. Reply with ONLY a JSON array of 3 to 8 schools: [{"name": "<short name of the school>", "members": [<numbers>]}]. '
    + 'A school needs 2 or more members. Leave out persons you cannot place. Do not invent persons.';
  const MPROMPT = 'You get a school of thought, its members, and numbered candidates from a reading list. '
    + 'Pick the candidates who belong to this school by their work. Reply with ONLY a JSON array of candidate numbers, for example [3, 17]. Reply [] if none fits.';
  const SJ = { on: '', stop: false, msg: '', sug: [], mem: {} };  // on: 'schools' or a school name while a request runs
  const cands = skip => Object.keys(pool()).filter(k => !skip.has(k)).sort((a, b) => pool()[b].texts.size - pool()[a].texts.size || NAME(a).localeCompare(NAME(b))).slice(0, 250);  // ponytail: the 250 most cited, enough for one request
  const numbered = c => c.map((k, i) => `${i + 1}. ${NAME(k)} (${pl(pool()[k].texts.size, 'text')})`).join('\n');
  async function suggestSchools() {
    const c = cands(new Set());
    if (c.length < 4) { SJ.msg = 'Too few cited persons yet. Read more texts with AI first.'; return render(); }
    Object.assign(SJ, { on: 'schools', stop: false, msg: '' }); render();
    const g = await ask(SPROMPT, numbered(c), () => SJ.stop), taken = new Set(SCH.map(x => x.name.toLowerCase()));
    SJ.on = '';
    if (g.error) { console.error('suggest schools', g.error); SJ.msg = g.error === 'needs the desktop app' ? 'This needs the desktop app.' : 'The AI connection failed. Try again.'; return render(); }
    if (g.stopped) return render();
    SJ.sug = g.ev.filter(x => x && typeof x.name === 'string').map(x => ({ name: x.name.trim().replace(/\s+/g, ' ').slice(0, 80), members: [...new Set((Array.isArray(x.members) ? x.members : []).map(n => c[Number(n) - 1]).filter(Boolean))] }))
      .filter(x => x.name && x.members.length >= 2 && !taken.has(x.name.toLowerCase()));
    SJ.msg = SJ.sug.length ? '' : 'The AI found no school to suggest.';
    render();
  }
  async function suggestMembers(name) {
    const x = SCH.find(y => y.name === name); if (!x) return;
    const c = cands(new Set(x.members));
    Object.assign(SJ, { on: name, stop: false, msg: '' }); render();
    const g = await ask(MPROMPT, `School: ${x.name}\nMembers: ${x.members.map(NAME).join('; ') || 'none yet'}\n\nCandidates:\n${numbered(c)}`, () => SJ.stop);
    SJ.on = '';
    if (g.error) { console.error('suggest members', g.error); SJ.msg = g.error === 'needs the desktop app' ? 'This needs the desktop app.' : 'The AI connection failed. Try again.'; return render(); }
    if (g.stopped) return render();
    SJ.mem[name] = [...new Set(g.ev.map(n => c[Number(n) - 1]).filter(Boolean))];
    if (!SJ.mem[name].length) { delete SJ.mem[name]; SJ.msg = `No more members found for ${name}.`; }
    render();
  }
  const addMembers = (x, keys) => { keys.forEach(k => { if (!x.members.includes(k)) { x.members.push(k); (x.names = x.names || {})[k] = NAME(k); } }); saveSchools(); };
  function submitForm(f) {
    const v = n => String((f.elements[n] || {}).value || '').trim(), p = parseInt(v('p'), 10);
    if (!(p >= 1)) return note('Give a page number of 1 or more.');
    if (!keysOf(v('author')).length) return note('Give the cited author, for example Brenner, Robert.');
    const list = (D.citations[E.id] || []).slice();
    list.splice(E.i >= 0 ? E.i : list.length, E.i >= 0 ? 1 : 0, { p, loc: v('loc') || 'text', author: v('author'), year: v('year'), title: v('title'), snippet: v('snippet'), how: v('how'), role: v('role'), note: '', by: 'you' });
    return saveManual(list, E.i >= 0 ? 'Saved.' : 'Added.', v('author'));
  }

  // Re-rendering must not wipe what you are typing (an AI read can finish while you fill the form).
  function render() {
    if (E.id !== shownId) { DELI = -1; AI.ask = false; shownId = E.id; }  // a row mark or a page choice never follows you to another text
    const f0 = $('cu-f'), typed = f0 && f0.elements && f0.dataset.k === E.id + '|' + E.i ? [...f0.elements].filter(x => x.name).map(x => [x.name, x.value]) : null;
    paint();
    const f1 = $('cu-f'); if (typed && f1 && f1.elements) typed.forEach(([n, v]) => { if (f1.elements[n]) f1.elements[n].value = v; });
  }
  function paint() {
    if (!D.keys.length && !['edit', 'map', 'schools'].includes(S.mode)) { $('cu-out').innerHTML = D.ids.length ? '<p class="cu-lead">No text with citations has an author in the Library. Add authors there to use these views.</p>' : '<p class="cu-lead">No citations yet. Add some in Add or edit.</p>'; return; }
    const A = S.A, B = S.B;
    let h = '';
    if (S.mode === 'universe') {
      const rows = universe(D, A), sk = rows.length;
      h = `<p class="cu-lead">${esc(D.names[A])} cites ${sk} people in ${pl(nt(A), 'text')}. Bigger bubbles are cited more. Click one for the places.${D.noAuthor ? ` Left out: ${pl(D.noAuthor, 'text')} with no author in the Library.` : ''}</p>`
        + `<div class="lg">${Object.keys(COL).map(l => `<span><i style="background:${COL[l]}"></i>${l}</span>`).join('')}</div>`
        + `<div style="display:flex;gap:16px;flex-wrap:wrap"><div style="flex:1 1 460px;min-width:0">${bubbles(rows, D.names[A])}</div><div id="cu-side" style="flex:1 1 300px;overflow:auto;max-height:80vh">${sel && rows.find(p => p.key === sel) ? eventList(rows.find(p => p.key === sel)) : ranked(rows)}</div></div>`;
    } else if (S.mode === 'shared') {
      if (!B) h = '<p class="cu-lead">Choose a second author to compare with.</p>';
      else {
        const c = compare(D, A, B), an = D.names[A].split(',')[0], bn = D.names[B].split(',')[0], pc = x => Math.round(x * 100) + '%';
        h = `<p class="cu-lead">${esc(an)} and ${esc(bn)} both cite ${c.both.length} people: ${pc(c.persons.j)} of all the people they cite, and ${pc(c.works.j)} of the works.</p>`
          + (c.both.length ? splitChart(c.both.slice(0, 40), an, bn) + '<h3>Shared</h3>' + table(c.both.slice(0, 80), an, bn, true) : '<p class="cu-lead">Nobody is cited by both yet.</p>')
          + `<div style="display:flex;gap:16px;flex-wrap:wrap"><div style="flex:1 1 360px;min-width:0"><h3>Only ${esc(an)} (${c.onlyA.length})</h3>${table(c.onlyA.slice(0, 40), an, bn, false)}</div>`
          + `<div style="flex:1 1 360px;min-width:0"><h3>Only ${esc(bn)} (${c.onlyB.length})</h3>${table(c.onlyB.slice(0, 40), an, bn, false)}</div></div>`;
      }
    } else if (VIEW[S.mode]) {
      h = VIEW[S.mode](A);
    } else {
      const picked = S.M;
      if (picked.length < 2) h = '<p class="cu-lead">Add two or more authors to find texts that cite them together.</p>';
      else {
        const rows = finder(D, picked).slice(0, 60);
        h = `<p class="cu-lead">${rows.length ? 'Texts that cite the most of these ' + picked.length + ' authors.' : 'No other text cites these authors yet.'}</p>`
          + rows.map(r => `<div ${open1(r.id, (D.citations[r.id].find(e => D.keysOf(e.author).some(k => picked.includes(k))) || {}).p || 1)} style="cursor:pointer;padding:6px 0;border-top:1px solid var(--line)"><b>${esc(title(r.id))}</b><br>${r.authors} of ${picked.length} authors · ${r.works} author-year groups · ${r.n} mentions: ${picked.filter(k => r.per[k]).map(k => esc(D.names[k].split(',')[0]) + ' ' + r.per[k]).join(', ')}</div>`).join('');
      }
    }
    $('cu-out').innerHTML = h;
  }

  const CSS = `#cu,#cu-ctl{display:none}
body.cite #cu{display:flex;flex-direction:column;gap:10px;flex:1;min-height:0;overflow:auto;overflow-x:hidden;padding:14px}
.cu-s h1{margin:0;font-size:16px;font-weight:700;color:var(--ink)}
.cu-s h3{margin:16px 0 6px;font-size:13px;font-weight:600;color:var(--ink)}
.cu-s .cu-lead{margin:0 0 10px;font-size:13px;line-height:1.5;color:var(--mute)}
.cu-s .cu-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.cu-s .cu-tabs{flex:0 1 auto;display:flex;flex-wrap:wrap;gap:6px}  /* a narrow column or a large font puts the last tabs on a second row instead of under the reader */
.cu-s .cu-tabs button{flex:0 1 auto;white-space:nowrap}
.cu-s .cu-school{border:1px solid var(--line);border-radius:var(--r);padding:10px 12px;margin-bottom:10px}
.cu-s .cu-tick{display:flex;gap:8px;align-items:center;flex:1;font-size:13px;color:var(--ink)}
.cu-s .cu-tick span{color:var(--mute)}
.cu-s #cu-sf .cu-field{flex:1 1 240px}
.cu-s .cu-stats{display:flex;flex-wrap:wrap;gap:24px;margin-bottom:10px;font-size:12.5px;color:var(--mute)}
.cu-s .cu-stats b{display:block;font-size:22px;color:var(--ink)}
.cu-s .cu-map{overflow:auto;max-height:72vh}
.cu-s .cu-map table{border-collapse:separate;border-spacing:3px;font-size:12.5px}
.cu-s .cu-map th,.cu-s .cu-map td{text-align:center;padding:0;color:var(--mute);font-weight:500}
.cu-s .cu-map thead th{position:sticky;top:0;background:var(--bg);z-index:1}
.cu-s .cu-map .cu-mh{vertical-align:bottom;height:120px}
.cu-s .cu-map .cu-mh span{writing-mode:vertical-rl;transform:rotate(180deg);cursor:pointer;color:var(--ink);white-space:nowrap}
.cu-s .cu-map .cu-sub td:first-child,.cu-s .cu-map .cu-mn{text-align:left;white-space:nowrap;padding-right:10px}
.cu-s .cu-map .cu-mn{color:var(--ink);font-weight:600}
.cu-s .cu-map .cu-mc{display:block;min-width:30px;height:24px;line-height:24px;border-radius:5px;border:1px solid transparent;cursor:pointer;color:var(--ink)}
.cu-s .cu-map .cu-mc.cu-new,.cu-s .cu-legend .cu-mc.cu-new{border:2px solid var(--ok)}
.cu-s .cu-map .cu-mc.cu-noi,.cu-s .cu-legend .cu-mc.cu-noi{border:2px dashed var(--warn)}
.cu-s .cu-legend{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;margin:4px 0 8px;font-size:12.5px;color:var(--mute)}
.cu-s .cu-legend span{display:inline-flex;align-items:center;gap:6px}
.cu-s .cu-legend .cu-mc{display:inline-block;min-width:22px;height:18px;line-height:16px;text-align:center;font-style:normal;border-radius:4px;border:1px solid var(--line);color:var(--ink)}
.cu-s .cu-sep{width:1px;align-self:stretch;margin:0 4px;background:var(--line)}
.cu-s .cu-kind{font-weight:400;font-size:12px;color:var(--mute)}
.cu-s .cu-sug{margin-top:8px}
.cu-s .cu-sug .cu-box{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.cu-s .cu-c.cu-add{padding:1px 8px;cursor:pointer;font:inherit;font-size:12.5px}
.cu-s .cu-e:focus-visible,.cu-s .cu-b:focus-visible,.cu-s .cu-mh span:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.cu-s .cu-more{position:relative}
.cu-s .cu-more>summary{display:inline-flex;align-items:center;gap:.35rem;min-height:var(--h);padding:0 .65rem;list-style:none;cursor:pointer;color:var(--ink);background:var(--panel);border:1px solid var(--ctl);border-radius:var(--r);white-space:nowrap}
.cu-s .cu-more>summary::-webkit-details-marker{display:none}
.cu-s .cu-more>summary svg{width:1em;height:1em}
.cu-s .cu-more[open]>summary svg{transform:rotate(180deg)}
.cu-s .cu-more>summary:hover,.cu-s .cu-more[open]>summary,.cu-s .cu-more>summary.on{border-color:var(--acc);color:var(--acc)}
.cu-s .cu-more>summary.on{background:var(--accSoft);font-weight:600}
.cu-s .cu-menu{position:absolute;left:0;z-index:5;margin-top:4px;min-width:180px;padding:4px;display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--ctl);border-radius:var(--r);box-shadow:0 6px 18px rgba(0,0,0,.25)}
.cu-s .cu-menu button{text-align:left;border:0;background:none;color:var(--ink);font:inherit;padding:7px 10px;border-radius:6px;cursor:pointer}
.cu-s .cu-menu button:hover,.cu-s .cu-menu button.on{background:var(--accSoft);color:var(--acc)}
.cu-s button:focus-visible,.cu-s summary:focus-visible,.cu-s input:focus-visible,.cu-s select:focus-visible,.cu-s textarea:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
body.cite #cu-ctl{display:flex;flex-direction:column;gap:12px;padding:4px 2px 12px}
.cu-s .cu-pk{position:relative}
.cu-s label{font-size:11px;color:var(--mute)}
.cu-s .cu-pk label{display:block}
.cu-s .cu-box{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:3px;min-height:30px;padding:2px 6px;border:1px solid var(--line);border-radius:7px;background:var(--bg);box-sizing:border-box}
.cu-s .cu-box:focus-within{border-color:var(--acc)}
.cu-s .cu-box input{flex:1 1 120px;min-width:80px;border:0;background:none;color:var(--ink);font:inherit;font-size:12.5px;padding:2px}
.cu-s .cu-box input:focus-visible{outline:none}
.cu-s .cu-c{display:inline-flex;align-items:center;padding:1px 2px 1px 8px;border:1px solid var(--acc);border-radius:6px;background:var(--accSoft);color:var(--ink);font-size:12.5px}
.cu-s .cu-c button{border:0;background:none;color:var(--mute);cursor:pointer;font:inherit;padding:0 5px}
.cu-s .cu-c button:hover{color:var(--acc)}
.cu-s .cu-sg{position:absolute;left:0;right:0;z-index:5;margin-top:4px;max-height:260px;overflow:auto;padding:4px;border:1px solid var(--ctl);border-radius:var(--r);background:var(--panel);box-shadow:0 6px 18px rgba(0,0,0,.25)}
.cu-s .cu-sg button{display:flex;justify-content:space-between;gap:8px;width:100%;text-align:left;border:0;background:none;color:var(--ink);font:inherit;padding:6px 10px;border-radius:6px;cursor:pointer}
.cu-s .cu-sg button:hover,.cu-s .cu-sg button:focus-visible{background:var(--accSoft)}
.cu-s .cu-sg button span+span,.cu-s .cu-no{color:var(--mute)}
.cu-s select,.cu-s input:not([type=checkbox]),.cu-s textarea{box-sizing:border-box;min-height:30px;padding:0 8px;font:inherit;font-size:12.5px;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:7px}
.cu-s textarea{padding:6px 8px;resize:vertical}
.cu-s .cu-box input{min-height:0;border:0}
.cu-s .cu-field{display:flex;flex-direction:column;gap:4px}
.cu-s .cu-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px 12px;padding:12px;border:1px solid var(--line);border-radius:var(--r);background:var(--panel)}
.cu-s .cu-form label{display:flex;flex-direction:column;gap:4px}
.cu-s .cu-form .wide,.cu-s .cu-act{grid-column:1/-1}
.cu-s .cu-act{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.cu-s .cu-btn{min-height:var(--h);padding:0 12px;font:inherit;font-size:13px;color:var(--ink);background:var(--bg);border:1px solid var(--ctl);border-radius:var(--r);cursor:pointer}
.cu-s .cu-btn:hover{border-color:var(--acc);color:var(--acc)}
.cu-s .cu-btn.pri{background:var(--acc);border-color:var(--acc);color:var(--bg);font-weight:600}
.cu-s .cu-btn.pri:hover{filter:brightness(1.08);color:var(--bg)}
.cu-s .cu-btn.sm{min-height:26px;padding:0 9px;font-size:12px}
.cu-s .cu-btn.del:hover{border-color:var(--dn);color:var(--dn)}
.cu-s .cu-link{border:0;background:none;padding:0;font:inherit;color:var(--acc);text-decoration:underline;cursor:pointer}
.cu-s #cu-msg{color:var(--mute);font-size:13px}
.cu-s .cu-ai{margin-bottom:10px;padding:10px 12px;border:1px dashed var(--ctl);border-radius:var(--r)}
.cu-s .cu-ai .cu-lead{margin:6px 0 0}
.cu-s .cu-ai-ask{display:flex;flex-wrap:wrap;gap:10px}
.cu-s .cu-ai-ask .cu-field{flex:0 1 auto}
.cu-s .cu-ai-ask input{width:90px}
.cu-s .cu-ai .cu-act{margin-top:8px}
.cu-s .cu-ai .cu-act:first-child{margin-top:0}
.cu-s .cu-ai progress{flex:1 1 120px;accent-color:var(--acc)}
.cu-s table{font-size:12.5px}
.cu-s th{font-size:11px;font-weight:600;color:var(--mute);padding:4px 6px}
.cu-s td{padding:6px}
body.cite main>:not(#cu),body.cite #flt{display:none!important}
body.cite main{display:flex;flex-direction:column;min-height:0}`;
  function init() {
    SCH.push(...loadSchools()); loadPI();
    const el = $('cu'); if (!el) return;
    el.innerHTML = `<style>${CSS}</style><div id="cu-head"></div><div id="cu-out"></div>`;
    const ctl = $('cu-ctl') || el.appendChild(document.createElement('div'));  // the sidebar slot, where the other tabs keep their filters
    ctl.id = 'cu-ctl'; [el, ctl].forEach(x => x.classList.add('cu-s'));
    const on = (type, f) => [el, ctl].forEach(x => x.addEventListener(type, f));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { const o = document.querySelector('.cu-s .cu-sg:not([hidden])'); if (o) o.hidden = true; const d = el.querySelector('.cu-more[open]'); if (d) d.open = false; } });
    on('mousedown', e => { if (e.target.closest('.cu-sg')) e.preventDefault(); });  // keep focus in the input so Safari does not close the list before the click
    on('input', e => { const b = e.target.closest('.cu-pk'); if (b) suggest(b); });
    on('focusin', e => { const b = e.target.closest('.cu-pk'); if (b && e.target.tagName === 'INPUT') suggest(b); });
    on('focusout', e => { const b = e.target.closest('.cu-pk'); if (b && !b.contains(e.relatedTarget)) b.querySelector('.cu-sg').hidden = true; });
    on('keydown', e => {
      const b = e.target.closest('.cu-pk'); if (!b || e.target.tagName !== 'INPUT') return;
      const slot = b.dataset.slot;
      if (e.key === 'Enter') { const f = b.querySelector('[data-pick]'); if (f) { e.preventDefault(); choose(slot, f.dataset.pick); } }
      else if (e.key === 'Backspace' && !e.target.value && slot !== 'A') { const v = vals(slot).slice(-1)[0]; if (v) unchoose(slot, v); }
    });
    on('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.cu-e,.cu-b')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });  // rows, cells and bubbles act like links
    on('submit', e => {
      if (e.target.id === 'cu-f') { e.preventDefault(); submitForm(e.target); }
      if (e.target.id === 'cu-sf') {
        e.preventDefault();
        const n = String((e.target.elements.name || {}).value || '').trim().replace(/\s+/g, ' ');
        if (!n || SCH.some(x => x.name.toLowerCase() === n.toLowerCase())) return;  // ponytail: a repeated name is ignored, not merged
        SCH.push({ name: n, members: [], on: true }); saveSchools(); draw('S' + (SCH.length - 1));
      }
    });
    on('change', e => { if (e.target.dataset && e.target.dataset.sck != null) { const x = SCH[+e.target.dataset.sck]; if (x) { x.on = e.target.checked; saveSchools(); render(); } return; } if (e.target.id === 'cu-text') { E.id = e.target.value; E.i = -1; E.pre = null; render(); } else if (e.target.id === 'cu-ai-scope') { AI.scope = e.target.value; render(); } });
    on('input', e => { if (e.target.id === 'cu-ai-from' || e.target.id === 'cu-ai-to') { AI[e.target.id === 'cu-ai-from' ? 'from' : 'to'] = +e.target.value; const c = $('cu-ai-cost'); if (c) c.textContent = aiCost(reader()); } });
    on('click', e => {
      const ed = e.target.closest('[data-ed]'), del = e.target.closest('[data-del]'), go = e.target.closest('[data-goto]');
      if (ed) { E.i = +ed.dataset.ed; render(); const f = $('cu-f'); if (f && f.scrollIntoView) f.scrollIntoView({ block: 'nearest' }); return; }
      if (del) { DELI = +del.dataset.del; render(); return; }  // ask in the row, not in a browser dialog
      const yes = e.target.closest('[data-del-yes]');
      if (yes) { const l = (D.citations[E.id] || []).slice(); l.splice(+yes.dataset.delYes, 1); DELI = -1; saveManual(l, 'Deleted.'); return; }
      if (e.target.closest('[data-del-no]')) { DELI = -1; render(); return; }
      if (e.target.closest('[data-cancel]')) { E.i = -1; render(); return; }
      if (go) { S.mode = 'universe'; S.A = go.dataset.goto; sel = go.dataset.k; draw(''); return; }
      if (e.target.closest('[data-fill]')) { fillForm(); return; }
      if (e.target.closest('[data-ai]')) { const r = reader(); Object.assign(AI, { ask: true, msg: '', scope: 'page', pg: r.page, from: r.page, to: r.page }); render(); return; }
      if (e.target.closest('[data-ai-cancel]')) { AI.ask = false; render(); return; }
      if (e.target.closest('[data-ai-open]')) { if (root.showPdf) Promise.resolve(root.showPdf(E.id)).then(() => setTimeout(render, 600)); return; }
      if (e.target.closest('[data-ai-go]')) { const r = reader(); if (r.id !== E.id || !r.pages) { AI.ask = false; render(); } else if (!AI.on) { const [a, b] = aiSpan(r); aiRead(E.id, a, b); } return; }  // the reader moved to another PDF
      if (e.target.closest('[data-ai-stop]')) { AI.stop = true; return; }
    });
    on('click', e => {
      const t = e.target.closest('[data-mode]'), pickb = e.target.closest('[data-pick]'), rm = e.target.closest('[data-rm]'), bub = e.target.closest('.cu-b'), ev = e.target.closest('.cu-e');
      const ms = e.target.closest('[data-mapsort]'), mk = e.target.closest('[data-mapkind]');
      if (ms) { S.mapSort = ms.dataset.mapsort; render(); return; }
      if (mk) { S.mapKind = mk.dataset.mapkind; render(); return; }
      if (e.target.closest('[data-mj]')) { MJ.ask = true; MJ.msg = ''; render(); return; }
      if (e.target.closest('[data-mj-cancel]')) { MJ.ask = false; render(); return; }
      if (e.target.closest('[data-mj-stop]')) { MJ.stop = true; return; }
      if (e.target.closest('[data-mj-go]')) { if (!MJ.on && MAPU[E.id]) mapAI(E.id, personMap(D, E.id, MAPU[E.id].items).rows); return; }
      if (e.target.closest('[data-sj]')) { if (!SJ.on) suggestSchools(); return; }
      if (e.target.closest('[data-sj-stop]')) { SJ.stop = true; return; }
      const sga = e.target.closest('[data-sga]'), sgd = e.target.closest('[data-sgd]'), sm = e.target.closest('[data-sm]'), sma = e.target.closest('[data-sma]'), smd = e.target.closest('[data-smd]'), smk = e.target.closest('[data-smk]');
      if (sga) { const x = SJ.sug.splice(+sga.dataset.sga, 1)[0]; if (x) { const y = { name: x.name, members: [], on: true }; SCH.push(y); addMembers(y, x.members); } draw(''); return; }
      if (sgd) { SJ.sug.splice(+sgd.dataset.sgd, 1); render(); return; }
      if (sm) { const x = SCH[+sm.dataset.sm]; if (x && !SJ.on) suggestMembers(x.name); return; }
      if (sma) { const x = SCH[+sma.dataset.sma]; if (x) { addMembers(x, SJ.mem[x.name] || []); delete SJ.mem[x.name]; } draw(''); return; }
      if (smd) { const x = SCH[+smd.dataset.smd]; if (x) delete SJ.mem[x.name]; render(); return; }
      if (smk) { const x = SCH[+smk.dataset.smk], k = smk.dataset.k; if (x) { addMembers(x, [k]); SJ.mem[x.name] = (SJ.mem[x.name] || []).filter(y => y !== k); if (!SJ.mem[x.name].length) delete SJ.mem[x.name]; } draw(''); return; }
      const sd = e.target.closest('[data-scdel]'), sy = e.target.closest('[data-scyes]');
      if (sd) { SDEL = +sd.dataset.scdel; render(); return; }  // ask in the row, as Delete does for citations
      if (sy) { SCH.splice(+sy.dataset.scyes, 1); SDEL = -1; saveSchools(); draw(''); return; }
      if (e.target.closest('[data-scno]')) { SDEL = -1; render(); return; }
      if (t) { S.mode = t.dataset.mode; sel = null; if (S.mode === 'edit' || S.mode === 'map') { E.id = ''; E.pre = null; } draw(''); }  // '' = start on the reading open in the reader
      else if (pickb) choose(pickb.closest('.cu-pk').dataset.slot, pickb.dataset.pick);
      else if (rm) unchoose(rm.closest('.cu-pk').dataset.slot, rm.dataset.rm);
      else if (bub) { sel = bub.dataset.k; render(); }
      else if (ev && root.showPdf) root.showPdf(ev.dataset.id, +ev.dataset.p);  // the reader sits beside this view
    });
    if (onView()) api.view();  // the app restored this tab before this script was ready
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
