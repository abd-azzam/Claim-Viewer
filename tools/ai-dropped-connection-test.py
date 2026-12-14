"""A provider that drops the connection gets one more try, unless text already reached the reader."""
import http.client, io, json, pathlib, sys, tempfile, urllib.error
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import cv_providers

cv_providers.time.sleep = lambda s: None
tmp = pathlib.Path(tempfile.mkdtemp(prefix='cv-drop-'))
(tmp / 'providers.json').write_text(json.dumps({'p': {'name': 'P', 'base': 'https://x.example/v1', 'protocol': 'chat', 'model': 'm'}}))
service = cv_providers.Providers(tmp / 'providers.json', lambda s: s, lambda s: s, lambda p, t: None)
reset = urllib.error.URLError(ConnectionResetError(10054, 'forcibly closed'))

def sse(*events, cut=False):
    class Reply:
        headers = {'Content-Type': 'text/event-stream; charset=utf-8'}
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def __iter__(self):
            for e in events:
                yield ('data: ' + json.dumps(e) + '\n').encode()
            if cut:
                raise ConnectionResetError(10054, 'forcibly closed')
    return Reply()

def script(*steps):
    calls = []
    def fake(req, timeout=0):
        calls.append(json.loads(req.data))
        step = steps[len(calls) - 1]
        if isinstance(step, BaseException):
            raise step
        return step
    cv_providers.urllib.request.urlopen = fake
    return calls

ask = [{'role': 'user', 'content': 'hi'}]
think = {'choices': [{'delta': {'reasoning_content': 'hmm '}}]}
word = {'choices': [{'delta': {'content': 'answer'}, 'finish_reason': 'length'}]}

# dropped once before any reply, then fine: one retry, and a non-streaming caller still gets the usual result
calls = script(reset, sse(think, word))
out = service.chat('p', ask)
assert out == {'ok': True, 'text': 'answer', 'model': 'm', 'reasoning': 'hmm ', 'finish': 'length'} and len(calls) == 2, (out, calls)
assert calls[0]['stream'] is True  # the line carries data while the model thinks

# cut halfway for a caller that already shows the text: no retry, no doubled text
state = {'c': '', 'r': ''}
calls = script(sse(word, cut=True), sse(word))
try:
    service.stream('p', ask, state); raise AssertionError('should fail')
except ValueError as e:
    assert 'closed the connection' in str(e), e
assert len(calls) == 1 and state['c'] == 'answer'

# cut halfway for a non-streaming caller: nothing was shown, so it retries
calls = script(sse(think, cut=True), sse(word))
assert service.chat('p', ask)['text'] == 'answer' and len(calls) == 2

# twice dropped: a plain message, not the raw socket error
calls = script(http.client.RemoteDisconnected('x'), reset)
try:
    service.chat('p', ask); raise AssertionError('should fail')
except ValueError as e:
    assert 'closed the connection' in str(e) and '10054' not in str(e)

# an HTTP error is never retried
calls = script(urllib.error.HTTPError('u', 400, 'bad', {}, io.BytesIO(b'')), sse(word))
try:
    service.chat('p', ask); raise AssertionError('should fail')
except urllib.error.HTTPError:
    pass
assert len(calls) == 1
# the reader is told when the request is sent a second time
state = {'c': '', 'r': ''}
calls = script(reset, sse(word))
service.stream('p', ask, state)
assert state['retry'] is True and state['c'] == 'answer' and len(calls) == 2, state
print('ai-dropped-connection-test ok')
