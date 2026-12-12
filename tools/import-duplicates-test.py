"""Duplicate PDFs are staged, never silently refused or added: Replace swaps the file and keeps the reading;
No drops an identical file, and adds a different file with the same name as a second copy."""
import json, os, pathlib, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import launch

tmp = pathlib.Path(tempfile.mkdtemp(prefix='cv-dup-', dir=r'C:\Apps\ClaimViewer-test-temp'))
launch.ROOT, launch.PDF_DIR = str(tmp), str(tmp / 'pdf')
launch.LIB_PATH, launch.SRC_PATH = str(tmp / 'library.json'), str(tmp / 'sources.js')
launch.Api.lookup_meta = lambda self, q: {'ok': False}  # no network in a test
(tmp / 'pdf').mkdir()
(tmp / 'pdf' / 'paper.pdf').write_bytes(b'%PDF old content')
(tmp / 'library.json').write_text(json.dumps({'items': {'paper': {'title': 'Paper', 'collections': []}}, 'collections': []}))
(tmp / 'ocr.json').write_text(json.dumps({'paper': {'1': 'old scan'}}))
pick = tmp / 'pick'; pick.mkdir()
same = pick / 'renamed.pdf'; same.write_bytes(b'%PDF old content')   # identical bytes, other name
changed = pick / 'paper.pdf'; changed.write_bytes(b'%PDF new content, longer')  # same name, other bytes
api = launch.Api()

# No: the identical file is dropped, the different one becomes a copy
r = api.import_pdfs('', [str(same), str(changed)])
assert r['added'] == [] and [d['identical'] for d in r['duplicates']] == [True, False], r
assert (tmp / 'pdf' / 'paper.pdf').read_bytes() == b'%PDF old content'          # nothing changes before the answer
a = api.resolve_duplicates([d['token'] for d in r['duplicates']], False)
assert a['ok'] and a['added'] == ['paper (2)'] and a['replaced'] == [], a
assert (tmp / 'pdf' / 'paper (2).pdf').read_bytes() == b'%PDF new content, longer'

# Yes: the new file takes the reading's place, the old one is kept in the recovery folder, its OCR is dropped
r = api.import_pdfs('', [str(changed.rename(pick / 'paper.pdf'))])
d = r['duplicates']
assert len(d) == 1 and d[0]['id'].startswith('paper'), r
api.resolve_duplicates([x['token'] for x in d], False)  # answer it: an unanswered question keeps its staged file
tmp2 = pick / 'paper.pdf'; tmp2.write_bytes(b'%PDF third version of it')
r = api.import_pdfs('', [str(tmp2)])
a = api.resolve_duplicates([d['token'] for d in r['duplicates']], True)
assert a['ok'] and a['replaced'] == ['paper'] and a['added'] == [], a
assert (tmp / 'pdf' / 'paper.pdf').read_bytes() == b'%PDF third version of it'
assert any(p.read_bytes() == b'%PDF old content' for p in (tmp / 'data' / 'replaced-readings').rglob('paper.pdf'))
assert 'paper' not in json.loads((tmp / 'ocr.json').read_text())
assert 'paper' in json.loads((tmp / 'library.json').read_text())['items']
assert not list((tmp / 'data' / 'pending-replace').glob('*.pdf'))  # every staged file was used or removed
# two sets started at the same moment: the lock makes them run one after the other, so neither overwrites the other
import threading
sets = [pick / 'one.pdf', pick / 'two.pdf']
for k, f in enumerate(sets):
    f.write_bytes(b'%PDF set ' + str(k).encode() * (k + 3))
slow = launch.Api._import_pdfs
launch.Api._import_pdfs = lambda self, c, p: (__import__('time').sleep(0.3), slow(self, c, p))[1]
threads = [threading.Thread(target=api.import_pdfs, args=('', [str(f)])) for f in sets]
[t.start() for t in threads]; [t.join() for t in threads]
items = json.loads((tmp / 'library.json').read_text())['items']
assert 'one' in items and 'two' in items, items.keys()
print('import-duplicates-test ok')

# ---- uploading into a folder must put the reading there, and nothing may be lost or silently dropped
def lib():
    return json.loads((tmp / 'library.json').read_text())
(tmp / 'library.json').write_text(json.dumps({'items': {'a': {'title': 'A', 'collections': []}, 'b': {'title': 'B', 'collections': []}},
                                              'collections': [{'id': 'viet', 'name': 'Vietnam'}]}))
for n, body in (('a', b'%PDF AAAA'), ('b', b'%PDF BBBBBBB')):
    (tmp / 'pdf' / (n + '.pdf')).write_bytes(body)
    (pick / (n + '.pdf')).write_bytes(body)
r = api.import_pdfs('viet', [str(pick / 'a.pdf')])
a = api.resolve_duplicates([d['token'] for d in r['duplicates']], True)           # Yes, replace
assert a['filed'] == ['a'] and lib()['items']['a']['collections'] == ['viet'], a
r = api.import_pdfs('viet', [str(pick / 'b.pdf')])
a = api.resolve_duplicates([d['token'] for d in r['duplicates']], False)          # No
assert a['filed'] == ['b'] and lib()['items']['b']['collections'] == ['viet'], a

# the app closes during the web lookups: the copied PDF is already recorded
class Closed(BaseException): pass
def close(self, q): raise Closed()
launch.Api.lookup_meta = close
(pick / 'late.pdf').write_bytes(b'%PDF late one')
try:
    api.import_pdfs('viet', [str(pick / 'late.pdf')])
except Closed:
    pass
assert lib()['items']['late']['collections'] == ['viet'] and (tmp / 'pdf' / 'late.pdf').exists()

# the page files another reading while the lookups run: that change survives the import
def files_meanwhile(self, q):
    now = lib(); now['items']['a']['collections'] = ['viet', 'other']; (tmp / 'library.json').write_text(json.dumps(now))
    return {'ok': True, 'author': 'Found Author'}
launch.Api.lookup_meta = files_meanwhile
(pick / 'Slow Paper 2020.pdf').write_bytes(b'%PDF slow paper')
api.import_pdfs('', [str(pick / 'Slow Paper 2020.pdf')])
assert lib()['items']['a']['collections'] == ['viet', 'other'], lib()['items']['a']
assert lib()['items']['Slow Paper 2020']['meta']['author'] == 'Found Author'

# a page copy older than an import cannot drop the new reading, and cannot bring back a deleted one
old = lib(); del old['items']['late']
assert api.save_library(json.dumps(old))['ok'] and 'late' in lib()['items']
now = lib(); del now['items']['late']; now['_deleted'] = ['late']; (tmp / 'library.json').write_text(json.dumps(now))
assert api.save_library(json.dumps(old | {'items': {**old['items'], 'late': {'title': 'late', 'collections': []}}}))['ok']
assert 'late' not in lib()['items']
print('filing, interrupted import, concurrent edit and stale save: ok')
