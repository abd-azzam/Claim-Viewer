"""Claim Viewer: native window (pywebview over WebView2) for index.html, plus the library API.

The page runs over file://, so it cannot write files. Everything that touches the disk
(importing a PDF, saving library.json) goes through the js_api below.

At every start this rewrites sources.js from library.json, so the page sees the current
library: <script src="sources.js"> works over file:// where fetch() would be blocked.
"""
import base64
import ctypes
import functools
import hashlib
import html
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

import webview
if not getattr(sys, 'frozen', False):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cv_providers import Providers, dropped, with_retry
import word_citations
import word_service
import settings_service
import update_service
import library_tools
import ai_levels
import startup_assets

APP_DIR = os.path.dirname(sys.executable if getattr(sys, "frozen", False) else os.path.abspath(__file__))
ROOT = APP_DIR
# An installed binary can use an existing writable library without moving its profile.
_data_pointer = pathlib.Path(ROOT, "data-root.txt")
if _data_pointer.exists():
    ROOT = str(pathlib.Path(_data_pointer.read_text(encoding="utf-8").strip()).resolve(strict=True))
os.chdir(ROOT)
PDF_DIR = os.path.join(ROOT, "pdf")
LIB_PATH = os.path.join(ROOT, "library.json")
SRC_PATH = os.path.join(ROOT, "sources.js")
AI_PATH = os.path.join(ROOT, "ai.json")
INDEX = pathlib.Path(ROOT, "index.html")


def stop(msg):
    ctypes.windll.user32.MessageBoxW(0, msg, "Claim Viewer", 0x10)
    sys.exit(1)


_LOCKS = {}
_LOCK_GUARD = threading.Lock()
_VOICE_CACHE = None  # the voice list is fetched once per run: it costs a network round trip
_AI_DEFAULT_MODEL = "deepseek-flash"  # the gateway renamed its ids on 2026-10-25; deepseek-v4.1-flash-1017 is rejected
# The gateway serves a reasoning model, so reasoning_content and content share this budget. Measured
# 2026-10-26: 8000 was spent entirely on reasoning for a long passage and the answer was cut off or
# empty. Measured 2026-10-27: the gateway accepts 32768 and 65536; 16384 still ran out on a 1,500-word
# answer with heavy citation strings. The gateway accepts 65536, which is its ceiling, so that is the
# budget: the field cannot be dropped, because omitting max_tokens makes the server use its own
# (smaller) default and a long answer would be cut sooner.
_AI_MAX_TOKENS = 65536


def _lock_for(path):
    with _LOCK_GUARD:
        return _LOCKS.setdefault(os.path.normcase(os.path.abspath(path)), threading.Lock())


def _swap(tmp, path):
    """os.replace until the other handle lets go: 320 saves at once used to half-fail with WinError 5."""
    for i in range(40):
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if i == 39:
                raise
            time.sleep(0.01 * (1 + i % 5))


def _atomic(path, text):
    """Write beside the target under a unique name, then swap it in.

    A shared "<name>.tmp" made two saves collide with WinError 32, and a save that
    died halfway left the old file replaced by a truncated one."""
    d = os.path.dirname(path) or "."
    fd, tmp = tempfile.mkstemp(prefix=".tmp-", suffix=".part", dir=d)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
        with _lock_for(path):
            _swap(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _atomic_bytes(path, data):
    d = os.path.dirname(path) or "."
    fd, tmp = tempfile.mkstemp(prefix=".tmp-", suffix=".part", dir=d)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        with _lock_for(path):
            _swap(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def read_lib():
    """Read library.json, or an empty library, and never hand back a shape the page cannot read.

    A file that fails to parse is copied aside first: the next import used to replace a
    damaged library with a one-item one and the old readings were gone."""
    try:
        with open(LIB_PATH, encoding="utf-8-sig") as f:  # PowerShell 5.1 writes a BOM; json.load rejects it
            lib = json.load(f)
    except FileNotFoundError:
        lib = {"version": 1, "collections": [], "items": {}}
    except Exception:
        try:
            shutil.copy2(LIB_PATH, LIB_PATH + time.strftime(".damaged-%Y%m%d-%H%M%S.json"))
        except Exception:
            pass
        lib = {"version": 1, "collections": [], "items": {}}
    if not isinstance(lib, dict):
        lib = {"version": 1, "collections": [], "items": {}}
    lib.setdefault("collections", [])
    lib.setdefault("items", {})
    items = {}
    for k, v in list(lib["items"].items()):
        if not isinstance(k, str) or not isinstance(v, dict):
            continue  # a string item used to stop the app before the window opened
        if not isinstance(v.get("title"), str):
            v["title"] = str(v.get("title") or k)
        cols = v.get("collections")
        v["collections"] = [str(c) for c in cols] if isinstance(cols, list) else []
        items[k] = v
    lib["items"] = items
    lib["collections"] = [c for c in lib["collections"] if isinstance(c, dict) and isinstance(c.get("id"), str)]
    return lib


def write_lib(lib, restored=()):
    # A metadata save or an in-flight import must not resurrect a deleted reading.
    try:
        with open(LIB_PATH, encoding='utf-8-sig') as source:
            removed = json.load(source).get('_deleted', [])
    except (FileNotFoundError, json.JSONDecodeError):
        removed = []
    lib['_deleted'] = sorted((set(removed) | set(lib.get('_deleted', []))) - set(restored))
    for ident in lib['_deleted']:
        lib['items'].pop(ident, None)
    _atomic(LIB_PATH, json.dumps(lib, ensure_ascii=False, indent=1))


def _lib_mtime():
    """The version token the page sends back on its next save, so a stale copy cannot clobber."""
    try:
        return os.path.getmtime(LIB_PATH)
    except OSError:
        return 0


def meta_query_from_title(name):
    """Build a search string from a PDF file name: 'Bates-AreaStudiesPolitical-1997' -> 'Bates Area Studies Political 1997'."""
    s = re.sub(r"\.pdf$", "", os.path.basename(name or ""), flags=re.I)
    s = s.replace("_", " ").replace("-", " ")
    s = re.sub(r"([a-z])([A-Z])", r"\1 \2", s)
    s = re.sub(r"[^A-Za-z0-9 ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def write_sources(lib):
    """sources.js is the only way the file:// page can read the library at load."""
    rows = [{"id": i, "title": v.get("title") or i} for i, v in sorted(
        lib["items"].items(), key=lambda kv: (kv[1].get("title") or kv[0]).lower())]
    lib_json = json.dumps(lib, ensure_ascii=False).replace("</", "<\\/")
    body = "window.SOURCES=%s;\nwindow.LIBRARY=%s;\n" % (
        json.dumps(rows, ensure_ascii=False).replace("</", "<\\/"), lib_json)
    _atomic(SRC_PATH, "// Written by ClaimViewer.exe from library.json at every start. Do not edit.\n" + body)


RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
# Progress of a running import, read by the page while import_pdfs is still working.
_IMPORT = {"total": 0, "done": 0, "file": "", "finished": True}
_PENDING = {}  # token -> a duplicate PDF waiting for the user's Replace / No
_IMPORT_LOCK = threading.Lock()  # one import writes the library at a time; further sets wait their turn
_LIB_LOCK = threading.RLock()  # held only for one read-change-write of library.json, never across a whole import


def _stage_duplicate(stage, src, rid, name, identical, collection, lib):
    os.makedirs(stage, exist_ok=True)
    token = "%d-%d" % (time.time_ns(), len(_PENDING))
    path = os.path.join(stage, token + ".pdf")
    shutil.copy2(src, path)  # a dropped file's temporary copy is gone once the import returns
    _PENDING[token] = {"path": path, "id": rid, "name": name, "identical": identical, "folder": collection}
    item = lib["items"][rid]
    title = (item.get("meta") or {}).get("title") or item.get("title") or rid
    return {"token": token, "id": rid, "name": name, "identical": identical, "title": title}


def _file_reading(ident, item=None, folder=""):
    """Write one reading into library.json now, from a fresh read: an import that is cut short loses nothing,
    and it never overwrites what the page saved meanwhile."""
    with _LIB_LOCK:
        lib = read_lib()
        if item is not None:
            lib["items"][ident] = item
        it = lib["items"].get(ident)
        if it is not None and folder and folder not in it["collections"]:
            it["collections"] = it["collections"] + [folder]
        write_lib(lib, restored=[ident] if item is not None else ())
        write_sources(lib)


def _drop_ocr(rid):  # a replaced file with other content must not keep the old scan's text
    path = os.path.join(ROOT, "ocr.json")
    with _lock_for(path + ".__ocr_rmw"):
        try:
            with open(path, encoding="utf-8") as fh:
                allm = json.load(fh)
        except (OSError, ValueError):
            return
        if allm.pop(str(rid), None) is not None:
            _atomic(path, json.dumps(allm, ensure_ascii=False))
# --- your work, on disk -------------------------------------------------------------------------
# The page keeps its state (claims, notes, highlights, chat) in localStorage, which holds about
# 5 MB per origin. Past that a write silently did not happen. The page now mirrors every key here,
# and reads state.js when localStorage has no copy, so the browser cache is a cache and this file is
# the record. state.json is the same data in plain JSON for a backup; both sit next to the exe.
STATE_JSON = os.path.join(ROOT, "state.json")
STATE_JS = os.path.join(ROOT, "state.js")
_STATE = {"lock": threading.Lock(), "data": None, "dirty": False, "worker": None}


def _state_read():
    try:
        with open(STATE_JSON, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except Exception:
        return {}


def _state_write(data):
    try:
        txt = json.dumps(data, ensure_ascii=False)
        _atomic(STATE_JSON, txt)
        _atomic(STATE_JS, "// Written by ClaimViewer.exe from your stored keys. Do not edit.\n"
                          "window.CV_STATE=%s;\n" % txt.replace("</", "<\\/"))
        return True
    except Exception as e:
        print("state could not be written:", e)
        return False


def _state_loop():
    while True:
        time.sleep(0.5)  # coalesce a burst of keystroke saves into one write
        with _STATE["lock"]:
            if not _STATE["dirty"]:
                _STATE["worker"] = None
                return
            _STATE["dirty"] = False
            data = dict(_STATE["data"] or {})
        _state_write(data)


def state_put(key, value):
    """Store one key from the page. Never blocks the page: the write happens on a worker."""
    with _STATE["lock"]:
        if _STATE["data"] is None:
            _STATE["data"] = _state_read()
        if value is None or value == "":  # the page deleted this key
            _STATE["data"].pop(str(key), None)
        else:
            _STATE["data"][str(key)] = value
        _STATE["dirty"] = True
        start = _STATE["worker"] is None
        if start:
            _STATE["worker"] = threading.Thread(target=_state_loop, daemon=True)
    if start:
        _STATE["worker"].start()
    return {"ok": True, "bytes": len(value) if isinstance(value, str) else 0, "file": STATE_JSON}

OCR_ENGINE = 2        # 2: weak words stay in the text; 1 dropped every word under confidence 40 and lost words such as "2000s,"
_OCR_CACHE = {}       # {"stamp": mtime_ns of ocr.json, "data": parsed file}
_STREAM = {}          # token -> {"r": reasoning so far, "c": content so far, "done", "error"}
_STREAM_LOCK = threading.Lock()


def _register_stream(model):
    token = os.urandom(8).hex()
    state = {"r": "", "c": "", "done": False, "error": "", "model": model}
    cutoff = time.monotonic() - 600
    with _STREAM_LOCK:
        expired = [key for key, value in _STREAM.items()
                   if value.get("finished_at", cutoff) < cutoff]
        for key in expired:
            del _STREAM[key]
        _STREAM[token] = state
    return token, state


class _Blob(ctypes.Structure):
    _fields_ = [("n", ctypes.c_ulong), ("p", ctypes.POINTER(ctypes.c_ubyte))]


def _dpapi(data, protect):
    """Windows DPAPI: the bytes open only for the same Windows user on the same machine."""
    buf = ctypes.create_string_buffer(data, len(data))
    src, out = _Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_ubyte))), _Blob()
    f = ctypes.windll.crypt32.CryptProtectData if protect else ctypes.windll.crypt32.CryptUnprotectData
    if not f(ctypes.byref(src), None, None, None, None, 0, ctypes.byref(out)):
        raise OSError("DPAPI refused")
    try:
        return ctypes.string_at(out.p, out.n)
    finally:
        ctypes.windll.kernel32.LocalFree.argtypes = [ctypes.c_void_p]
        ctypes.windll.kernel32.LocalFree(out.p)


def _ai_save(c):
    """ai.json never holds the key in clear: it keeps key_enc, the DPAPI blob in base64."""
    d = {k: v for k, v in c.items() if k != "key"}
    if (c.get("key") or "").strip():
        d["key_enc"] = base64.b64encode(_dpapi(c["key"].strip().encode("utf-8"), True)).decode("ascii")
    _atomic(AI_PATH, json.dumps(d, ensure_ascii=False, indent=1))


def _ai_cfg():
    """The stored settings with the key decrypted in memory only. An old plaintext key is encrypted on first read."""
    try:
        with open(AI_PATH, encoding="utf-8-sig") as f:
            d = json.load(f)
        if not isinstance(d, dict):
            return {}
    except Exception:
        return {}
    enc = d.pop("key_enc", None)
    if enc:
        try:
            d["key"] = _dpapi(base64.b64decode(enc), False).decode("utf-8")
        except Exception:  # another Windows user or machine: the key is unreadable, so ask for it again
            d["key"] = ""
    elif (d.get("key") or "").strip():
        try:
            _ai_save(d)
        except Exception:  # keep working with the clear key rather than lose it
            pass
    return d


@functools.lru_cache(maxsize=1)
def _providers():
    service = Providers(pathlib.Path(ROOT, 'providers.json'),
                        lambda key: base64.b64encode(_dpapi(key.encode(), True)).decode(),
                        lambda secret: _dpapi(base64.b64decode(secret), False).decode(), _atomic)
    if not service.path.exists():
        c = _ai_cfg()
        if c.get('key'):
            base = c.get('base') or 'https://api.deepseek.com'
            host = urllib.parse.urlsplit(base).hostname
            provider = {'api.deepseek.com': 'deepseek', 'api.openai.com': 'openai', 'opencode.ai': 'opencode'}.get(host, 'custom')
            service.save(json.dumps(dict(name={'deepseek': 'DeepSeek', 'openai': 'OpenAI', 'opencode': 'OpenCode'}.get(provider, 'Saved provider'),
                                         base=base, model=c.get('model') or _AI_DEFAULT_MODEL,
                                         key=c['key'], protocol='chat', provider=provider, all_models=True)))
    return service


def _tts_cfg():
    """The voice lives in ai.json beside the model; a missing file just means the default voice."""
    d = _ai_cfg()
    return {"voice": d.get("voice") or "en-US-AriaNeural"}


_TESS = {"path": None, "checked": False}


def _tess_exe():
    """Find tesseract once: bundled ocr/ first, then PATH and usual install folders."""
    if _TESS["checked"]:
        return _TESS["path"]
    _TESS["checked"] = True
    for cand in (os.path.join(APP_DIR, "ocr", "tesseract.exe"),
                 os.path.join(ROOT, "ocr", "tesseract.exe"),
                 shutil.which("tesseract"),
                 r"C:\Program Files\Tesseract-OCR\tesseract.exe",
                 r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
                 os.path.join(os.environ.get("LOCALAPPDATA") or "", "Programs", "Tesseract-OCR", "tesseract.exe")):
        if cand and os.path.exists(cand):
            _TESS["path"] = cand
            break
    return _TESS["path"]


def _tess_version():
    exe = _tess_exe()
    if not exe:
        return ""
    try:
        r = subprocess.run([exe, "--version"], capture_output=True, text=True, timeout=20,
                           creationflags=0x08000000 if os.name == "nt" else 0)
        return (r.stdout or r.stderr or "").splitlines()[0][:80]
    except Exception:
        return ""


def _dialog(kind, **kw):
    """pywebview 6.2.1 has no window= argument; older builds took one to keep the dialog owned by the app."""
    if win is None:  # called before the window exists: no dialog rather than a crash
        return None
    try:
        return win.create_file_dialog(kind, window=win, **kw)
    except TypeError:
        return win.create_file_dialog(kind, **kw)


def safe_id(path):
    stem = re.sub(r"\.pdf$", "", os.path.basename(path), flags=re.I)
    stem = re.sub(r'[\\/:*?"<>|]', "-", stem).strip() or "untitled"
    if stem.split(".")[0].upper() in RESERVED:
        stem += "_"  # a reading called NUL.pdf used to create a file Windows cannot delete
    return stem


# Live Tesseract children, per OCR job, so the page can kill them instead of waiting them out.
_OCR_RUNS = {}
_OCR_DEAD = set()


def _ocr_kill(job):
    """Kill every Tesseract process started for this job, and refuse any later page of it."""
    if job:
        _OCR_DEAD.add(job)
        if len(_OCR_DEAD) > 400:
            _OCR_DEAD.clear()
    for p in _OCR_RUNS.pop(job, []):
        try:
            p.kill()
        except Exception:
            pass


def _ocr_spawn(cmd, job):
    """subprocess.run that can be killed: the page keeps the handle in the registry."""
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         creationflags=0x08000000 if os.name == "nt" else 0)
    if job:
        _OCR_RUNS.setdefault(job, []).append(p)
    return p


def _ocr_wait(p, job):
    try:
        out, err = p.communicate(timeout=180)
    except subprocess.TimeoutExpired:
        p.kill()
        p.communicate()
        raise
    finally:
        if job and job in _OCR_RUNS:
            try:
                _OCR_RUNS[job].remove(p)
            except ValueError:
                pass
    return p.returncode, (out or b""), (err or b"")


class Api:
    def save_pdf(self, name, b64):  # PDF-only save dialog; "" when cancelled
        try:
            r = _dialog(webview.FileDialog.SAVE, save_filename=name, file_types=("PDF files (*.pdf)",))
        except Exception:
            return ""
        if not r:
            return ""
        f = r if isinstance(r, str) else r[0]
        if not f.lower().endswith(".pdf"):
            f += ".pdf"
        try:
            data = base64.b64decode(b64, validate=True)  # decode first: a bad payload used to leave a 0-byte file
        except Exception:
            return ""
        _atomic_bytes(f, data)
        return f

    def write_pdf(self, name, b64):
        """Replace the library copy of one reading with the bytes the page built (an OCR text layer
        written into the PDF). The original is kept once beside it as <name>.original.pdf, so the
        scanned file is never gone. Nothing is re-imported: the library entry and the claims that
        point at it keep working."""
        rid = os.path.basename(str(name or ""))
        if not rid or rid != str(name or ""):
            return {"error": "bad reading id"}
        src = os.path.join(PDF_DIR, rid + ".pdf")
        if not os.path.isfile(src):
            return {"error": "that reading has no PDF in the app"}
        try:
            data = base64.b64decode(b64 or "", validate=True)
        except Exception:
            return {"error": "the PDF could not be decoded"}
        if not data.startswith(b"%PDF"):
            return {"error": "the result is not a PDF"}
        bak = os.path.join(PDF_DIR, rid + ".original.pdf")
        try:
            if not os.path.exists(bak):
                shutil.copy2(src, bak)  # one backup, never overwritten by a second pass
            _atomic_bytes(src, data)
            return {"ok": True, "bytes": len(data), "backup": os.path.basename(bak)}
        except Exception as e:
            return {"error": str(e)}

    def save_image(self, name, b64):  # PNG/JPG save dialog for a graph export; "" when cancelled
        ext = os.path.splitext(name)[1].lower() or ".png"  # the dialog lists the three image types and nothing else
        types = ("PNG image (*.png)", "JPG image (*.jpg)", "JPEG image (*.jpeg)")
        try:
            r = _dialog(webview.FileDialog.SAVE, save_filename=name, file_types=types)
        except Exception:
            return ""
        if not r:
            return ""
        f = r if isinstance(r, str) else r[0]
        if not f.lower().endswith((".png", ".jpg", ".jpeg")):
            f += ext or ".png"
        try:
            data = base64.b64decode(b64, validate=True)
        except Exception:
            return ""
        _atomic_bytes(f, data)
        return f

    def save_pages(self, text):  # reading positions live beside the library, so a wiped WebView2 profile does not lose them
        try:
            d = json.loads(text)
            if not isinstance(d, dict):
                return {"ok": False, "error": "not a page map"}
            clean = {}
            for k, v in d.items():
                try:
                    n = int(v)
                except Exception:
                    continue
                if n > 0:
                    clean[str(k)] = n
            _atomic(os.path.join(ROOT, "last-pages.json"), json.dumps(clean, ensure_ascii=False))
            return {"ok": True, "count": len(clean)}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def load_pages(self):
        try:
            with open(os.path.join(ROOT, "last-pages.json"), encoding="utf-8") as fh:
                d = json.load(fh)
            return d if isinstance(d, dict) else {}
        except Exception:
            return {}

    # OCR text per reading, kept beside the library. localStorage holds about 5 MB and a dense
    # page of boxes is 32 KB, so a long book overflowed it and the write failed silently; this
    # file has no quota and survives a wiped WebView2 profile.
    def save_citations_manual(self, text):  # your own citation entries; extract_citations.py never writes this file
        try:
            d = json.loads(text)
            if not isinstance(d, dict) or not all(isinstance(v, list) for v in d.values()):
                return {"ok": False, "error": "not a citation map"}
            _atomic(os.path.join(ROOT, "citations-manual.js"), "window.CITATIONS_MANUAL=" + json.dumps(d, ensure_ascii=False) + ";")
            return {"ok": True, "items": len(d)}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def save_ocr(self, rid, text):
        try:
            d = json.loads(text)
            if not isinstance(d, dict):
                return {"ok": False, "error": "not an ocr map"}
            clean = {}
            for k, v in d.items():
                try:
                    n = int(k)
                except Exception:
                    continue
                if isinstance(v, str) and v.strip() and n > 0:
                    clean[str(n)] = v
            if not clean:
                return {"ok": False, "error": "nothing to save"}
            path = os.path.join(ROOT, "ocr.json")
            # _atomic takes _lock_for(path) itself; wrapping it in the same lock deadlocked,
            # because threading.Lock is not reentrant. Serialise the read-modify-write on a
            # separate lock keyed to the same path.
            lock = _lock_for(path + ".__ocr_rmw")
            with lock:
                allm = {}
                try:
                    with open(path, encoding="utf-8") as fh:
                        loaded = json.load(fh)
                    if isinstance(loaded, dict):
                        allm = loaded
                    else:
                        raise ValueError("not a dict")
                except FileNotFoundError:
                    pass
                except Exception:
                    # A corrupt file must never be silently replaced: that dropped every other
                    # reading's text on the next save. Move it aside so it can be inspected.
                    try:
                        if os.path.exists(path):
                            os.replace(path, path + ".bad")
                    except OSError:
                        pass
                allm[str(rid)] = clean
                _atomic(path, json.dumps(allm, ensure_ascii=False))
            return {"ok": True, "pages": len(clean)}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def load_ocr(self, rid):
        try:
            p = os.path.join(ROOT, "ocr.json")
            stamp = os.stat(p).st_mtime_ns
            if _OCR_CACHE.get("stamp") != stamp:  # parsed once per change of the file, not on every PDF open
                with open(p, encoding="utf-8") as fh:
                    allm = json.load(fh)
                _OCR_CACHE.update(stamp=stamp, data=allm if isinstance(allm, dict) else {})
            d = _OCR_CACHE["data"].get(str(rid))
            return d if isinstance(d, dict) else {}
        except Exception:
            return {}

    def library_version(self):  # the page seeds LIBMT from this, so its very first save is guarded
        return {"ok": True, "mtime": _lib_mtime()}

    def delete_library_item(self, ident):
        with _LIB_LOCK:
            return self._delete_library_item(ident)

    def _delete_library_item(self, ident):
        backup = None
        try:
            library = read_lib()
            before = json.loads(json.dumps(library))
            backup = library_tools.remove_item(ROOT, ident, library)
            write_lib(library)
            write_sources(library)
            return {'ok': True, 'library': library, 'mtime': _lib_mtime(), 'backup': backup}
        except Exception as e:
            if backup:
                for path in pathlib.Path(backup).glob('*.pdf'):
                    shutil.move(str(path), str(pathlib.Path(PDF_DIR, path.name)))
                write_lib(before, restored=[ident])
                write_sources(before)
            return {'ok': False, 'error': str(e)}

    def lookup_doi(self, doi):
        return library_tools.lookup_doi(doi)

    def save_library(self, text, base_mtime=0):
        with _LIB_LOCK:
            return self._save_library(text, base_mtime)

    def _save_library(self, text, base_mtime=0):
        try:
            lib = json.loads(text)
            if not isinstance(lib, dict) or not isinstance(lib.get("collections"), list) or not isinstance(lib.get("items"), dict):
                return {"ok": False, "error": "not a library"}
            # A stale in-memory copy must never overwrite a newer library.json: two saves racing
            # (web fill + a cell edit, or two windows) silently dropped one of them.
            try:
                cur = os.path.getmtime(LIB_PATH)
                if base_mtime and cur > float(base_mtime) + 1.5:
                    return {"ok": False, "error": "stale", "mtime": cur}
            except OSError:
                pass
            disk = read_lib()
            gone = set(disk.get("_deleted", [])) | set(lib.get("_deleted", []))
            for k, v in disk["items"].items():
                if k not in gone:  # a page copy older than an import must not drop the new reading
                    lib["items"].setdefault(k, v)
            for k, v in lib["items"].items():
                if not isinstance(k, str) or not isinstance(v, dict):
                    return {"ok": False, "error": "item %r is not an object" % (k,)}
                if not isinstance(v.get("title"), str):
                    return {"ok": False, "error": "item %r has no text title" % (k,)}
                if not isinstance(v.get("collections", []), list):
                    return {"ok": False, "error": "item %r has no collection list" % (k,)}
            for c in lib["collections"]:
                if not isinstance(c, dict) or not isinstance(c.get("id"), str):
                    return {"ok": False, "error": "a collection is not an object with an id"}
            write_lib(lib)  # nothing is written until the whole library checks out
            write_sources(lib)
            return {"ok": True, "mtime": _lib_mtime()}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def import_pdf_data(self, items, collection=""):
        """Import PDFs that were dropped on the page. The browser never reveals a file path, so the
        bytes come through here, land in a temp file with their real name, and the normal import
        (copy, metadata lookup, dedupe) takes it from there."""
        if not isinstance(items, list) or not items:
            return {"error": "nothing to import"}
        tmpdir = tempfile.mkdtemp(prefix="cv-drop-")
        paths, total = [], 0
        try:
            for it in items[:20]:
                it = it or {}
                name = os.path.basename(str(it.get("name") or "dropped.pdf"))
                if not name.lower().endswith(".pdf"):
                    continue
                try:
                    raw = base64.b64decode(it.get("b64") or "")
                except Exception:
                    continue
                total += len(raw)
                if total > 120 * 1024 * 1024:
                    return {"error": "the dropped files are too large (120 MB at a time)"}
                p = os.path.join(tmpdir, name)
                with open(p, "wb") as f:
                    f.write(raw)
                paths.append(p)
            if not paths:
                return {"error": "no PDF in what was dropped"}
            return self.import_pdfs(collection or "", paths)
        finally:
            shutil.rmtree(tmpdir, ignore_errors=True)

    def pick_pdfs(self):
        """Only the file picker, so a new set can be chosen while an earlier one is still importing."""
        try:
            picked = _dialog(webview.FileDialog.OPEN, allow_multiple=True, file_types=("PDF files (*.pdf)",))
        except Exception as e:
            return {"error": str(e)}
        return {"paths": [str(p) for p in picked or []]}

    def import_pdfs(self, collection="", paths=None):
        with _IMPORT_LOCK:
            return self._import_pdfs(collection, paths)

    def _import_pdfs(self, collection="", paths=None):
        if paths:  # testing hook: the native dialog cannot be driven from the page
            picked = list(paths)
        else:
            try:
                picked = _dialog(webview.FileDialog.OPEN, allow_multiple=True,
                                 file_types=("PDF files (*.pdf)",))
            except Exception as e:
                return {"error": str(e)}
        if not picked:
            return {"added": [], "library": read_lib()}
        os.makedirs(PDF_DIR, exist_ok=True)
        lib = read_lib()
        added, failed, duplicates = [], [], []
        had = {k.lower(): k for k in lib["items"]}  # what the library held before this pick
        stage = os.path.join(ROOT, "data", "pending-replace")
        if not _PENDING:  # leftovers from a closed app; a waiting question keeps its files
            shutil.rmtree(stage, ignore_errors=True)
        taken = {k.lower() for k in lib["items"]}
        try:  # NTFS is case-insensitive: "Smith.pdf" and "smith.pdf" are the same file on disk
            taken |= {os.path.splitext(f)[0].lower() for f in os.listdir(PDF_DIR)}
        except OSError:
            pass
        # Same bytes = same PDF, whatever its name. ponytail: compare sizes first and hash only
        # same-size files, so a large pdf\ folder stays cheap. ".original.pdf" is the backup an
        # annotation save keeps, so it counts for its reading too.
        ids = {k.lower(): k for k in lib["items"]}
        by_size, digests = {}, {}
        try:
            listing = os.listdir(PDF_DIR)
        except OSError:
            listing = []
        for f in listing:
            stem, ext = os.path.splitext(f)
            rid = ids.get((stem[:-9] if stem.lower().endswith(".original") else stem).lower())
            if ext.lower() == ".pdf" and rid:
                p = os.path.join(PDF_DIR, f)
                try:  # one unreadable library PDF must not hide the others from the check
                    by_size.setdefault(os.path.getsize(p), []).append((p, rid))
                except OSError:
                    pass

        def digest(p, quiet=False):  # quiet: a library PDF we cannot read is skipped, not blamed on the new file
            if p not in digests:
                try:
                    h = hashlib.sha256()
                    with open(p, "rb") as fh:
                        for chunk in iter(lambda: fh.read(1 << 20), b""):
                            h.update(chunk)
                    digests[p] = h.hexdigest()
                except OSError:
                    if not quiet:
                        raise
                    digests[p] = None
            return digests[p]
        _IMPORT.update(total=len(picked), done=0, file="", finished=False)
        for src in picked:
            name = os.path.basename(str(src))
            _IMPORT["file"] = name
            try:
                if not str(src).lower().endswith(".pdf"):
                    continue
                if not os.path.isfile(src):
                    failed.append([name, "file not found"])
                    continue
                size = os.path.getsize(src)
                if size == 0:
                    failed.append([name, "empty file"])
                    continue
                same = by_size.get(size, [])
                d = digest(src) if same else None
                dup = next((r for p, r in same if d is not None and digest(p, quiet=True) == d), None) if same else None
                base = safe_id(src)
                if dup and dup.lower() not in had:  # the same file twice in this pick
                    failed.append([name, "picked twice"])
                    continue
                rid = dup or had.get(base.lower())
                if rid:  # already in the library: the page asks before anything changes
                    duplicates.append(_stage_duplicate(stage, src, rid, name, bool(dup), collection, lib))
                    continue
                i, n = base, 2
                while i.lower() in taken:  # same file name twice: keep both
                    i = "%s (%d)" % (base, n)
                    n += 1
                dst = os.path.join(PDF_DIR, i + ".pdf")
                if os.path.normcase(os.path.abspath(src)) != os.path.normcase(os.path.abspath(dst)):
                    shutil.copy2(src, dst)  # picking a file already in pdf\\ threw WinError 32
                lib["items"][i] = {"title": i, "collections": [collection] if collection else [],
                                   "tags": [], "addedAt": int(time.time() * 1000)}
                taken.add(i.lower())
                by_size.setdefault(size, []).append((dst, i))  # the same PDF twice in one batch
                _file_reading(i, lib["items"][i])  # recorded now: the web lookups below can take minutes
                added.append(i)
            except Exception as e:  # one unreadable file must not strand the rest of the batch
                failed.append([name, str(e)])
        # Fill each new reading's bibliography from the web as it arrives, so the library is
        # usable without pressing anything. A failure here must never lose the import.
        filled = 0
        for i in added:
            try:
                q = meta_query_from_title(i)
                if not q:
                    continue
                got = self.lookup_meta(q)
                if got and got.get("ok"):
                    m = lib["items"][i].setdefault("meta", {})
                    for k in ("type", "title", "author", "year", "journal", "volume", "issue",
                              "pages", "doi", "publisher", "city", "isbn"):
                        if not m.get(k) and got.get(k):
                            m[k] = got[k]
                    filled += 1
            except Exception:
                pass
        with _LIB_LOCK:
            fresh = read_lib()  # the page may have filed or edited readings while the web lookups ran
            for i in added:
                meta = lib["items"].get(i, {}).get("meta")
                if meta and i in fresh["items"]:
                    fresh["items"][i]["meta"] = {**meta, **(fresh["items"][i].get("meta") or {})}
            if added:
                write_lib(fresh)
                write_sources(fresh)
        _IMPORT.update(done=len(picked), file="", finished=True)
        return {"added": added, "failed": failed, "duplicates": duplicates, "library": fresh, "filled": filled,
                "mtime": _lib_mtime()}  # the page adopts this: its in-memory LIB is stale after a write

    def resolve_duplicates(self, tokens, replace=False):
        with _IMPORT_LOCK:
            return self._resolve_duplicates(tokens, replace)

    def _resolve_duplicates(self, tokens, replace=False):
        """Replace: the new file takes the reading's place; the old files go to the recovery folder and claims and
        details stay. No: an identical file is dropped; a different file with the same name is added as a copy."""
        try:
            picked = [_PENDING.pop(t) for t in (tokens or []) if t in _PENDING]
            lib = read_lib()
            replaced, added, filed = [], [], []

            def file_into(it):  # an existing reading also goes into the folder it was uploaded to
                have = lib["items"].get(it["id"], {}).get("collections", [])
                if it["folder"] and it["folder"] not in have:
                    filed.append(it["id"])
                _file_reading(it["id"], folder=it["folder"])
            for it in picked:
                if replace and it["id"] in lib["items"]:
                    old = pathlib.Path(PDF_DIR, it["id"] + ".pdf")
                    backup = pathlib.Path(ROOT, "data", "replaced-readings", str(time.time_ns()))
                    backup.mkdir(parents=True)
                    moved = [(p, backup / p.name) for p in (old, old.with_name(it["id"] + ".original.pdf")) if p.is_file()]
                    for src, dst in moved:
                        shutil.move(str(src), str(dst))
                    try:
                        shutil.move(it["path"], str(old))
                    except OSError:
                        for src, dst in moved:
                            shutil.move(str(dst), str(src))
                        raise
                    if not it["identical"]:
                        _drop_ocr(it["id"])
                    replaced.append(it["id"])
                    file_into(it)
                elif not replace and not it["identical"]:
                    taken = {k.lower() for k in lib["items"]} | {f[:-4].lower() for f in os.listdir(PDF_DIR) if f.lower().endswith(".pdf")}
                    base = safe_id(it["name"])
                    i, n = base, 2
                    while i.lower() in taken:
                        i, n = "%s (%d)" % (base, n), n + 1
                    shutil.move(it["path"], os.path.join(PDF_DIR, i + ".pdf"))
                    lib["items"][i] = {"title": i, "collections": [it["folder"]] if it["folder"] else [],
                                       "tags": [], "addedAt": int(time.time() * 1000)}
                    _file_reading(i, lib["items"][i])
                    added.append(i)
                else:
                    os.remove(it["path"])
                    if it["id"] in lib["items"]:
                        file_into(it)
            return {"ok": True, "replaced": replaced, "added": added, "filed": filed, "library": read_lib(),
                    "mtime": _lib_mtime()}
        except Exception as e:
            return {"ok": False, "error": str(e)[:300]}

    def import_progress(self):
        """The page polls this while import_pdfs runs, so a long import shows which file it is on."""
        return dict(_IMPORT)

    def ai_status(self):  # the Ask AI tab asks this before it shows the key box
        c = _ai_cfg()
        return {"has_key": bool((c.get("key") or "").strip()) or bool(_providers().list()), "base": c.get("base") or "",
                "model": c.get("model") or "deepseek-chat", "voice": c.get("voice") or ""}

    def ai_connections(self, action='list', payload=''):
        try:
            service = _providers()
            ident = None
            if action == 'models':
                catalog = service.catalog(payload)
                return {'ok': True, 'models': [mid for mid, _ in catalog], 'labels': dict(catalog)}
            if action == 'save':
                ident = service.save(payload)
            elif action == 'delete':
                service.delete(payload)
            elif action != 'list':
                raise ValueError('Unknown connection action')
            return {'ok': True, 'connections': service.list(), 'id': ident}
        except Exception as e:
            return {'ok': False, 'error': str(e)[:300]}

    def app_settings(self, action='info'):
        try:
            updates = pathlib.Path(ROOT, "updates")
            if action == "version":
                return {"ok": True, "version": update_service.VERSION}
            if action == "check-update":
                with _lock_for(str(updates)):
                    return update_service.download_latest(updates)
            if action == "open-updates":
                updates.mkdir(exist_ok=True)
                os.startfile(updates)
                return {"ok": True, "message": "Opened the update folder."}
            return settings_service.command(ROOT, action, sys.executable, webview.windows[0] if webview.windows else None)
        except Exception as e:
            return {'ok': False, 'error': str(e)[:300]}

    def word_action(self, action='state', payload='{}'):
        return word_citations.command(ROOT, action, json.loads(payload))

    def word_sources(self, include_details=False):
        library = read_lib()
        sources = word_citations.sources(ROOT, library)
        if include_details:
            return {'sources': sources, 'collections': library.get('collections') or [], 'styles': word_citations.styles(),
                    'recent': word_citations.recent(ROOT)}
        return sources

    def ai_set_key(self, key="", base=None):
        """Save the key and an optional base URL. An empty key keeps the stored one; base None keeps the stored base, "" clears it."""
        key = (key or "").strip()
        base = None if base is None else base.strip().rstrip("/")
        if base and not base.lower().startswith(("http://", "https://")):
            return {"ok": False, "error": "the base URL must start with http:// or https://"}
        c = _ai_cfg()
        if key:
            c["key"] = key
        if not (c.get("key") or "").strip():
            return {"ok": False, "error": "paste an API key first"}
        if base:
            c["base"] = base
        elif base is not None:
            c.pop("base", None)
        c.setdefault("model", "deepseek-chat")
        try:
            _ai_save(c)
        except Exception as e:
            return {"ok": False, "error": "could not store the key: %s" % e}
        return {"ok": True, "has_key": True, "base": c.get("base") or "", "model": c["model"]}

    def ai_models(self):  # the picker asks what the endpoint really serves, so a renamed id cannot break it
        c = _ai_cfg()
        profiles = _providers().list()
        if profiles:
            choices, labels, errors = _providers().choices()
            return {'ok': True, 'models': choices, 'labels': labels, 'warnings': errors}
        key = (c.get("key") or "").strip()
        if not key:
            return {"ok": False, "models": [], "error": "no API key yet"}
        base = (c.get("base") or "https://api.deepseek.com").rstrip("/")
        req = urllib.request.Request(base + "/models",
                                     headers={"Authorization": "Bearer " + key})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                j = json.loads(r.read().decode("utf-8"))
            ids = [m.get("id") for m in (j.get("data") or []) if isinstance(m, dict) and m.get("id")]
            return {"ok": True, "models": ids[:40]}
        except urllib.error.HTTPError as e:
            return {"ok": False, "models": [], "error": "HTTP %s" % e.code}
        except Exception as e:
            return {"ok": False, "models": [], "error": str(e)[:200]}

    def ai_levels(self, model=""):
        """The thinking levels this model accepts, and the one chosen for it."""
        base, name = self._model_target(model)
        return {"ok": True, "levels": ["default"] + ai_levels.levels_for(base, name), "level": ai_levels.get(ROOT, model)}

    def ai_set_level(self, model="", level="default"):
        if level != "default" and level not in ai_levels.ALL + ["none", "minimal"]:
            return {"ok": False, "error": "unknown thinking level"}
        ai_levels.put(ROOT, model, level)
        return {"ok": True, "level": level}

    def _model_target(self, model):
        if model.startswith("profile:"):
            ident, _, chosen = model[8:].partition(":")
            profile = _providers().read().get(ident) or {}
            return profile.get("base") or "", urllib.parse.unquote(chosen) if chosen else profile.get("model") or ""
        c = _ai_cfg()
        return c.get("base") or "https://api.deepseek.com", model or c.get("model") or _AI_DEFAULT_MODEL

    def ai_chat(self, messages_json, model=""):  # The page cannot POST from file://.
        if model.startswith('profile:'):
            try:
                return _providers().chat(model[8:], json.loads(messages_json))
            except Exception as e:
                return {'ok': False, 'error': str(e)[:300]}
        c = _ai_cfg()
        key = (c.get("key") or "").strip()
        if not key:
            return {"ok": False, "error": "no API key yet: paste one in the Ask AI tab"}
        try:
            msgs = json.loads(messages_json)
            if not isinstance(msgs, list) or not msgs:
                return {"ok": False, "error": "no messages"}
        except Exception as e:
            return {"ok": False, "error": "bad messages: %s" % e}
        base = (c.get("base") or "https://api.deepseek.com").rstrip("/")
        url = base if base.endswith("/chat/completions") else base + "/chat/completions"
        want = (model or "").strip() or (c.get("model") or _AI_DEFAULT_MODEL)
        if not re.match(r"^[A-Za-z0-9._:\-]{1,64}$", want):  # only a plain id reaches the request body
            want = c.get("model") or _AI_DEFAULT_MODEL
        body = json.dumps(ai_levels.apply({"model": want, "messages": msgs[-14:], "temperature": 0.3,
                                           "max_tokens": _AI_MAX_TOKENS, "stream": False}, "chat", base,
                                          ai_levels.get(ROOT, want))).encode("utf-8")
        req = urllib.request.Request(
            url, data=body,
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + key})
        # The gateway sometimes returns HTTP 200 with an empty message: measured on the same
        # question, caps of 6k, 12k and 27k chars came back empty while 20k answered. One silent
        # retry turns a dead answer into a real one without the caller ever seeing the failure.
        txt = ""
        think = ""  # the gateway's reasoning_content: the reader asked to see it beside the answer
        for _attempt in (1, 2):
            try:
                with urllib.request.urlopen(req, timeout=120) as r:
                    j = json.loads(r.read().decode("utf-8"))
            except urllib.error.HTTPError as e:
                try:
                    msg = json.loads(e.read().decode("utf-8")).get("error", {}).get("message") or str(e)
                except Exception:
                    msg = str(e)
                return {"ok": False, "error": "%s (HTTP %s)" % (msg[:300], e.code)}
            except Exception as e:
                if dropped(e) and _attempt == 1:  # the connection closed before an answer: ask once more
                    time.sleep(2)
                    continue
                return {"ok": False, "error": "The provider closed the connection. Try again, or choose a lower thinking level."
                        if dropped(e) else str(e)[:300]}
            try:
                _m = j["choices"][0]["message"]
                txt = _m.get("content") or ""
                think = _m.get("reasoning_content") or _m.get("reasoning") or ""
            except Exception:
                return {"ok": False, "error": "unexpected reply: " + json.dumps(j)[:200]}
            if isinstance(txt, str) and txt.strip():
                break
            txt = ""
        if not txt:
            _fin = ""
            try:
                _fin = str((j.get("choices") or [{}])[0].get("finish_reason") or "")
            except Exception:
                pass
            if _fin == "length":
                return {"ok": False, "error": "the model used its whole token budget on reasoning and never wrote an answer. Try a shorter question."}
            return {"ok": False, "error": "the model sent an empty reply twice: try again or pick another model"}
        return {"ok": True, "text": txt, "model": j.get("model") or "", "reasoning": str(think)[:20000],
                "finish": j["choices"][0].get("finish_reason") or ""}

    def ai_stream(self, messages_json, model=""):
        if model.startswith('profile:'):
            tok, st = _register_stream(model)

            def profile_run():
                try:
                    _providers().stream(model[8:], json.loads(messages_json), st)
                    if not st['c'].strip():
                        st['error'] = (
                            'The model used its whole output budget on reasoning and wrote no answer. '
                            'Choose a lower thinking level or try again.'
                            if st.get('finish') == 'length' else 'The provider sent no answer text.'
                        )
                except Exception as e:
                    st['error'] = str(e)[:300]
                finally:
                    st['finished_at'] = time.monotonic()
                    st['done'] = True

            threading.Thread(target=profile_run, daemon=True).start()
            return {'ok': True, 'token': tok, 'model': model}
        """Start a streamed reply and return a token the page polls.

        The page cannot hold an HTTP stream open through the bridge, so the request runs in a
        thread and the page reads a buffer: the model's reasoning arrives while it thinks, which
        is what the reader asked to see."""
        c = _ai_cfg()
        key = (c.get("key") or "").strip()
        if not key:
            return {"ok": False, "error": "no API key yet: paste one in the Ask AI tab"}
        try:
            msgs = json.loads(messages_json)
            if not isinstance(msgs, list) or not msgs:
                return {"ok": False, "error": "no messages"}
        except Exception as e:
            return {"ok": False, "error": "bad messages: %s" % e}
        base = (c.get("base") or "https://api.deepseek.com").rstrip("/")
        url = base if base.endswith("/chat/completions") else base + "/chat/completions"
        want = (model or "").strip() or (c.get("model") or _AI_DEFAULT_MODEL)
        if not re.match(r"^[A-Za-z0-9._:\-]{1,64}$", want):
            want = c.get("model") or _AI_DEFAULT_MODEL
        body = json.dumps(ai_levels.apply({"model": want, "messages": msgs[-14:], "temperature": 0.3,
                                           "max_tokens": _AI_MAX_TOKENS, "stream": True}, "chat", base,
                                          ai_levels.get(ROOT, want))).encode("utf-8")
        tok, st = _register_stream(want)

        def run():
            fin = ""

            def once():
                nonlocal fin
                req = urllib.request.Request(
                    url, data=body,
                    headers={"Content-Type": "application/json", "Accept": "text/event-stream",
                             "Authorization": "Bearer " + key})
                with urllib.request.urlopen(req, timeout=300) as r:
                    for raw in r:
                        if st.get("stop"):  # the reader pressed stop: close the connection, stop paying for tokens
                            break
                        line = raw.decode("utf-8", "replace").strip()
                        if not line.startswith("data:"):
                            continue
                        data = line[5:].strip()
                        if data == "[DONE]":
                            break
                        try:
                            j = json.loads(data)
                        except Exception:
                            continue
                        for ch in (j.get("choices") or []):
                            if ch.get("finish_reason"):
                                fin = ch["finish_reason"]
                            d = ch.get("delta") or {}
                            rc = d.get("reasoning_content") or d.get("reasoning")
                            if rc:
                                st["r"] += rc
                            if d.get("content"):
                                st["c"] += d["content"]

            try:
                with_retry(once, received=lambda: bool(st["c"] or st["r"]), stopped=lambda: bool(st.get("stop")),
                           on_retry=lambda: st.update(retry=True))
            except urllib.error.HTTPError as e:
                try:
                    msg = json.loads(e.read().decode("utf-8")).get("error", {}).get("message") or str(e)
                except Exception:
                    msg = str(e)
                st["error"] = "%s (HTTP %s)" % (msg[:300], e.code)
            except Exception as e:
                st["error"] = str(e)[:300]
            finally:
                # A reply with reasoning but no answer is a failure, not a result: the page used to
                # draw an empty bubble and store an empty answer, so the reader had to ask again to
                # see anything. Say so instead, and keep the reasoning for the page to show.
                if not st["c"].strip() and not st["error"]:
                    st["error"] = ("the model used its whole token budget on reasoning and wrote no answer"
                                   if fin == "length" else "the model sent an empty reply")
                st["finish"] = fin
                st["finished_at"] = time.monotonic()
                st["done"] = True

        threading.Thread(target=run, daemon=True).start()
        return {"ok": True, "token": tok, "model": want}

    def ai_stream_stop(self, token):
        st = _STREAM.get(str(token))
        if st:
            st["stop"] = True
        return {"ok": bool(st)}

    def ai_stream_poll(self, token):
        st = _STREAM.get(str(token))
        if not st:
            return {"ok": False, "error": "unknown stream"}
        done = st["done"]
        return {"ok": True, "r": st["r"][-40000:], "c": st["c"] if done else st["c"][-40000:],
                "done": done, "error": st["error"], "model": st["model"],
                "finish": st.get("finish", ""), "retry": bool(st.get("retry"))}

    def state_put(self, key, value):
        """The page mirrors its localStorage keys here after every save, so a full browser cache
        cannot lose a claim or a note."""
        return state_put(key, value)

    def state_flush(self):
        """Force the pending write now (the page calls it when the window hides)."""
        with _STATE["lock"]:
            data = dict(_STATE["data"] or {})
            _STATE["dirty"] = False
        ok = _state_write(data) if data else True
        return {"ok": ok, "file": STATE_JSON, "keys": len(data)}

    def ai_speak(self, text, voice=""):  # natural neural voice; the browser's own voice is robotic
        """Return base64 MP3 for one sentence. Empty audio means the machine is offline."""
        text = (text or "").strip()
        if not text:
            return {"ok": False, "error": "nothing to read"}
        if len(text) > 1200:
            text = text[:1200]
        v = (voice or "").strip() or _tts_cfg().get("voice") or "en-US-AriaNeural"
        if not re.match(r"^[a-z]{2}-[A-Z]{2}-[A-Za-z]{2,20}Neural$", v):
            v = "en-US-AriaNeural"
        try:
            import asyncio
            import edge_tts
        except Exception as e:
            return {"ok": False, "error": "edge-tts is not installed: %s" % e}
        async def go():
            com = edge_tts.Communicate(text, v)
            buf = bytearray()
            async for ch in com.stream():
                if ch.get("type") == "audio":
                    buf.extend(ch["data"])
            return bytes(buf)
        try:
            audio = asyncio.run(go())
        except Exception as e:
            return {"ok": False, "error": "the voice service did not answer: %s" % str(e)[:200]}
        if not audio:
            return {"ok": False, "error": "the voice service returned no audio"}
        return {"ok": True, "audio": base64.b64encode(audio).decode("ascii"), "voice": v}

    def ai_voices(self):  # the picker asks which voices exist; cached, because the list rarely changes
        """English voices only, grouped by accent. Falls back to a fixed list when offline."""
        global _VOICE_CACHE
        if _VOICE_CACHE is not None:
            return {"ok": True, "voices": _VOICE_CACHE, "cached": True}
        fallback = [
            {"id": "en-US-AriaNeural", "label": "Aria (US, female)"},
            {"id": "en-US-AndrewNeural", "label": "Andrew (US, male)"},
            {"id": "en-US-EmmaNeural", "label": "Emma (US, female)"},
            {"id": "en-US-BrianNeural", "label": "Brian (US, male)"},
            {"id": "en-GB-SoniaNeural", "label": "Sonia (UK, female)"},
            {"id": "en-GB-RyanNeural", "label": "Ryan (UK, male)"},
        ]
        try:
            import asyncio
            import edge_tts
            vs = asyncio.run(edge_tts.list_voices())
        except Exception as e:
            return {"ok": False, "voices": fallback, "error": "could not reach the voice service: %s" % str(e)[:160]}
        acc = {"en-US": "US", "en-GB": "UK", "en-AU": "Australia", "en-CA": "Canada", "en-IE": "Ireland",
               "en-IN": "India", "en-NZ": "New Zealand", "en-ZA": "South Africa", "en-SG": "Singapore",
               "en-KE": "Kenya", "en-NG": "Nigeria", "en-TZ": "Tanzania", "en-PH": "Philippines", "en-HK": "Hong Kong"}
        out = []
        for v in vs:
            sn = v.get("ShortName") or ""
            if not sn.startswith("en-"):
                continue
            loc = v.get("Locale") or ""
            name = re.sub(r"Neural$", "", sn.split("-")[-1])
            tag = ""
            if name.endswith("Multilingual"):
                name, tag = name[:-len("Multilingual")], ", multilingual"
            elif name.endswith("Expressive"):
                name, tag = name[:-len("Expressive")], ", expressive"
            sex = (v.get("Gender") or "").lower()
            out.append({"id": sn, "label": "%s (%s, %s%s)" % (name, acc.get(loc, loc), sex, tag),
                        "gender": sex, "locale": loc})
        # the six best-known voices first, then the rest by accent and name
        first = ["en-US-AriaNeural", "en-US-AndrewNeural", "en-US-EmmaNeural", "en-US-BrianNeural",
                 "en-GB-SoniaNeural", "en-GB-RyanNeural"]
        rank = {k: i for i, k in enumerate(first)}
        out.sort(key=lambda v: (rank.get(v["id"], 99), v["locale"], v["label"]))
        _VOICE_CACHE = out
        return {"ok": True, "voices": out, "cached": False}

    def ai_set_voice(self, voice=""):
        """Remember the chosen voice in ai.json beside the model."""
        v = (voice or "").strip()
        if not re.match(r"^[a-z]{2}-[A-Z]{2}-[A-Za-z]{2,24}Neural$", v):
            return {"ok": False, "error": "that is not a voice id"}
        c = _ai_cfg()
        c["voice"] = v
        try:
            _ai_save(c)
        except Exception as e:
            return {"ok": False, "error": "could not store the voice: %s" % e}
        return {"ok": True, "voice": v}
    def ocr_cancel(self, job=None):  # kill the scan the page is waiting on
        _ocr_kill(job)
        return {"ok": True}

    def ocr_status(self):  # does this machine have Tesseract?
        exe = _tess_exe()
        return {"ok": bool(exe), "path": exe or "", "version": _tess_version()}

    def ocr_image(self, b64_png, scale=1.0, job=None):  # read a page the reader already rendered
        """Tesseract on a PNG the page drew with pdf.js. Boxes come back in PDF points (pixels / scale)."""
        if job and job in _OCR_DEAD:
            return {"ok": False, "error": "cancelled"}
        exe = _tess_exe()
        if not exe:
            return {"ok": False, "error": "Tesseract is not installed on this machine"}
        try:
            raw = base64.b64decode((b64_png or "").split(",")[-1])
        except Exception as e:
            return {"ok": False, "error": "bad image: %s" % e}
        if len(raw) < 2000:
            return {"ok": False, "error": "the page image is empty"}
        # the format from the BYTES: leptonica picks the reader from the magic number, not the name
        ext = ".jpg" if raw[:2] == b"\xff\xd8" else ".png" if raw[:4] == b"\x89PNG" else ".bin"
        try:
            scale = float(scale)
            if not 0.1 <= scale <= 20:
                scale = 1.0
        except (TypeError, ValueError, OverflowError):
            scale = 1.0
        ocr_args = ["--dpi", str(round(72 * scale)), "--psm", "3", "-l", "eng", "tsv"]
        tessdata = os.path.join(os.path.dirname(exe), "tessdata") if os.path.isabs(exe) else ""
        if tessdata and os.path.isfile(os.path.join(tessdata, "eng.traineddata")):
            ocr_args = ["--tessdata-dir", tessdata, *ocr_args]
        tmp = tempfile.NamedTemporaryFile(suffix=ext, delete=False, dir=tempfile.gettempdir())
        tmp.close()
        outbase = tmp.name + ".out"
        try:
            with open(tmp.name, "wb") as f:
                f.write(raw)
            # Write the TSV to a FILE, not stdout: a windowed PyInstaller build gives Tesseract no
            # usable stdout pipe, which is why scanned pages came back empty in the installed exe.
            p = _ocr_spawn([exe, tmp.name, outbase, *ocr_args], job)
            rc, _o, _e = _ocr_wait(p, job)
            tsv_path = outbase + ".tsv"
            if rc != 0 or not os.path.exists(tsv_path):
                # fall back to stdout for the plain build, where the pipe does work
                p2 = _ocr_spawn([exe, tmp.name, "stdout", *ocr_args], job)
                rc, outb, _e2 = _ocr_wait(p2, job)
                out = (outb or b"").decode("utf-8", "replace")
            else:
                with open(tsv_path, "r", encoding="utf-8", errors="replace") as f:
                    out = f.read()
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Tesseract took too long on this page (180s)"}
        except Exception as e:
            return {"ok": False, "error": "tesseract failed: %s" % str(e)[:160]}
        finally:
            for pth in (tmp.name, outbase, outbase + ".tsv"):
                try:
                    os.unlink(pth)
                except OSError:
                    pass
        # stdout is None (not "") when the process was killed: never assume it is a string
        if not out.strip():
            return {"ok": False, "error": "no output (rc=%s bytes=%d head=%s)" % (
                rc, len(raw), raw[:8].hex())}
        lines = {}
        for row in out.splitlines()[1:]:  # level page block par line word left top width height conf text
            f = row.split("\t")
            if len(f) < 12 or f[0] != "5":
                continue
            try:
                conf = float(f[10])
            except ValueError:
                continue
            txt = (f[11] or "").strip()
            if not txt or conf < 0:
                continue
            if conf < 40 and not any(ch.isalnum() for ch in txt):  # a weak, symbols-only blob is scan noise; a weak word with letters or digits stays
                continue
            lines.setdefault((f[1], f[2], f[3], f[4]), []).append({"t": txt,
                          "x": round(int(f[6]) / scale, 2), "y": round(int(f[7]) / scale, 2),
                          "w": round(int(f[8]) / scale, 2), "h": round(int(f[9]) / scale, 2),
                          "c": round(conf)})
        # Keep weak words on a readable line: removing individual words can change a quotation.
        readable = [line for line in lines.values() if any(word["c"] >= 40 for word in line)]
        words = [word for line in readable for word in line]
        text = "\n".join(" ".join(word["t"] for word in line) for line in readable)
        return {"ok": bool(text.strip()), "text": text, "words": words, "v": OCR_ENGINE,
                "error": "" if text.strip() else "Tesseract read no text from this page"}

    def lookup_meta(self, query):  # Crossref: free, no key, and it answers by title
        """Fill bibliography fields from the internet. Crossref first, then OpenAlex as a fallback."""
        q = (query or "").strip()
        if len(q) < 4:
            return {"ok": False, "error": "nothing to search for"}
        ua = "ClaimViewer/2.1 (desktop reference manager)"

        def get(url):
            req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=25) as r:
                return json.loads(r.read().decode("utf-8", "replace"))

        def clean(s):
            s = html.unescape(str(s or ""))  # Crossref sends "Politics &amp; Society"
            return re.sub(r"\s+", " ", s).strip()

        STOP = {"the", "and", "for", "with", "from", "that", "this", "their", "state", "states",
                "new", "how", "why", "into", "over", "under", "its", "his", "her", "our", "not",
                "book", "paper", "article", "review", "edited", "press", "university"}

        def _words(t):
            return [x for x in re.findall(r"[a-z]{3,}", (t or "").lower()) if x not in STOP]

        def alike(a, b):  # is the hit really the thing we asked for?
            # Compare the query against the hit's MAIN title (the part before a colon or dash),
            # because that is what identifies the work. "Swimming Against the Current" then passes
            # while "Going with the flow or swimming against the current?" does not, even though
            # they share four words. A different work fails; when in doubt we refuse, since an
            # empty field beats a confidently wrong citation.
            qw = _words(a)
            main = re.split(r"[:;?]|\s[\u2013\u2014-]\s", b or "")[0]
            tw = _words(main)
            if len(qw) < 2 or len(tw) < 2:
                return False
            q = " " + " ".join(qw) + " "
            best = 0
            for i in range(len(tw)):
                for j in range(i + 2, len(tw) + 1):
                    if (" " + " ".join(tw[i:j]) + " ") in q:
                        best = max(best, j - i)
                    else:
                        break
            return best >= max(2, int(len(tw) * 0.75))

        def is_review(ttl, pages):
            # a review names the book in its own title; refuse those and single-page blurbs
            t = (ttl or "").lower()
            if len(t) > 200:
                return True
            if re.search(r"\breview\b|\breviewed by\b|\bby [A-Z]", ttl or ""):
                return True
            return bool(re.fullmatch(r"\d+-\d+", (pages or "").strip())) and (pages or "").split("-")[0] == (pages or "").split("-")[-1]

        # --- Crossref: the best source for a DOI, journal, volume, issue and pages
        try:
            j = get("https://api.crossref.org/works?rows=3&select=title,author,issued,container-title,"
                    "volume,issue,page,DOI,publisher,publisher-location,type,ISBN,editor"
                    "&query.bibliographic=" + urllib.parse.quote(q))
            items = (j.get("message") or {}).get("items") or []
        except Exception:
            items = []
        for it in items:
            ttl = clean((it.get("title") or [""])[0])
            if not ttl:
                continue
            names = [clean((a.get("family") or "") + (", " + a.get("given") if a.get("given") else ""))
                     for a in (it.get("author") or []) if a.get("family")]
            # a review record lists the reviewer first and the reviewed book's author second
            qn = set(re.findall(r"[a-z]{3,}", (q or "").lower()))
            named = [n for n in names if set(re.findall(r"[a-z]{3,}", n.lower())) & qn]
            au = "; ".join(named or names)
            yr = ""
            try:
                yr = str((it.get("issued") or {}).get("date-parts", [[""]])[0][0] or "")
            except Exception:
                pass
            typ = {"journal-article": "article", "book": "book", "book-chapter": "chapter",
                   "proceedings-article": "chapter", "report": "report"}.get(it.get("type") or "", "book")
            if is_review(ttl, clean(it.get("page"))) or not alike(q, ttl):
                continue  # a wrong citation is worse than an empty one
            out = {"ok": True, "source": "crossref", "type": typ, "title": ttl, "author": au, "year": yr,
                   "journal": clean((it.get("container-title") or [""])[0]),
                   "volume": clean(it.get("volume")), "issue": clean(it.get("issue")),
                   "pages": clean(it.get("page")), "doi": clean(it.get("DOI")),
                   "publisher": clean(it.get("publisher")), "city": clean(it.get("publisher-location")),
                   "isbn": clean((it.get("ISBN") or [""])[0])}
            if any(out.get(k) for k in ("journal", "doi", "publisher", "volume")):
                return out
        # --- OpenAlex: broader coverage for books and working papers
        try:
            j = get("https://api.openalex.org/works?per-page=3&search=" + urllib.parse.quote(q))
            for it in (j.get("results") or []):
                ttl = clean(it.get("title"))
                if not ttl:
                    continue
                au = "; ".join(clean(a.get("author", {}).get("display_name"))
                               for a in (it.get("authorships") or [])[:6])
                if not alike(q, ttl):
                    continue
                host = ((it.get("primary_location") or {}).get("source") or {})
                out = {"ok": True, "source": "openalex", "type": "article" if it.get("doi") else "book",
                       "title": ttl, "author": au, "year": str(it.get("publication_year") or ""),
                       "journal": clean(host.get("display_name")),
                       "volume": clean((it.get("biblio") or {}).get("volume")),
                       "issue": clean((it.get("biblio") or {}).get("issue")),
                       "pages": ("%s-%s" % ((it.get("biblio") or {}).get("first_page") or "",
                                            (it.get("biblio") or {}).get("last_page") or "")).strip("-"),
                       "doi": clean((it.get("doi") or "").replace("https://doi.org/", "")),
                       "publisher": clean((it.get("primary_location") or {}).get("source", {}).get("host_organization_name")
                                          if isinstance((it.get("primary_location") or {}).get("source"), dict) else ""),
                       "city": "", "isbn": ""}
                return out
        except Exception:
            pass
        # --- Google Books: the best source for books that Crossref has no record of
        try:
            j = get("https://www.googleapis.com/books/v1/volumes?maxResults=3&q=" + urllib.parse.quote(q))
            for it in (j.get("items") or []):
                v = it.get("volumeInfo") or {}
                ttl = clean(v.get("title"))
                if not ttl or not alike(q, ttl):
                    continue
                return {"ok": True, "source": "googlebooks", "type": "book", "title": ttl,
                        "author": clean("; ".join(v.get("authors") or [])),
                        "year": clean((v.get("publishedDate") or "")[:4]),
                        "journal": "", "volume": "", "issue": "",
                        "pages": clean(str(v.get("pageCount") or "")),
                        "doi": "", "publisher": clean(v.get("publisher")), "city": "",
                        "isbn": clean((v.get("industryIdentifiers") or [{}])[0].get("identifier"))}
        except Exception:
            pass
        return {"ok": False, "error": "no match found online"}

    def log(self, line):  # the page's timing probes land in perf.log next to the exe
        try:
            with open(os.path.join(ROOT, "perf.log"), "a", encoding="utf-8") as f:
                f.write("%s\t%s\n" % (time.strftime("%H:%M:%S"), line))
        except Exception:
            pass
        return True

    def open_library_folder(self):
        try:
            os.makedirs(PDF_DIR, exist_ok=True)
            os.startfile(PDF_DIR)
            return True
        except Exception:
            return False


h = hashlib.md5(ROOT.lower().encode()).hexdigest()
store = os.path.join(os.environ.get("LOCALAPPDATA") or ROOT, "ClaimViewer", "p-" + h[:8])
os.makedirs(store, exist_ok=True)
win = None  # set by _start(); the file dialogs and save_image read it

for f in os.listdir(ROOT):  # halves of a save that died before it could swap the file in
    if f.startswith(".tmp-") and f.endswith(".part"):
        try:
            os.unlink(os.path.join(ROOT, f))
        except OSError:
            pass

lib = read_lib()
try:
    write_sources(lib)
except Exception as e:  # the window still opens; the user sees an empty list instead of no app
    print("sources.js could not be written:", e)
if "--selftest" in sys.argv:  # round-trip check used by the build: python launch.py --selftest
    n = len(lib["items"])
    got = json.loads(open(SRC_PATH, encoding="utf-8").read().split("window.LIBRARY=", 1)[1].rstrip().rstrip(";"))
    assert got["items"].keys() == lib["items"].keys(), "sources.js does not mirror library.json"
    assert len(got["collections"]) == len(lib["collections"]), "collections lost"
    print("selftest ok: %d readings, %d collections, %d pdfs" % (
        n, len(lib["collections"]), len([f for f in os.listdir(PDF_DIR) if f.lower().endswith(".pdf")])))
    sys.exit(0)
if not INDEX.exists():
    stop("index.html is missing from %s.\n\nCopy it next to ClaimViewer.exe." % ROOT)
try:
    startup_assets.refresh_page(ROOT, _atomic)
except Exception as e:
    stop('The interface could not be updated. Your library files were not changed.\n\n'+str(e))

def _place(w, h):  # the window opened off to the right, and on a small screen it did not fit at all
    try:
        import ctypes

        class RECT(ctypes.Structure):
            _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long),
                        ("right", ctypes.c_long), ("bottom", ctypes.c_long)]
        r = RECT()
        ctypes.windll.user32.SystemParametersInfoW(0x0030, 0, ctypes.byref(r), 0)  # SPI_GETWORKAREA
        aw, ah = r.right - r.left, r.bottom - r.top
        w, h = min(w, max(900, aw - 40)), min(h, max(600, ah - 80))
        return w, h, r.left + max(0, (aw - w) // 2), r.top + max(0, (ah - h) // 2)
    except Exception:
        return w, h, None, None


_ww, _wh, _cx, _cy = _place(1500, 920)


def _single_instance():
    """One ClaimViewer per machine, from any folder. A copy run outside its install folder would
    otherwise open a blank library (it reads library.json beside itself) and look like data loss."""
    try:
        import ctypes
        from ctypes import wintypes

        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.CreateMutexW.restype = wintypes.HANDLE
        h = kernel32.CreateMutexW(None, True, "ClaimViewer.SingleInstance.v1")
        err = ctypes.get_last_error()
        if not h or err == 183:  # ERROR_ALREADY_EXISTS: another copy owns the mutex
            kernel32.CloseHandle(h)
            return False, h
        return True, h
    except Exception:
        return True, None  # never block startup on a platform quirk


def _start():
    global win  # the file dialogs in _dialog() read the module-level window; without this the name
                # stayed local to _start and every import failed with "name 'win' is not defined"
    _first, _hMutex = _single_instance()
    if not _first:
        # Do not show a modal box: it blocks the process forever until someone clicks it. The window
        # that is already open is the feedback; just leave.
        os._exit(0)

    # The installer may use any writable folder; data-root.txt also supports existing profiles.
    win = webview.create_window("Claim Viewer", INDEX.as_uri(), js_api=Api(),
                                width=_ww, height=_wh, min_size=(900, 600), text_select=True,
                                x=_cx, y=_cy)
    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.start(storage_path=store, private_mode=False,
                  icon=str(pathlib.Path(__file__).with_name("ClaimViewer.ico")))
    os._exit(0)


if __name__ == "__main__":
    if '--install-word' in sys.argv:
        try:
            settings_service.command(ROOT, 'word-install', sys.executable, None)
        except Exception as e:
            pathlib.Path(ROOT, 'word', 'installation-error.txt').write_text(str(e), encoding='utf-8')
            sys.exit(1)
    elif '--word-service' in sys.argv:
        try:
            word_service.serve(ROOT, Api())
        except Exception as e:
            try:
                pathlib.Path(ROOT, 'word', 'service-startup.log').write_text(str(e), encoding='utf-8')
            except OSError:
                pass
            sys.exit(1)
    else:
        _start()
