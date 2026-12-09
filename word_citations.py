"""Word desktop integration using editable native CITATION/BIBLIOGRAPHY fields."""
import hashlib
import json
import pathlib
import re
import functools
import os
import xml.etree.ElementTree as ET
import urllib.parse
from xml.sax.saxutils import escape

STYLE_DIRS = [pathlib.Path(base) / suffix for base in
              (r'C:\Program Files\Microsoft Office', r'C:\Program Files (x86)\Microsoft Office')
              for suffix in ('root/Office16/Bibliography/Style', 'Office16/Bibliography/Style')]
STYLE_DIRS.append(pathlib.Path(os.environ.get('APPDATA', pathlib.Path.home() / 'AppData/Roaming')) / 'Microsoft/Bibliography/Style')

@functools.lru_cache(maxsize=1)
def style_paths():
    found = {}
    for folder in STYLE_DIRS:
        if not folder.exists():
            continue
        for path in folder.glob('*.xsl'):
            tree = ET.parse(path)
            keys = tree.findall('.//{http://www.w3.org/1999/XSL/Transform}when')
            key = next((''.join(e.itertext()).strip() for e in keys if e.get('test') == 'b:OfficeStyleKey'), None)
            if not key:
                local = next((e for e in keys if e.get('test') == 'b:StyleNameLocalized'), None)
                if local is not None:
                    key = next((''.join(e.itertext()).strip() for e in local.iter() if e.get('test') in ("b:StyleNameLocalized/b:Lcid='1033'", 'b:StyleNameLocalized/b:Lcid="1033"')), None)
            found[key or path.stem] = path
    return found

def styles():
    return sorted(style_paths(), key=str.lower)

def source_title(item):
    return ((item.get('meta') or {}).get('title') or '').strip() or (item.get('title') or '').strip() or 'Untitled source'


# ---- claims, printed pages and recent sources for the pane (no Word needed) ----
RECENT_FILE = 'word-recent.json'
RECENT_MAX = 8

def page_offset(meta):
    """Printed page = PDF page + offset. Mirrors pageOffset() in template.html."""
    meta = meta or {}
    typed = str(meta.get('pageOffset', '')).strip()
    if re.fullmatch(r'-?\d+', typed):
        return int(typed)
    m = re.match(r'\s*(\d+)\s*[-\u2013\u2014]\s*\d+', str(meta.get('pages') or ''))
    return int(m.group(1)) - 1 if m and meta.get('type') != 'book' else 0  # a book's pages is its length

def printed_pages(claim, meta):
    """{'text', 'pdf', 'known', 'nums'}: the page printed in the source when known. Mirrors printedPages()."""
    raw = claim.get('pdf_page')
    pdf = [int(n) for n in (raw if isinstance(raw, list) else [raw]) if str(n).strip().lstrip('-').isdigit() and int(n) > 0]
    pdf_text = ', '.join(map(str, pdf))
    explicit = re.sub(r'^pp?\.\s*', '', str(claim.get('cite_page') or '')).strip()
    if explicit and explicit != pdf_text and explicit != (str(pdf[0]) if pdf else ''):
        nums = [int(n) for n in re.findall(r'\d+', explicit)]  # "front" has no number, so nothing is filled in
        return {'text': explicit, 'pdf': pdf_text, 'known': True, 'nums': nums}
    offset = page_offset(meta)
    printed = [n + offset for n in pdf]
    if pdf and offset and all(n >= 1 for n in printed):
        return {'text': ', '.join(map(str, printed)), 'pdf': pdf_text, 'known': True, 'nums': printed}
    return {'text': pdf_text, 'pdf': pdf_text, 'known': False, 'nums': []}

@functools.lru_cache(maxsize=2)
def _base_claims(path, stamp):
    text = pathlib.Path(path).read_text(encoding='utf-8')
    match = re.search(r'\bconst\s+DATA\s*=\s*', text)
    if not match:
        return {}
    data, _ = json.JSONDecoder().raw_decode(text[match.end():])
    return {s['id']: s.get('claims') or [] for s in data.get('sources', []) if s.get('id')}

def _edits(root):
    try:
        state = json.loads(pathlib.Path(root, 'state.json').read_text(encoding='utf-8'))
        edits = json.loads(state.get('cv:edits') or '{}')
        return edits if isinstance(edits, dict) else {}
    except (OSError, ValueError):
        return {}

def claims_of(root, library, source):
    """The claims of one source as the app shows them: the built-in ones, your edits, your own, minus deleted."""
    page = pathlib.Path(root, 'index.html')
    base = _base_claims(str(page), page.stat().st_mtime_ns) if page.exists() else {}
    edits = _edits(root)
    key = lambda c: c.get('src', source) + '\x01' + str(c.get('id'))
    deleted, patches = set(edits.get('d') or []), edits.get('m') or {}
    own = [c for c in (edits.get('a') or []) if c.get('src') == source]
    meta = ((library.get('items') or {}).get(source) or {}).get('meta') or {}
    out = []
    for claim in list(base.get(source, [])) + own:
        claim = dict(claim, src=source)
        claim.update(patches.get(key(claim)) or {})
        quote = ' '.join(str(claim.get('quote') or '').split())
        if key(claim) in deleted or claim.get('del') or not quote:
            continue
        pages = printed_pages(claim, meta)
        out.append({'id': str(claim.get('id')), 'quote': quote[:600], 'gist': ' '.join(str(claim.get('gist') or '').split())[:200],
                    'pdf': pages['pdf'], 'page': pages['text'] if pages['known'] else '', 'nums': pages['nums'], 'known': pages['known']})
    out.sort(key=lambda c: (int((re.findall(r'\d+', c['pdf']) or ['0'])[0]), c['id']))
    return out

def recent(root):
    try:
        ids = json.loads(pathlib.Path(root, RECENT_FILE).read_text(encoding='utf-8'))
        return [i for i in ids if isinstance(i, str)][:RECENT_MAX]
    except (OSError, ValueError):
        return []

def remember(root, idents):
    ids = list(dict.fromkeys(list(idents) + recent(root)))[:RECENT_MAX]
    try:
        pathlib.Path(root, RECENT_FILE).write_text(json.dumps(ids), encoding='utf-8')
    except OSError:
        pass  # recents are a convenience; a read-only folder must not fail a citation

def sources(root, library):
    """Every library source with what the pane shows in a result card."""
    page = pathlib.Path(root, 'index.html')
    base = _base_claims(str(page), page.stat().st_mtime_ns) if page.exists() else {}
    edits = _edits(root)
    deleted = set(edits.get('d') or [])
    counts = {}
    for ident, claims in base.items():
        counts[ident] = sum(1 for c in claims if ident + '\x01' + str(c.get('id')) not in deleted and c.get('quote'))
    for claim in edits.get('a') or []:
        ident = claim.get('src')
        if ident and claim.get('quote') and ident + '\x01' + str(claim.get('id')) not in deleted:
            counts[ident] = counts.get(ident, 0) + 1
    out = []
    for ident, item in library['items'].items():
        meta = item.get('meta') or {}
        out.append({'id': ident, 'title': meta.get('title') or item.get('title') or ident, 'author': meta.get('author', ''),
                    'year': meta.get('year', ''), 'essence': ' '.join(str(meta.get('essence') or '').split())[:240],
                    'claims': counts.get(ident, 0), 'collections': item.get('collections') or []})
    return out

def source_xml(ident, item):
    meta = item.get('meta') or {}
    tag = 'CV' + hashlib.sha256(ident.encode()).hexdigest()[:20]
    kind = {'book': 'Book', 'chapter': 'BookSection', 'paper': 'JournalArticle', 'article': 'JournalArticle', 'journal': 'JournalArticle', 'report': 'Report', 'thesis': 'Report'}.get(meta.get('type'), 'Misc')
    people = []
    for author in (meta.get('author') or '').split(';'):
        author = author.strip()
        if not author:
            continue
        if ',' in author:
            last, first = author.split(',', 1)
        elif ' ' in author:
            first, last = author.rsplit(' ', 1)
        else:
            first, last = '', author
        people.append('<b:Person><b:Last>'+escape(last.strip())+'</b:Last><b:First>'+escape(first.strip())+'</b:First></b:Person>')
    fields = dict(Tag=tag, SourceType=kind, Title=source_title(item), Year=str(meta.get('year') or '').strip() or 'n.d.')
    for field, key in [('JournalName', 'journal'), ('Publisher', 'publisher'), ('City', 'city'), ('Volume', 'volume'), ('Issue', 'issue'), ('Pages', 'pages'), ('URL', 'url'), ('StandardNumber', 'doi')]:
        if meta.get(key):
            fields[field] = meta[key]
    xml = '<b:Source xmlns:b="http://schemas.microsoft.com/office/word/2004/10/bibliography">'
    xml += ''.join('<b:'+k+'>'+escape(str(v))+'</b:'+k+'>' for k, v in fields.items())
    if people:
        xml += '<b:Author><b:Author><b:NameList>'+''.join(people)+'</b:NameList></b:Author></b:Author>'
    return tag, xml+'</b:Source>'

def _document_key(value):
    if value.lower().startswith(('file:', 'https:', 'http:')):
        value = urllib.parse.unquote(value)
    if value.lower().startswith('file:'):
        value = value[5:].lstrip('/')
    return value.replace('/', '\\').lower()

def _word_application(host, client, com):
    try:
        app = client.GetActiveObject('Word.Application')
        if not host or any(_document_key(app.Documents.Item(i).FullName) == _document_key(host)
                           for i in range(1, app.Documents.Count + 1)):
            return app
    except com.com_error:
        pass
    if host:
        table = com.GetRunningObjectTable()
        context = com.CreateBindCtx(0)
        for moniker in table.EnumRunning():
            try:
                if _document_key(moniker.GetDisplayName(context, None)) != _document_key(host):
                    continue
                doc = client.Dispatch(table.GetObject(moniker).QueryInterface(com.IID_IDispatch))
                if _document_key(doc.FullName) == _document_key(host):
                    return doc.Application
            except com.com_error:
                continue
    raise ValueError('This document was not found among open Word documents. Activate it and refresh the connection.')

def command(root, action, payload, application=None):
    try:
        import pythoncom
        import win32com.client
    except ImportError:
        return {'ok': False, 'error': 'The Word citation service could not load. Close Word and run Repair installation in Claim Viewer Settings.'}
    if action == 'claims':  # reads the app's data on disk; Word is not involved
        try:
            library = json.loads(pathlib.Path(root, 'library.json').read_text(encoding='utf-8'))
            return {'ok': True, 'claims': claims_of(root, library, str(payload.get('source') or ''))}
        except Exception as e:
            return {'ok': False, 'error': str(e)[:300]}
    owns_com = application is None
    if owns_com:
        pythoncom.CoInitialize()
    try:
        app = application if application is not None else _word_application(payload.get('host_document', ''), win32com.client, pythoncom)
        if not app.Documents.Count:
            raise ValueError('Open a Word document first.')
        doc = app.ActiveDocument
        if payload.get('host_document'):
            if _document_key(payload['host_document']) != _document_key(doc.FullName):
                raise ValueError('This task pane is attached to a different Word document. Activate this document and refresh.')
        if payload.get('document') and payload['document'] != doc.FullName:
            raise ValueError('The active Word document changed. Refresh the connection before inserting.')
        if action == 'state':
            return {'ok': True, 'document': doc.FullName, 'name': doc.Name,
                    'selection': app.Selection.Text[:80000], 'styles': styles(),
                    'style': app.Bibliography.BibliographyStyle}
        if doc.ReadOnly:
            raise ValueError('This Word document is read-only.')
        if action == 'style':
            style = payload.get('style')
            if style not in styles():
                raise ValueError('Choose a bibliography style installed in Word.')
            app.Options.BibliographyStyle = style
        elif action == 'citation':
            form = payload.get('form', 'parenthetical')
            if form not in ('parenthetical', 'narrative'):
                raise ValueError('Choose parenthetical or narrative citation.')
            wanted = payload.get('items') or [{'source': payload.get('source'), 'pages': payload.get('pages', '')}]
            if not isinstance(wanted, list) or not 1 <= len(wanted) <= 12:
                raise ValueError('Choose between one and twelve sources.')
            if form == 'narrative' and len(wanted) > 1:
                raise ValueError('A narrative citation names one source. Use the parenthetical form for several.')
            library = json.loads(pathlib.Path(root, 'library.json').read_text(encoding='utf-8'))
            existing = {doc.Bibliography.Sources.Item(i).Tag for i in range(1, doc.Bibliography.Sources.Count+1)}
            parts, merged = [], {}
            for entry in wanted:
                pages = str(entry.get('pages') or '').strip()
                if not re.fullmatch(r'[0-9ivxlcdmIVXLCDM,\-\u2013 ]{0,80}', pages):
                    raise ValueError('Use page numbers or ranges, such as 12 or 12\u201314.')
                ident = entry['source']
                item = library['items'][ident]
                if ident in merged:  # the same source twice becomes one entry with both page sets
                    merged[ident]['pages'] = ', '.join(x for x in (merged[ident]['pages'], pages) if x)
                    continue
                tag, xml = source_xml(ident, item)
                if tag not in existing:
                    doc.Bibliography.Sources.Add(xml)
                    existing.add(tag)
                merged[ident] = {'tag': tag, 'pages': pages, 'item': item}
            parts = list(merged.values())
            ident, item, pages = next(iter(merged)), parts[0]['item'], parts[0]['pages']
            tag = parts[0]['tag']
            # Collapse rather than replace selected writing.
            target = app.Selection.Range
            target.Collapse(0)
            if form == 'narrative':
                authors = [a.strip() for a in ((item.get('meta') or {}).get('author') or '').split(';') if a.strip()]
                names = [a.split(',', 1)[0].strip() if ',' in a else a.rsplit(' ', 1)[-1] for a in authors]
                author = source_title(item)
                if names:
                    author = names[0] if len(names) == 1 else ' and '.join(names) if len(names) == 2 else names[0]+' et al.'
                if 'APSA' in app.Bibliography.BibliographyStyle.upper() and len(names) == 3:
                    author = ', '.join(names[:-1])+', and '+names[-1]
                target.InsertAfter(author+' ')
                target.Collapse(0)
            if len(parts) > 1:  # one native field: CITATION a \\p "12" \\m b \\p "5"
                code = 'CITATION '+' \\m '.join(p['tag']+(' \\p "'+p['pages']+'"' if p['pages'] else '') for p in parts)
            else:
                code = 'CITATION '+tag+(' \\n \\t' if form == 'narrative' else '')+(' \\p "'+pages+'"' if pages else '')
            field = doc.Fields.Add(target, -1, code, True)
            field.Update()
            remember(root, merged.keys())
            # Move beyond the field's end marker; a collapsed Result range is still inside it.
            end = min(field.Result.End + 2, doc.Content.End - 1)
            doc.Range(end, end).InsertAfter(' ')
            app.Selection.SetRange(end + 1, end + 1)
        elif action == 'bibliography':
            target = app.Selection.Range
            target.Collapse(0)
            if not any(doc.Fields.Item(i).Code.Text.strip().upper().startswith('BIBLIOGRAPHY') for i in range(1, doc.Fields.Count+1)):
                doc.Fields.Add(target, -1, 'BIBLIOGRAPHY', True)
        elif action != 'refresh':
            raise ValueError('Unknown Word action.')
        # Word builds the bibliography from citation fields. Refresh those first,
        # even when the bibliography is above the citations in the document.
        bibliographies = []
        for i in range(1, doc.Fields.Count+1):
            f = doc.Fields.Item(i)
            code = f.Code.Text
            # Repair narrative fields created before title suppression was added.
            if (re.match(r'\s*CITATION\s+CV[0-9a-f]{20}\b', code, re.I)
                    and re.search(r'\\n(?=\s|$)', code)
                    and not re.search(r'\\t(?=\s|$)', code)):
                # Word prevents direct edits to native CITATION field codes.
                target = doc.Range(f.Code.Start - 1, f.Result.End + 1)
                font = f.Result.Font.Duplicate
                target.Delete()
                target.Collapse(1)
                f = doc.Fields.Add(target, -1, code.strip()+' \\t', True)
                f.Result.Font = font
            kind = f.Code.Text.strip().split(None, 1)
            if kind and kind[0].upper() == 'CITATION':
                f.Update()
            elif kind and kind[0].upper() == 'BIBLIOGRAPHY':
                bibliographies.append(f)
        for field in bibliographies:
            field.Update()
        return {'ok': True, 'document': doc.FullName, 'message': 'Word citations and bibliography updated.'}
    except Exception as e:
        return {'ok': False, 'error': str(e)[:500]}
    finally:
        if owns_com:
            pythoncom.CoUninitialize()
