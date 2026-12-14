"""Thinking levels per model, matching opencode: the levels it lists for a model, sent the way it sends them."""
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import urllib.parse

ALL = ["low", "medium", "high", "xhigh", "max"]  # for a model opencode does not know
BIG = ("high", "xhigh", "max")
FILE = "ai-levels.json"
_CATALOG = None


def catalog():
    """{(providerID, modelID): [levels]} from the installed opencode, or {} without it. Read once per run."""
    global _CATALOG
    if _CATALOG is None:
        exe = shutil.which("opencode")
        if not exe:
            return {}
        try:  # only model ids and level names are read; nothing else from opencode is kept or logged
            out = subprocess.run([exe, "api", "get", "/api/model"], capture_output=True, timeout=45,
                                 cwd=tempfile.gettempdir(), creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
            models = json.loads(out.decode("utf-8"))["data"]
            _RESPONSES.update((m.get("providerID"), m.get("id")) for m in models
                              if str(m.get("package") or "").endswith("/responses"))
            _CATALOG = {(m.get("providerID"), m.get("id")): [v["id"] for v in m.get("variants") or [] if v.get("id")]
                        for m in models}
        except (OSError, ValueError, KeyError, subprocess.SubprocessError):
            return {}  # try again next time
    return _CATALOG


_RESPONSES = set()


def speaks_responses(base, model):
    """True when OpenCode itself talks to this model through the Responses API."""
    pid = provider_id(base)
    if pid not in ("opencode", "opencode-go"):
        return False
    catalog()
    return (pid, model) in _RESPONSES


def provider_id(base):
    url = urllib.parse.urlsplit(base)
    if url.hostname == "opencode.ai":
        return "opencode-go" if url.path.startswith("/inference/go") else "opencode"
    return {"api.deepseek.com": "deepseek", "api.openai.com": "openai", "api.anthropic.com": "anthropic"}.get(url.hostname)


def levels_for(base, model, known=None):
    known = catalog() if known is None else known
    if (provider_id(base), model) in known:
        return known[(provider_id(base), model)]
    same = [levels for (_, name), levels in known.items() if name == model]
    return same[0] if same else ALL


def get(root, key):
    try:
        return json.loads(pathlib.Path(root, FILE).read_text(encoding="utf-8")).get(key, "default")
    except (OSError, ValueError):
        return "default"


def put(root, key, level):
    path = pathlib.Path(root, FILE)
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        saved = {}
    saved.pop(key, None) if level == "default" else saved.__setitem__(key, level)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(saved), encoding="utf-8")
    os.replace(tmp, path)


def apply(body, protocol, base, level):
    """Add the thinking setting to a request body. "default" leaves the provider's own choice."""
    if not level or level == "default":
        return body
    if protocol == "anthropic":
        if level == "none":
            body["thinking"] = {"type": "disabled"}
        else:
            body["thinking"] = {"type": "adaptive", "display": "summarized"}
            body["output_config"] = {"effort": level}
            if level in BIG:
                body["max_tokens"] = 32000  # thinking counts toward the output limit
    elif protocol == "responses":
        body["reasoning"] = {"effort": level, "summary": "auto"}
        if level in BIG:
            body["max_output_tokens"] = 32000
    elif urllib.parse.urlsplit(base).hostname == "api.deepseek.com":
        body["thinking"] = {"type": "disabled" if level == "none" else "enabled"}
        if level != "none":
            body["reasoning_effort"] = level
    else:
        body["reasoning_effort"] = level
    if level in BIG and "max_tokens" in body and protocol != "anthropic":
        body["max_tokens"] = max(body["max_tokens"], 32000)
    return body
