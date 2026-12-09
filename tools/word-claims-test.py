"""Word pane data: claims per source with printed pages, source cards, recents. No Word needed."""
import json, pathlib, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import word_citations as wc

assert wc.page_offset({'pageOffset': '-14'}) == -14
assert wc.page_offset({'type': 'article', 'pages': '345\u2013367'}) == 344
assert wc.page_offset({'type': 'book', 'pages': '320'}) == 0   # a book's pages is its length
assert wc.page_offset({'pageOffset': '0', 'pages': '345-367'}) == 0
assert wc.page_offset({'pageOffset': 'x'}) == 0
meta = {'pageOffset': '-14'}
assert wc.printed_pages({'pdf_page': [17], 'cite_page': '17'}, meta) == {'text': '3', 'pdf': '17', 'known': True, 'nums': [3]}
assert wc.printed_pages({'pdf_page': [17], 'cite_page': 'p. 80'}, meta)['text'] == '80'      # the ledger's page wins
assert wc.printed_pages({'pdf_page': [3], 'cite_page': '3'}, meta)['known'] is False         # front matter: no printed page
assert wc.printed_pages({'pdf_page': [12]}, {})['known'] is False
assert wc.printed_pages({'pdf_page': 12}, {'pageOffset': '5'})['nums'] == [17]               # a scalar page works too

with tempfile.TemporaryDirectory(dir=r'C:\Apps\ClaimViewer-test-temp') as folder:
    root = pathlib.Path(folder)
    data = {'sources': [{'id': 'bk', 'claims': [
        {'id': 'a', 'quote': 'First  quote', 'gist': 'First', 'pdf_page': [20], 'cite_page': '20'},
        {'id': 'b', 'quote': 'Gone quote', 'pdf_page': [21], 'cite_page': '21'},
        {'id': 'c', 'quote': 'Patched quote', 'pdf_page': [30], 'cite_page': '30'}]}]}
    (root / 'index.html').write_text('<script>const DATA = ' + json.dumps(data) + ';</script>', encoding='utf-8')
    edits = {'d': ['bk\x01b'], 'm': {'bk\x01c': {'quote': 'Edited quote'}},
             'a': [{'id': 'u1', 'src': 'bk', 'quote': 'My own claim', 'pdf_page': [25], 'cite_page': '25'},
                   {'id': 'u2', 'src': 'other', 'quote': 'Not this source', 'pdf_page': [1]}]}
    (root / 'state.json').write_text(json.dumps({'cv:edits': json.dumps(edits)}), encoding='utf-8')
    library = {'items': {'bk': {'title': 'Book', 'meta': {'title': 'Book', 'author': 'Ng, Ada', 'year': '2020', 'pageOffset': '-14', 'essence': 'Says X'}},
                         'other': {'title': 'Other', 'meta': {}}}}
    out = wc.claims_of(root, library, 'bk')
    assert [c['id'] for c in out] == ['a', 'u1', 'c'], out                  # deleted dropped, own added, sorted by page
    assert out[0]['quote'] == 'First quote' and out[0]['page'] == '6' and out[0]['nums'] == [6]
    assert out[2]['quote'] == 'Edited quote'                                 # an edit replaces the built-in text
    cards = {s['id']: s for s in wc.sources(root, library)}
    assert cards['bk']['claims'] == 3 and cards['bk']['essence'] == 'Says X' and cards['other']['claims'] == 1
    assert wc.recent(root) == []
    wc.remember(root, ['bk']); wc.remember(root, ['other', 'bk'])
    assert wc.recent(root) == ['other', 'bk']                               # newest first, no repeats
    assert wc.command(root, 'claims', {'source': 'zz'}) is not None
    (root / 'library.json').write_text(json.dumps(library), encoding='utf-8')
    assert wc.command(root, 'claims', {'source': 'bk'})['claims'][0]['page'] == '6'
print('word-claims-test ok')
