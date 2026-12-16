"""Claim Viewer model connections; keys use the app's Windows DPAPI helper."""
import ai_levels
import http.client
import json
import uuid
import urllib.request
import urllib.parse
import urllib.error
import time

# Cloudflare in front of some providers rejects a bare urllib request with 403 "error code: 1010".
# A normal browser User-Agent and Accept is all it wants; nothing else about the request changes.
UA = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'Accept': 'application/json',
}


def _catalog_urls(provider, base):
    """Where the model list really lives. OpenCode serves /models under /inference/v1, not under the
    /inference/openai/v1 base its chat endpoint uses, so try the known root first and the base after."""
    urls = []
    if base.rstrip('/') == 'https://opencode.ai/inference/go/openai/v1':
        urls.append('https://opencode.ai/inference/go/v1/models')
    elif provider == 'opencode' and urllib.parse.urlsplit(base).hostname == 'opencode.ai':
        urls.append('https://opencode.ai/inference/v1/models')
    urls.append(base.rstrip('/') + '/models')
    return list(dict.fromkeys(urls))


DROPPED = (ConnectionResetError, ConnectionAbortedError, http.client.RemoteDisconnected, http.client.IncompleteRead)
CHAT_OUTPUT_TOKENS = 65536  # the OpenCode Go and DeepSeek gateways share this cap between reasoning and answer


def dropped(error):
    if isinstance(error, urllib.error.URLError) and not isinstance(error, urllib.error.HTTPError):
        error = error.reason
    return isinstance(error, DROPPED)


def with_retry(run, received=lambda: False, stopped=lambda: False, on_retry=lambda: None):
    """Run a provider request; try once more if the connection dropped before any text reached the reader."""
    for attempt in (1, 2):
        start = time.monotonic()
        try:
            return run()
        except Exception as e:
            if not dropped(e):
                raise
            if attempt == 2 or received() or stopped():
                raise ValueError('The provider closed the connection after %d s. Try again, or choose a lower '
                                 'thinking level.' % (time.monotonic() - start)) from None
            on_retry()
            time.sleep(2)


def _collect(response, protocol, state):
    """Read a server-sent event stream into state: c answer, r reasoning, finish."""
    for raw in response:
        if state.get('stop'):  # the reader pressed stop
            break
        line = raw.decode('utf-8', 'replace').strip()
        if not line.startswith('data:'):
            continue
        data = line[5:].strip()
        if data == '[DONE]':
            break
        event = json.loads(data)
        if event.get('error') or event.get('type') == 'error':
            raise ValueError(str(event.get('error', 'Provider stream failed')))
        if protocol == 'anthropic':
            delta = event.get('delta') or {}
            state['r'] += delta.get('thinking', '')
            state['c'] += delta.get('text', '')
            if delta.get('stop_reason') == 'max_tokens':
                state['finish'] = 'length'
        elif protocol == 'responses':
            kind = event.get('type', '')
            if kind == 'response.output_text.delta':
                state['c'] += event.get('delta', '')
            elif kind in ('response.reasoning_summary_text.delta', 'response.reasoning_text.delta'):
                state['r'] += event.get('delta', '')
            elif kind == 'response.incomplete' and responses_output_limit(event.get('response') or {}):
                state['finish'] = 'length'
            elif kind in ('response.failed', 'response.incomplete'):
                raise ValueError('Provider response did not complete')
        else:
            for choice in event.get('choices', []):
                delta = choice.get('delta') or {}
                state['r'] += delta.get('reasoning_content') or delta.get('reasoning') or ''
                state['c'] += delta.get('content') or ''
                if choice.get('finish_reason'):
                    state['finish'] = choice['finish_reason']


class Providers:
    def __init__(self, path, encrypt, decrypt, write):
        self.path, self.encrypt, self.decrypt, self.write = path, encrypt, decrypt, write
        self.catalogs = {}

    def read(self):
        if not self.path.exists():
            return {}
        return json.loads(self.path.read_text(encoding='utf-8'))

    def list(self):
        return [dict({k: v for k, v in p.items() if k != 'secret'}, id=i, has_key=bool(p.get('secret')))
                for i, p in self.read().items()]

    def save(self, text):
        p = json.loads(text)
        if not all(str(p.get(k, '')).strip() for k in ('name', 'base', 'model')):
            raise ValueError('Enter a connection name, base URL and model ID.')
        url = urllib.parse.urlsplit(p['base'].strip())
        url.port  # Reject malformed numeric ports before storing the connection.
        if not url.hostname or url.username or url.password or url.query or url.fragment or not (
                url.scheme == 'https' or (url.scheme == 'http' and url.hostname in ('localhost', '127.0.0.1', '::1'))):
            raise ValueError('Use HTTPS, or HTTP for a local server.')
        if p.get('protocol') not in ('chat', 'anthropic', 'responses'):
            raise ValueError('Choose an API protocol.')
        data = self.read()
        ident = p.get('id') or uuid.uuid4().hex
        old = data.get(ident, {})
        same = p['base'].strip().rstrip('/') == old.get('base', '').rstrip('/') and p.get('provider', '') == old.get('provider', '')
        secret = self.encrypt(p['key'].strip()) if p.get('key', '').strip() else old.get('secret', '') if same else ''
        data[ident] = {k: str(p.get(k, '')).strip() for k in ('name', 'base', 'model', 'protocol', 'provider')}
        data[ident]['secret'] = secret
        data[ident]['all_models'] = bool(p.get('all_models'))
        self.catalogs.pop(ident, None)
        self.write(str(self.path), json.dumps(data, indent=2))
        return ident

    def delete(self, ident):
        data = self.read()
        data.pop(ident, None)
        self.write(str(self.path), json.dumps(data, indent=2))

    def catalog(self, text):
        """Return [(model id, display name)] from the provider catalog. The name falls back to the id."""
        p = json.loads(text)
        old = self.read().get(p.get('id'), {})
        # A stored credential must never follow a provider or endpoint change.
        same = p.get('base', '').rstrip('/') == old.get('base', '').rstrip('/') and p.get('provider') == old.get('provider')
        key = p.get('key', '').strip() or (self.decrypt(old['secret']) if same and old.get('secret') else '')
        base = p.get('base', '').rstrip('/')
        url = urllib.parse.urlsplit(base)
        url.port
        if url.username or url.password or url.query or url.fragment or not url.hostname or not (
                url.scheme == 'https' or (url.scheme == 'http' and url.hostname in ('localhost', '127.0.0.1', '::1'))):
            raise ValueError('Use HTTPS, or HTTP for a local server.')
        endpoint_list = _catalog_urls(p.get('provider'), base)
        headers = dict(UA)
        if key:
            headers['Authorization'] = 'Bearer ' + key
        if p.get('protocol') == 'anthropic':
            headers = dict(UA, **{'x-api-key': key, 'anthropic-version': '2023-06-01'})
        last = None
        for endpoint in endpoint_list:
            try:
                with urllib.request.urlopen(urllib.request.Request(endpoint, headers=headers), timeout=20) as response:
                    result = json.load(response)
                rows = []
                for m in result.get('data', []):
                    if not (isinstance(m, dict) and isinstance(m.get('id'), str)):
                        continue
                    name = m.get('name') if isinstance(m.get('name'), str) and m.get('name').strip() else m.get('display_name')
                    if not isinstance(name, str) or not name.strip():
                        name = m['id']
                    rows.append((m['id'], name.strip()))
                unique = {}
                for mid, name in rows:
                    unique.setdefault(mid, name)
                if unique:
                    return list(unique.items())
            except urllib.error.HTTPError as e:
                last = e
                try:
                    body = e.read().decode('utf-8', 'replace')[:120]
                except Exception:
                    body = ''
                if e.code != 404:
                    last = ValueError('HTTP %s %s' % (e.code, body))
                    break
            except Exception as e:
                last = e
                break
        if isinstance(last, urllib.error.HTTPError):
            raise ValueError('HTTP %s' % last.code)
        raise last if last else ValueError('the provider listed no models')

    def models(self, text):
        return [mid for mid, _ in self.catalog(text)]

    def choices(self):
        choices, labels, errors = [], {}, []
        for p in self.list():
            catalog = []
            if p.get('all_models'):
                cached = self.catalogs.get(p['id'])
                try:
                    if not cached or time.monotonic() - cached[0] > 300:
                        cached = (time.monotonic(), self.catalog(json.dumps(p)))
                        self.catalogs[p['id']] = cached
                    catalog = cached[1]
                except Exception as e:
                    errors.append(p['name'] + ': model list unavailable (' + str(e)[:140] + '); saved model remains available.')
                    if cached:
                        catalog = cached[1]
            names = dict(catalog)
            models = list(dict.fromkeys([p['model']] + [mid for mid, _ in catalog]))
            for model in models:
                ident = 'profile:' + p['id'] + (':' + urllib.parse.quote(model, safe='') if model != p['model'] else '')
                choices.append(ident)
                labels[ident] = p['name'] + ' / ' + (names.get(model) or model)
        return choices, labels, errors

    def stream(self, ident, messages, state):
        return self.chat(ident, messages, state)

    def chat(self, ident, messages, state=None):
        return with_retry(lambda: self._send(ident, messages, state),
                          received=lambda: bool(state and (state.get('c') or state.get('r'))),
                          stopped=lambda: bool(state and state.get('stop')),
                          on_retry=lambda: state is not None and state.update(retry=True))

    def _send(self, ident, messages, state=None):
        path = getattr(self, 'path', None)
        level = ai_levels.get(path.parent, 'profile:' + ident) if path else 'default'  # the thinking level chosen for this model
        ident, _, selected = ident.partition(':')
        p = self.read().get(ident)
        if not p:
            raise ValueError('This model connection no longer exists. Choose another model.')
        key = self.decrypt(p['secret']) if p.get('secret') else ''
        model = urllib.parse.unquote(selected) if selected else p['model']
        headers = dict(UA, **{'Content-Type': 'application/json'})
        msgs = [{'role': m['role'], 'content': str(m['content'])} for m in messages]
        protocol = p['protocol']
        if protocol == 'anthropic':
            endpoint = 'messages'
            headers.update({'x-api-key': key, 'anthropic-version': '2023-06-01'})
            body = {'model': model, 'max_tokens': 8192,
                    'system': '\n'.join(m['content'] for m in msgs if m['role'] in ('system', 'developer')),
                    'messages': [m for m in msgs if m['role'] in ('user', 'assistant')]}
        elif protocol == 'responses':
            endpoint = 'responses'
            headers['Authorization'] = 'Bearer ' + key
            body = {'model': model, 'input': msgs, 'max_output_tokens': 8192, 'store': False}
        else:
            endpoint = 'chat/completions'
            headers['Authorization'] = 'Bearer ' + key
            body = {'model': model, 'messages': msgs, 'stream': False}
        base = p['base'].rstrip('/')
        url = base if base.endswith('/' + endpoint) else base + '/' + endpoint
        if base == 'https://opencode.ai/inference/go/openai/v1':
            session = messages[0].get('session') if messages else None
            conversation = uuid.uuid5(uuid.NAMESPACE_URL, ident + ':' + session) if session else uuid.uuid4()
            headers.update({'User-Agent': 'ClaimViewer', 'x-opencode-session': 'ses_' + conversation.hex})
        if protocol == 'chat' and (base == 'https://opencode.ai/inference/go/openai/v1'
                                   or urllib.parse.urlsplit(base).hostname == 'api.deepseek.com'):
            body['max_tokens'] = CHAT_OUTPUT_TOKENS
        body['stream'] = True
        ai_levels.apply(body, protocol, base, level)
        req = urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers)
        try:
            response = urllib.request.urlopen(req, timeout=180)
        except urllib.error.HTTPError as e:
            endpoint_url = urllib.parse.urlsplit(url)
            if (e.code == 402 and endpoint_url.hostname == 'opencode.ai'
                    and endpoint_url.path.startswith('/inference/')
                    and not endpoint_url.path.startswith('/inference/go/')):
                e.close()
                raise ValueError('OpenCode pay-as-you-go rejected this request (HTTP 402). '
                                 'Check the API key workspace’s credits and invoices. '
                                 'An OpenCode Go subscription uses a separate endpoint for coding agents.') from None
            raise
        with response:
            if state is not None:
                _collect(response, protocol, state)
                return
            kind = str(getattr(getattr(response, 'headers', None), 'get', lambda *a: '')('Content-Type') or '')
            if 'event-stream' in kind:  # asked to stream so the line is not silent while the model thinks
                got = {'c': '', 'r': ''}
                _collect(response, protocol, got)
                if not got['c'].strip():
                    raise ValueError('The provider returned no answer text. Check the model ID and API protocol.')
                return {'ok': True, 'text': got['c'], 'model': model, 'reasoning': got['r'], 'finish': got.get('finish', '')}
            result = json.load(response)
        if protocol == 'anthropic':
            text = '\n'.join(b.get('text', '') for b in result.get('content', []) if b.get('type') == 'text')
            reasoning = '\n'.join(b.get('thinking', '') for b in result.get('content', []) if b.get('type') == 'thinking')
            finish = 'length' if result.get('stop_reason') == 'max_tokens' else ''
        elif protocol == 'responses':
            text = '\n'.join(b.get('text', '') for o in result.get('output', []) for b in o.get('content', []) if b.get('type') == 'output_text')
            reasoning = '\n'.join(b.get('text', '') for o in result.get('output', []) if o.get('type') == 'reasoning' for b in o.get('summary', []) if b.get('type') == 'summary_text')
            finish = 'length' if responses_output_limit(result) else ''
        else:
            message = result['choices'][0]['message']
            text = message.get('content') or ''
            reasoning = message.get('reasoning_content') or message.get('reasoning') or ''
            finish = result['choices'][0].get('finish_reason') or ''
        if not text.strip():
            raise ValueError('The provider returned no answer text. Check the model ID and API protocol.')
        return {'ok': True, 'text': text, 'model': model, 'reasoning': reasoning if isinstance(reasoning, str) else '',
                'finish': finish}


def responses_output_limit(result):
    return (result.get('incomplete_details') or {}).get('reason') == 'max_output_tokens'
