"""Rendered chat request checks without real PDFs, API keys or provider calls."""
import json
from pathlib import Path
import tempfile
import threading
import webview

root=Path(__file__).resolve().parents[1]
source=(root/'template/template.html').read_text(encoding='utf-8')
thinking=source[source.index('const aiThinkNew='):source.index('const aiStatus=')]
send=source[source.index('const aiScope='):source.index('const aiAsk=')]
render=source[source.index('const fitQuote='):source.index('// Match complete excerpts')]
fixture='''<html><body><div id="ailog"></div><button id="aisend">Send</button><select id="aimodel"><option value="profile:fixture">Fixture</option></select><script>
const $=id=>document.getElementById(id),AI={pending:new Set()};let history=[],mode='reasoning';
const nk=text=>text.toLowerCase().replace(/[^a-z0-9]/g,'');
const excerpt='The paper compares trade policy across two cases.';
const pdf={id:'fixture',text:'[p.1] '+excerpt,k:[nk(excerpt)],pages:[excerpt]};
const aiId=()=> 'fixture',aiLoad=async()=>pdf,aiTitle=()=> 'Fixture';
const meta=()=>({type:'article'});
let jump;const aiGo=(id,page,quote)=>{jump={id,page,quote}};
const histOf=()=>history,aiSave=()=>{},aiClearBtn=()=>{},aiPin=()=>{},aiTrimLoads=()=>{};
const aiChatControls=()=>{$('aisend').disabled=AI.pending.has(aiId())};
const aiLogSync=()=>{aiChatControls()};
const aiTrace=async(text)=>text;
const aiLine=(cls,text)=>{const node=document.createElement('div');node.className=cls;node.textContent=text;$('ailog').append(node);return node};
</script><script>'''+thinking+render+send+'''</script><script>
async function checkChat(){const results=[];const check=(name,ok)=>{results.push({name,ok:!!ok});if(!ok)throw Error(name)};
try{
 const pending=aiSend('Fixture question');await new Promise(r=>setTimeout(r,100));
 check('Thinking is visible while a complete-response provider works',document.querySelector('.aithink')?.open);
 await pending;let det=document.querySelector('.aithink');
 check('Reasoning stays separate and collapsed after the answer',!det.open&&det.textContent.includes('Provider explanation <script>')&&det.parentElement.textContent.includes('Fixture answer'));
 check('Provider text cannot execute markup',!window.injected&&det.querySelector('script')===null);
 check('Reasoning is retained in local conversation',history[1].reasoning.includes('Provider explanation'));
 check('Request duration is not labelled model thinking time',!det.querySelector('summary').textContent.includes('Thought for'));
 const answer=det.parentElement.querySelector('.aianswer');
 check('AI replies render headings and grouped lists',answer.querySelector('h2').textContent==='Fixture answer'&&answer.querySelectorAll('ul > li').length===2);
 check('Inline emphasis, symbols and block quotes are readable',answer.querySelector('strong').textContent==='Author'&&answer.querySelector('em').textContent==='Perspective'&&answer.querySelector('blockquote').textContent.includes('→'));
 check('Tables and code use their own elements',answer.querySelector('tbody td').textContent==='Indonesia'&&answer.querySelector('pre code').textContent==='x = a * b');
 const sourceLinks=answer.querySelectorAll('ul > li > sup > button.aicite');
 sourceLinks[0].click();
 check('Verified PDF citations remain clickable',sourceLinks.length===1&&jump.page===1&&jump.quote===excerpt);
 const grouped=document.createElement('div');
 const second='A different mechanism is described here.';
 aiCite(grouped,'The paper says: [p.1: "'+excerpt+'"]. The same point is discussed on pp. 1–2. [p.1: "'+excerpt+'"] [p.2: "'+second+'"]',
   {...pdf,k:[nk(excerpt),nk(second)],pages:[excerpt,second]});
 const paragraph=grouped.querySelector('p'),sup=paragraph.querySelector('sup');
 check('Repeated citations use one superscript group at the end of the paragraph',
   paragraph.lastElementChild===sup&&sup.querySelectorAll('button').length===2&&sup.textContent==='1, 2');
 check('Citations preserve quoted prose and literal ranges',paragraph.textContent.includes(excerpt)&&paragraph.textContent.includes('pp. 1–2'));
 check('Raw HTML and unsafe links stay inert',!answer.querySelector('img, script, a')&&answer.textContent.includes('<img src=x'));
 const graph=document.createElement('div');
 document.body.append(graph);
 aiCite(graph,'The explanation stays in the answer.',{...pdf,pages:[excerpt]},{
   type:'flow',title:'How the argument works',summary:'The author compares two cases.',
   items:[
     {label:'Case selection',detail:'The author starts with two cases.',page:1,quote:excerpt},
     {label:'Comparison',detail:'The comparison focuses on trade policy.',link:'Then compares outcomes',page:1,quote:excerpt}
   ]
 });
 graph.querySelector('.aicite').click();
 check('Visuals render a cited flow in the chat',graph.querySelector('figcaption').textContent==='How the argument works'&&
   graph.querySelectorAll('.aivis-card').length===2&&graph.querySelector('.aivis-connector').textContent.includes('Then compares outcomes')&&jump.quote===excerpt);
 check('An inline visual preserves the written answer',graph.querySelector('.aianswer > p').textContent==='The explanation stays in the answer.');
 const inline=document.createElement('div');
 document.body.append(inline);
 aiCite(inline,'First explanation. [p.1: "'+excerpt+'"]\\n\\nSecond explanation. [p.2: "A different mechanism is described here."]',
   {...pdf,k:[nk(excerpt),nk('A different mechanism is described here.')],pages:[excerpt,'A different mechanism is described here.']},[
     {type:'evidence',title:'First evidence',items:[{label:'First point',detail:excerpt,page:1,quote:excerpt}]},
     {type:'evidence',title:'Second evidence',items:[{label:'Second point',detail:'A different mechanism is described here.',page:2,quote:'A different mechanism is described here.'}]}
   ]);
 check('Each important explanation gets its visual directly below it',
   [...inline.querySelector('.aianswer').children].map(node=>node.tagName).join(',')==='P,FIGURE,P,FIGURE');
 await pywebview.api.set_mode('plain');await aiSend('No reasoning');
 const all=document.querySelectorAll('.aithink');det=all[all.length-1];
 check('Missing reasoning is stated explicitly',det.textContent.includes('did not return a reasoning summary'));
 await pywebview.api.set_mode('error');await aiSend('Failure');
 check('Provider failure shows error and re-enables Send',!AI.pending.has(aiId())&&!$('aisend').disabled&&[...document.querySelectorAll('.err')].some(n=>n.textContent.includes('Fixture failure')));
}catch(e){results.push({name:String(e),ok:false})}await pywebview.api.report(JSON.stringify(results))}
window.addEventListener('pywebviewready',checkChat);
</script></body></html>'''

class Api:
    mode='reasoning'
    def set_mode(self,mode):self.mode=mode
    def ai_chat(self,messages,model):
        import time
        time.sleep(.3)
        if self.mode=='error':raise ValueError('Fixture failure')
        answer = """## Fixture answer

- **Author** wrote a *Perspective*. [p.1: "The paper compares trade policy across two cases."]
- A sample with an invalid citation. [p.1: "This made-up passage is not in the document."]

> Policy → outcome

| Case | Evidence |
| --- | --- |
| Indonesia | Measured |

```text
x = a * b
```

<img src=x onerror=window.injected=true> [unsafe](javascript:alert(1))
"""
        return {'ok':True,'text':answer,'reasoning':'Provider explanation <script>window.injected=true</script>' if self.mode=='reasoning' else ''}
    def report(self,text):
        self.results=json.loads(text)
        threading.Timer(.2,window.destroy).start()

api=Api()
window=webview.create_window('Thinking panel checks',html=fixture,js_api=api,width=600,height=460)
with tempfile.TemporaryDirectory(prefix='cv-thinking-',dir=root/'tools',ignore_cleanup_errors=True) as storage:
    webview.start(storage_path=storage,private_mode=True)
print(json.dumps(api.results,indent=2))
assert all(item['ok'] for item in api.results)
