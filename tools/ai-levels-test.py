"""Thinking levels: the list follows opencode per model, and each protocol gets the level in its own shape."""
import json, pathlib, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import ai_levels, cv_providers, launch

known = {('opencode-go', 'glm-5.3-flash'): ['low', 'high', 'max'], ('deepseek', 'deepseek-v4-pro'): ['none', 'low', 'high', 'max']}
go = 'https://opencode.ai/inference/go/openai/v1'
assert ai_levels.levels_for(go, 'glm-5.3-flash', known) == ['low', 'high', 'max']
assert ai_levels.levels_for('https://other.example/v1', 'deepseek-v4-pro', known)[0] == 'none'   # same model elsewhere
assert ai_levels.levels_for(go, 'mystery-model', known) == ai_levels.ALL
assert ai_levels.apply({}, 'chat', go, 'default') == {} == ai_levels.apply({}, 'chat', go, '')
assert ai_levels.apply({}, 'chat', go, 'xhigh') == {'reasoning_effort': 'xhigh'}
assert ai_levels.apply({'max_tokens': 8192}, 'anthropic', 'https://api.anthropic.com/v1', 'max') == {
    'max_tokens': 32000, 'thinking': {'type': 'adaptive', 'display': 'summarized'}, 'output_config': {'effort': 'max'}}
assert ai_levels.apply({}, 'responses', 'x', 'high')['reasoning'] == {'effort': 'high', 'summary': 'auto'}
assert ai_levels.apply({}, 'chat', 'https://api.deepseek.com/v1', 'none') == {'thinking': {'type': 'disabled'}}

tmp = pathlib.Path(tempfile.mkdtemp(prefix='cv-levels-'))
launch.ROOT = str(tmp)
api = launch.Api()
assert api.ai_set_level('profile:p1:glm-5.3-flash', 'max')['ok'] and ai_levels.get(tmp, 'profile:p1:glm-5.3-flash') == 'max'
assert api.ai_set_level('profile:p1:glm-5.3-flash', 'bogus')['ok'] is False
sent = []
class Reply:
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def read(self, *a): return json.dumps({'choices': [{'message': {'content': 'ok'}}]}).encode()
def fake(req, timeout=0):
    sent.append(json.loads(req.data)); return Reply()
cv_providers.urllib.request.urlopen = fake
service = cv_providers.Providers(tmp / 'providers.json', lambda s: s, lambda s: s, lambda p, t: pathlib.Path(p).write_text(t))
(tmp / 'providers.json').write_text(json.dumps({'p1': {'name': 'Go', 'base': go, 'protocol': 'chat', 'model': 'glm-5.3-flash'}}))
service.chat('p1:glm-5.3-flash', [{'role': 'user', 'content': 'hi'}])
assert sent[-1]['reasoning_effort'] == 'max', sent[-1]
api.ai_set_level('profile:p1:glm-5.3-flash', 'default')
service.chat('p1:glm-5.3-flash', [{'role': 'user', 'content': 'hi'}])
assert 'reasoning_effort' not in sent[-1]
print('ai-levels-test ok')
