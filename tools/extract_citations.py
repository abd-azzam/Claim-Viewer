"""Extract citations from every library PDF into data/citations/<id>.json, then merge to citations.js.

  .venv\Scripts\python -I -X utf8 tools/extract_citations.py stats
  .venv\Scripts\python -I -X utf8 tools/extract_citations.py run [--ids a,b] [--workers 4] [--profile <providerId>]
  .venv\Scripts\python -I -X utf8 tools/extract_citations.py merge

Resumable: an item with a finished file is skipped. The model proposes, code disposes:
an event is kept only if its snippet occurs in the text of the page it names.
"""
import argparse, base64, ctypes, hashlib, json, os, re, sys, threading, time, unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
OUT = ROOT / 'data' / 'citations'
ROLES = ('builds_on', 'criticizes', 'defines', 'evidence', 'subject', 'answers', 'cites')
CHUNK = 9000  # chars per request; a footnote page is ~3k, so 2-3 pages


# ponytail: launch.py cannot be imported here (it needs webview+cryptography), so decrypt only.
class _Blob(ctypes.Structure):
    _fields_ = [("n", ctypes.c_ulong), ("p", ctypes.POINTER(ctypes.c_ubyte))]


def _unprotect(data):
    buf = ctypes.create_string_buffer(data, len(data))
    src, out = _Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_ubyte))), _Blob()
    if not ctypes.windll.crypt32.CryptUnprotectData(ctypes.byref(src), None, None, None, None, 0, ctypes.byref(out)):
        raise OSError('DPAPI refused')
    try:
        return ctypes.string_at(out.p, out.n)
    finally:
        ctypes.windll.kernel32.LocalFree.argtypes = [ctypes.c_void_p]
        ctypes.windll.kernel32.LocalFree(out.p)


def dups(lib):
    """{duplicate id: canonical id}: byte-identical PDFs ("X (2)") are one text, or every mention would count twice."""
    by = {}
    for i in lib:
        with open(ROOT / 'pdf' / f'{i}.pdf', 'rb') as f:
            by.setdefault(hashlib.file_digest(f, 'sha1').hexdigest(), []).append(i)
    return {d: min(v, key=lambda x: (len(x), x)) for v in by.values() for d in v if d != min(v, key=lambda x: (len(x), x))}


def squash(s):
    """Fold ligatures, hyphenation and spacing so a model's quote can be matched to the page."""
    s = unicodedata.normalize('NFKC', s).lower().replace('­', '')
    return re.sub(r'[\W_]+', '', s)


def page_texts(item_id, ocr):
    """[(pdf page number, text)]; a page with no text layer falls back to ocr.json."""
    import fitz
    out = []
    with fitz.open(ROOT / 'pdf' / f'{item_id}.pdf') as doc:
        for n, page in enumerate(doc, 1):
            t = page.get_text()
            if len(t.strip()) < 20:
                t = (ocr.get(item_id, {}).get(str(n)) or '')
            out.append((n, t))
    return out


def chunks(pages):
    cur, size = [], 0
    for n, t in pages:
        if not t.strip():
            continue
        if cur and size + len(t) > CHUNK:
            yield cur
            cur, size = [], 0
        cur.append((n, t))
        size += len(t)
    if cur:
        yield cur


PROMPT = (
    "You extract citations from pages of a scholarly text. Pages are marked '=== PAGE n ==='. "
    "List every place the text cites another work or person's work: in-text (Author Year), footnotes, "
    "endnotes, and each entry of a bibliography. Reply with ONLY a JSON array, no prose. Each item: "
    '{"p": <page number from the marker>, "loc": "text"|"footnote"|"endnote"|"bibliography", '
    '"author": "<cited author surname, first name or initials as printed>", "year": "<year or empty>", '
    '"title": "<short title or empty>", "snippet": "<an exact 5-15 word string copied from that page that holds the citation>", '
    '"how": "explicit"|"parenthetical"|"not_named", "role": "builds_on"|"criticizes"|"defines"|"evidence"|"subject"|"answers"|"cites", '
    '"note": "<footnote or endnote number, else empty>"}. '
    '"how": explicit = the author is named in the sentence; parenthetical = author-year in brackets or a short in-text pointer; '
    'not_named = a footnote, endnote or bibliography entry with no mention in the prose. '
    '"role" = the one best fit for what the citing text does with the work (cites if it only gives a reference). '
    "One item per cited work per place. Several authors of one work: one item for each author. "
    "Do not invent. If the pages have no citations, reply []."
)


def parse(text):
    a, b = text.find('['), text.rfind(']')
    if a < 0 or b < a:
        raise ValueError('no JSON array')
    return json.loads(text[a:b + 1])


def ask(prov, ident, pages, tries=4):
    body = '\n\n'.join(f'=== PAGE {n} ===\n{t}' for n, t in pages)
    msgs = [{'role': 'system', 'content': PROMPT}, {'role': 'user', 'content': body}]
    for k in range(tries):
        try:
            return parse(prov.chat(ident, msgs)['text'])
        except Exception as e:  # empty 200s, 429s, bad JSON: back off and ask again
            last = e
            time.sleep(2 * 3 ** k)
    raise last


def verify(events, pages):
    squashed = {n: squash(t) for n, t in pages}
    kept = []
    for e in events:
        try:
            p, s = int(e['p']), squash(str(e['snippet']))
        except Exception:
            continue
        if len(s) >= 8 and s in squashed.get(p, ''):
            kept.append({'p': p, 'loc': e.get('loc') or 'text', 'author': str(e.get('author', '')).strip(),
                         'year': str(e.get('year') or '').strip(), 'title': str(e.get('title') or '').strip(),
                         'snippet': str(e['snippet']).strip(),
                         'how': e.get('how') if e.get('how') in ('explicit', 'parenthetical', 'not_named') else '',
                         'role': e.get('role') if e.get('role') in ROLES else '', 'note': str(e.get('note') or '').strip()})
    return kept


def providers(profile):
    from cv_providers import Providers
    svc = Providers(ROOT / 'providers.json', None, lambda s: _unprotect(base64.b64decode(s)).decode(), None)
    ident = profile or svc.list()[0]['id']
    return svc, ident  # chat() takes the bare provider id; launch.py strips the 'profile:' prefix first


def do_item(item_id, svc, ident, ocr, lock):
    t0 = time.time()
    pages = page_texts(item_id, ocr)
    raw = kept = nch = 0
    events = []
    for ch in chunks(pages):
        got = ask(svc, ident, ch)
        nch += 1
        raw += len(got)
        events += verify(got, ch)
    kept = len(events)
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = OUT / f'{item_id}.json.tmp'  # write then rename: a crash can never leave a half file that counts as done
    tmp.write_text(json.dumps({'id': item_id, 'raw': raw, 'kept': kept, 'pages': len(pages), 'chunks': nch, 'secs': round(time.time() - t0), 'events': events},
                              ensure_ascii=False), encoding='utf-8')
    os.replace(tmp, OUT / f'{item_id}.json')
    with lock:
        print(f'{item_id[:50]:50} raw={raw:5} kept={kept:5} ({(kept / raw * 100 if raw else 0):.0f}%) {nch} chunks {time.time() - t0:.0f}s', flush=True)


def stats(ids):
    ocr = json.loads((ROOT / 'ocr.json').read_text(encoding='utf-8')) if (ROOT / 'ocr.json').exists() else {}
    d = dups(ids)
    ids = [i for i in ids if i not in d]
    print(f'duplicates skipped: {len(d)}')
    tot = empty = pg = 0
    blank = []
    for i in ids:
        pages = page_texts(i, ocr)
        c = sum(len(t) for _, t in pages)
        e = sum(1 for _, t in pages if len(t.strip()) < 20)
        tot, empty, pg = tot + c, empty + e, pg + len(pages)
        if pages and e >= 0.8 * len(pages):
            blank.append(i)
    print(f'items={len(ids)} pages={pg} chars={tot} ~tokens={tot // 4} empty_pages={empty} mostly_blank_items={len(blank)}')
    for i in blank:
        print('  no text:', i)


def merge():
    lib = json.loads((ROOT / 'library.json').read_text(encoding='utf-8'))['items']
    data, st = {}, {}
    dd = dups(lib)
    for f in OUT.glob('*.json'):
        try:
            d = json.loads(f.read_text(encoding='utf-8'))
        except ValueError:
            print('unreadable, delete it and run again:', f.name)
            continue
        if isinstance(d, dict) and d.get('id') in lib and isinstance(d.get('events'), list):
            cid = dd.get(d['id'], d['id'])  # a copy's events count under its original, once
            if cid in data:
                continue
            data[cid] = d['events']
            st[cid] = {k: d.get(k, 0) for k in ('raw', 'kept', 'pages', 'chunks', 'secs')}
        else:
            print('wrong shape, delete it and run again:', f.name)
    js = ['window.CITATIONS=' + json.dumps(data, ensure_ascii=False) + ';',
          'window.CITATION_STATS=' + json.dumps(st) + ';',
          'window.CITATION_DUPS=' + json.dumps(dd, ensure_ascii=False) + ';']
    (ROOT / 'citations.js').write_text('\n'.join(js), encoding='utf-8')
    print(f'citations.js: {len(data)} items, {sum(len(v) for v in data.values())} events')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['stats', 'run', 'merge'])
    ap.add_argument('--ids', default='')
    ap.add_argument('--workers', type=int, default=4)
    ap.add_argument('--profile', default='')
    a = ap.parse_args()
    if a.cmd == 'merge':
        merge()
        sys.exit()
    lib = json.loads((ROOT / 'library.json').read_text(encoding='utf-8'))['items']
    ids = [i for i in (a.ids.split(',') if a.ids else lib) if i in lib]
    if a.cmd == 'stats':
        stats(ids)
        sys.exit()
    ocr = json.loads((ROOT / 'ocr.json').read_text(encoding='utf-8')) if (ROOT / 'ocr.json').exists() else {}
    dd = dups(lib)  # judged over the whole library: a subset run must not extract a copy whose original it leaves out
    todo = [i for i in ids if i not in dd and not (OUT / f'{i}.json').exists()]
    svc, ident = providers(a.profile)
    lock = threading.Lock()
    print(f'{len(todo)} to do, {len(ids) - len(todo)} already done')
    with ThreadPoolExecutor(a.workers) as ex:
        for f in [ex.submit(do_item, i, svc, ident, ocr, lock) for i in todo]:
            try:
                f.result()
            except Exception as e:
                print('FAILED', str(e)[:120], flush=True)
    merge()
