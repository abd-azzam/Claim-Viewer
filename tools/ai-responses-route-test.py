"""A model OpenCode reaches through Responses is sent there, so its thinking can be read."""
import io, json, pathlib, sys, tempfile, urllib.error
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import ai_levels, cv_providers

ai_levels.catalog = lambda: {}
ai_levels._RESPONSES = {('opencode-go', 'thinker')}
tmp = pathlib.Path(tempfile.mkdtemp(prefix='cv-resp-'))
base = 'https://opencode.ai/inference/go/openai/v1'
(tmp / 'providers.json').write_text(json.dumps({'p': {'name': 'Go', 'base': base, 'protocol': 'chat', 'model': 'thinker'}}))
service = cv_providers.Providers(tmp / 'providers.json', lambda s: s, lambda s: s, lambda p, t: None)

class Reply:
    headers = {'Content-Type': 'text/event-stream'}
    def __init__(self, *events): self.events = events
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def __iter__(self):
        for e in self.events:
            yield ('data: ' + json.dumps(e) + '\n').encode()

calls = []
def fake(req, timeout=0):
    calls.append(req.full_url.rsplit('/v1/', 1)[1])
    step = steps.pop(0)
    if isinstance(step, BaseException):
        raise step
    return step
cv_providers.urllib.request.urlopen = fake
ask = [{'role': 'user', 'content': 'hi'}]

steps = [Reply({'type': 'response.reasoning_summary_text.delta', 'delta': 'weighing'}, {'type': 'response.output_text.delta', 'delta': 'answer'})]
out = {'c': '', 'r': ''}
service.stream('p:thinker', ask, out)
assert calls == ['responses'] and out['r'] == 'weighing' and out['c'] == 'answer', (calls, out)

# background reading (parts of a long PDF, citation checks) stays on Chat
calls.clear()
steps = [Reply({'choices': [{'delta': {'content': 'notes'}}]})]
assert service.chat('p:thinker', ask)['text'] == 'notes' and calls == ['chat/completions'], calls

calls.clear()
steps = [Reply({'choices': [{'delta': {'content': 'plain'}}]})]
assert service.chat('p:other', ask)['text'] == 'plain' and calls == ['chat/completions'], 'other models stay on Chat'

calls.clear()
steps = [urllib.error.HTTPError('u', 404, 'no', {}, io.BytesIO(b'')), Reply({'choices': [{'delta': {'content': 'plain'}}]})]
out = {'c': '', 'r': ''}
service.stream('p:thinker', ask, out)
assert out['c'] == 'plain' and calls == ['responses', 'chat/completions'], calls
print('ai-responses-route-test ok')
