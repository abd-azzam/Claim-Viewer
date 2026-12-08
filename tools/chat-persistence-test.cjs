const fs=require('fs'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync(require('path').join(__dirname,'../template/template.html'),'utf8');
class Element{
 constructor(){this.children=[];this.textContent='';this.style={};this.classList={_s:new Set(),remove(...c){c.forEach(x=>this._s.delete(x))},add(...c){c.forEach(x=>this._s.add(x))},toggle(c,on){on=on===undefined?!this._s.has(c):!!on;if(on)this._s.add(c);else this._s.delete(c);return on},contains(c){return this._s.has(c)}};this.isConnected=false;}
 append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);n.isConnected=this.isConnected;}}
 appendChild(n){this.append(n);}
 replaceChildren(...nodes){for(const n of this.children){n.parent=null;n.isConnected=false;}this.children=[];this.append(...nodes);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;this.isConnected=false;}
 setAttribute(){}
 querySelector(sel){if(sel==='.aithink')return this.children.find(n=>n.className==='aithink');if(sel==='summary')return this.children[0];if(sel==='summary span')return this.children[0]?.children[0]?.children[0];return null;}
}
const elements={ailog:new Element(),aisend:new Element(),aiin:{value:''},aimodel:{options:[{value:'mock'},{value:'other'}],value:'mock'}};elements.ailog.isConnected=true;
let id='A',release;const held=new Promise(r=>release=r);let polls=0;
const ctx={AI:{hist:{},logs:{},pending:new Set(),stops:new Map(),restoring:new Map(),drafts:new Map()},document:{createElement:()=>new Element()},$:key=>elements[key],aiId:()=>id,
 meta:key=>({type:key==="Book"?"book":"article"}),ocrHydrate:async()=>null,
 aiClearBtn(){},aiSave(){},histOf:key=>ctx.AI.hist[key]||(ctx.AI.hist[key]=[]),aiLoad:async()=>({text:'[p.1] A passage.',pages:['A passage.']}),
 aiTrimLoads(){},aiTitle:key=>key,aiModelPick:()=>elements.aimodel.value,aiPin(){},aiTrace:async text=>text,
 aiCite:(box,text)=>{box.answer=text},progShow(){assert.fail('Ask AI must not use the shared progress banner')},
 performance,setTimeout,clearTimeout,setInterval,clearInterval,
 pywebview:{api:{ai_chat:async()=>{throw Error('Unexpected fallback')},ai_stream:async(...args)=>{
 assert.equal(args.length,2,'Older desktop executables accept only messages and model');
 return {ok:true,token:'t'}},ai_stream_poll:async()=>{
 if(++polls===1)return {ok:true,r:'Visible reasoning',c:'Partial answer',done:false};await held;return {ok:true,r:'Visible reasoning',c:'Complete answer',done:true};}}}};
ctx.window=ctx;vm.createContext(ctx);
for(const [start,end] of [['const aiLine=','// Follow the newest'],['const aiThinkNew=','const aiStatus='],['const aiChatControls=','const rtab='],['const aiBookmarkPage=','const histOf='],['const aiScope=','const aiAsk=']])vm.runInContext(source.slice(source.indexOf(start),source.indexOf(end)),ctx);
(async()=>{
 const pending=vm.runInContext('aiSend("Explain this")',ctx);
 await new Promise(r=>setTimeout(r,20));
 const live=ctx.AI.logs.A.find(n=>n.className==='aim bot'&&!n._removed);
 assert(!live.children.some(n=>n.textContent==='Partial answer'),'Draft must wait for evidence checks');
 assert.equal(ctx.AI.hist.A[0].content,'Explain this','Question must be saved immediately');
 id='B';await vm.runInContext('aiLogSync()',ctx);assert.equal(elements.ailog.children.length,0);
 id='A';await vm.runInContext('aiLogSync()',ctx);assert(elements.ailog.children.includes(live),'Switching back must restore same live reply');
 id='B';await vm.runInContext('aiLogSync()',ctx);release();await pending;
 assert.equal(ctx.AI.hist.A[1].content,'Complete answer','Background reply must be saved to original reading');
 assert.equal(elements.ailog.children.length,0,'Background reply must not appear in another reading');
 id='A';await vm.runInContext('aiLogSync()',ctx);assert.equal(live.answer,'Complete answer');
 assert(!elements.ailog.children.some(n=>n.textContent.startsWith('Preparing PDF')),'Removed indicators must stay removed');
 console.log('PASS: live answer, immediate save, tab restoration, background completion and reading isolation');
 const pages=['[p.1] '+ 'x'.repeat(110000),'[p.2] '+ 'y'.repeat(60000)];
 ctx.aiLoad=async()=>({text:pages.join('\n'),pages});
 let calls=[];
 ctx.pywebview.api.ai_chat=async input=>{
   const prompt=JSON.parse(input).at(-1).content;
   calls.push(prompt);
   if(calls.length===1)return {ok:true,text:'Early finding [p.1: "initial effect"]'};
   if(calls.length===2)return {ok:true,text:'Late caveat [p.2: "no effect after adjustment"]'};
   assert(prompt.includes('initial effect')&&prompt.includes('no effect after adjustment'));
   return {ok:true,text:'The initial effect disappeared after adjustment.'};
 };
 await vm.runInContext('aiSend("Summarize the PDF")',ctx);
 assert.equal(calls.length,3);
 assert(calls[0].includes('[p.1]')&&!calls[0].includes('[p.2]'));
 assert(calls[1].includes('[p.2]'));
 assert.equal(ctx.AI.hist.A.at(-1).content,'The initial effect disappeared after adjustment.');
 let attempts=0;
 ctx.pywebview.api.ai_chat=async()=>++attempts===1?{ok:true,text:'Partial evidence'}:{ok:false,error:'provider offline'};
 await vm.runInContext('aiSend("Try again")',ctx);
 assert.equal(attempts,2);
 assert.equal(ctx.AI.hist.A.at(-1).role,'user','An incomplete reading must not save a partial answer');
 assert(ctx.AI.logs.A.some(n=>n.textContent.includes('Could not read part 2 of 2')));
 console.log('PASS: long PDF uses early and late evidence in one synthesis and reports failed parts');
 const timedPages=Array.from({length:5},(_,index)=>'[p.'+(index+1)+'] '+'x'.repeat(70000));
 ctx.aiLoad=async()=>({text:timedPages.join('\n'),pages:timedPages});
 const groups=[];
 ctx.pywebview.api.ai_chat=async input=>{
   const prompt=JSON.parse(input).at(-1).content;
   const pages=Array.from(prompt.matchAll(/\[p\.(\d+)\]/g),match=>+match[1]);
   if(!pages.length){
     assert.match(prompt,/Evidence 1,2\s+Evidence 3\s+Evidence 4\s+Evidence 5/);
     return {ok:true,text:'Recovered whole-book answer'};
   }
   groups.push(pages);
   if(pages.join()==='3,4')return {ok:false,error:'The read operation timed out'};
   if(pages[0]===3)assert(elements.ailog.children.some(n=>n.textContent.startsWith('Retrying part 2 of 3')));
   return {ok:true,text:'Evidence '+pages.join()};
 };
 await vm.runInContext('aiSend("Retry a timed-out PDF request")',ctx);
 assert.deepEqual(groups,[[1,2],[3,4],[3],[4],[5]]);
 assert.equal(ctx.AI.hist.A.at(-1).content,'Recovered whole-book answer');
 console.log('PASS: a provider read timeout retries only the failed PDF part in smaller groups');
 id='Book';
 const bookBatches=Array.from({length:24},(_,index)=>'[p.'+(index+1)+'] '+'x'.repeat(10000));
 ctx.aiLoad=async()=>({text:bookBatches.join('\n'),pages:bookBatches});
 const issued=[];
 const sleeps=[];
 let now=1000,blocked=true,limits=0,chunkLimits=0;
 ctx.Date={now:()=>now};
 ctx.setTimeout=(fn,ms)=>{sleeps.push(ms);now+=ms;return setImmediate(fn)};
 ctx.pywebview.api.ai_chat=async input=>{
   const prompt=JSON.parse(input).at(-1).content;
   const pages=[...prompt.matchAll(/\[p\.(\d+)\]/g)].map(match=>+match[1]);
   const batch=pages.join(',');
   issued.push(batch||'synthesis');
   if(!batch){
     if(++limits===1)return {ok:false,error:'HTTP Error 429: Too Many Requests'};
     assert.match(prompt,/Notes 1,2,3,4\s+Notes 5,6,7,8\s+Notes 9\s+Notes 10\s+Notes 11,12/);
     return {ok:true,text:'Complete book result'};
   }
   assert(pages.length<=4,'Books use smaller initial requests');
   if(batch==='9,10,11,12'||batch==='9,10'||(batch==='10'&&blocked)){
     return {ok:false,error:'The read operation timed out'};
   }
   if(batch==='11,12'&&++chunkLimits<=2)return {ok:false,error:'Too many requests'};
   return {ok:true,text:'Notes '+batch};
 };
 await vm.runInContext('aiSend("Read the whole book")',ctx);
 assert.deepEqual(issued,['1,2,3,4','5,6,7,8','9,10,11,12','9,10','9','10','10']);
 const failed=ctx.AI.logs.Book.find(n=>n.textContent.includes('Could not read part 3 of 6'));
 assert.equal(failed.children[0].textContent,'Resume reading');
 blocked=false;
 issued.length=0;
 await failed.children[0].onclick();
 assert.deepEqual(issued,['10','11,12','11,12','11,12','13,14,15,16','17,18,19,20','21,22,23,24','synthesis','synthesis']);
 assert.deepEqual(sleeps,[5000,10000,5000]);
 assert(!vm.runInContext('aiRateLimited({error:"HTTP 429 insufficient_quota"})',ctx),'Exhausted quota must not be retried');
 assert.equal(ctx.AI.hist.Book.at(-1).content,'Complete book result');
 ctx.Date=Date;
 ctx.setTimeout=setTimeout;
 vm.runInContext('aiCooldowns.clear()',ctx);
 delete ctx.AI.hist.Book;delete ctx.AI.logs.Book;
 id='A';
 console.log('PASS: book batches shrink after repeated timeouts, resume from saved evidence, and back off on HTTP 429');
 const book=['Chapter 1 opening','Chapter 1 conclusion','Chapter 2 opening','Chapter 3 opening'];
 const outline=[{title:'Chapter 1: Introduction',dest:[0]},{title:'Chapter 2: Methods',dest:[2]}];
 ctx.aiDoc=async()=>({numPages:book.length,getOutline:async()=>outline,destroy:async()=>{}});
 const extracted=[];
 ctx.nk=text=>text;
 ctx.aiPageText=async(_,page)=>{extracted.push(page);return book[page-1]};
 ctx.aiLoad=async()=>{assert.fail('A scoped prompt must never load the whole book')};
 ctx.pywebview.api.ai_stream=async input=>{
   const messages=JSON.parse(input),prompt=messages.at(-1).content;
   assert(prompt.includes('Chapter 1 opening')&&prompt.includes('Chapter 1 conclusion'));
   assert(!prompt.includes('Chapter 2 opening')&&!prompt.includes('Chapter 3 opening'));
   assert.equal(messages.length,2,'Prior chat must not supply unrelated chapters');
   return {ok:true,token:'scoped'};
 };
 await vm.runInContext('aiSend("Explain the first chapter, page by page")',ctx);
 assert.equal(ctx.AI.hist.A.at(-1).role,'assistant');
 assert.deepEqual(extracted.splice(0),[1,2]);
 await vm.runInContext('aiSend("Just cover the introduction chapter")',ctx);
 assert.equal(ctx.AI.hist.A.at(-1).role,'assistant');
 assert.deepEqual(extracted.splice(0),[1,2],'Named introduction reads only the bookmarked pages');
 const scan=['Table of Contents\nIntroduction ........ 2','Introduction\nOpening argument','More on the mechanism','Chapter 2\nNew material','Unrelated chapter'];
 ctx.aiDoc=async()=>({numPages:scan.length,getOutline:async()=>null,destroy:async()=>{}});
 ctx.aiPageText=async(_,page)=>{extracted.push(page);return scan[page-1]};
 ctx.pywebview.api.ai_stream=async input=>{
   const prompt=JSON.parse(input).at(-1).content;
   assert(prompt.includes('Opening argument')&&prompt.includes('More on the mechanism'));
   assert(!prompt.includes('Table of Contents')&&!prompt.includes('New material'));
   return {ok:true,token:'introduction'};
 };
 await vm.runInContext('aiSend("Explain the introduction")',ctx);
 assert.equal(ctx.AI.hist.A.at(-1).role,'assistant');
 assert.deepEqual(extracted.splice(0),[1,2,3,4,2,3],'Local heading scan stops at the next chapter');
 ctx.aiDoc=async()=>({numPages:book.length,getOutline:async()=>outline,destroy:async()=>{}});
 ctx.aiPageText=async(_,page)=>book[page-1];
 await vm.runInContext('aiSend("Explain the third chapter")',ctx);
 assert.equal(ctx.AI.hist.A.at(-1).role,'user');
 assert(ctx.AI.logs.A.some(n=>n.textContent.includes('Specify the range shown in the PDF viewer')));
 console.log('PASS: chapter bookmarks limit input and missing boundaries request a PDF page range');
 ctx.pywebview.api.ai_stream=async input=>{
   const messages=JSON.parse(input);
   assert(messages[0].content.includes('Explain only the selected quotation'));
   assert(messages[0].content.includes('Explain every quotation in plain language'));
   assert(messages[0].content.includes('Skip em dashes'));
   assert(messages.at(-1).content.includes('Chapter 1 conclusion'));
   assert(!messages.at(-1).content.includes('Chapter 1 opening'));
   return {ok:true,token:'passage'};
 };
 await vm.runInContext('aiSend("Explain this passage from page 2: An excerpt.")',ctx);
 assert.equal(ctx.AI.hist.A.at(-1).role,'assistant');
 console.log('PASS: passage explanations apply the writing and quotation rules and use only the requested page');
 let finishFirst,finishSecond;
 const first=new Promise(resolve=>{finishFirst=resolve});
 const second=new Promise(resolve=>{finishSecond=resolve});
 const started=[];
 ctx.aiLoad=async key=>key==='Long book'?{pages,text:pages.join('\n')}:{pages:['Only the short PDF.'],text:'[p.1] Only the short PDF.'};
 ctx.pywebview.api.ai_stream=undefined;
 ctx.pywebview.api.ai_chat=async (input,model)=>{
   const messages=JSON.parse(input),body=messages.at(-1).content;
   if(body.includes('Long question')){
     assert.equal(model,'mock');
     assert(!body.includes('Only the short PDF.'));
     if(started.filter(x=>x==='long').length===0){started.push('long');await first}
     else started.push('long');
     return {ok:true,text:'Long result'};
   }
   assert(body.includes('Only the short PDF.'));
   assert.equal(model,'other');
   started.push('short');await second;return {ok:true,text:'Short result'};
 };
 id='Long book';
 const long=vm.runInContext('aiSend("Long question")',ctx);
 await new Promise(r=>setImmediate(r));
 assert.equal(elements.aisend.classList.contains('busy'),true);
 assert(elements.ailog.children.some(n=>n.textContent==='Reading part 1 of 2…'));
 await vm.runInContext('aiSend("Duplicate question")',ctx);
 assert.equal(ctx.AI.hist[id].length,1);
 elements.aiin.value='Draft for the long book';
 id='Short PDF';await vm.runInContext('aiLogSync()',ctx);
 assert.equal(elements.aisend.classList.contains('busy'),false);
 assert.equal(elements.aiin.value,'');
 assert(!elements.ailog.children.some(n=>n.textContent.includes('Reading part')));
 elements.aimodel.value='other';
 const short=vm.runInContext('aiSend("Short question")',ctx);
 await new Promise(r=>setImmediate(r));
 assert.deepEqual(started,['long','short']);
 finishFirst();await long;
 assert.equal(elements.aisend.classList.contains('busy'),true,'Finishing another chat must not unlock this one');
 assert.equal(ctx.AI.hist['Long book'].at(-1).content,'Long result');
 assert(!elements.ailog.children.some(n=>n.answer==='Long result'));
 id='Long book';await vm.runInContext('aiLogSync()',ctx);
 assert.equal(elements.aiin.value,'Draft for the long book');
 assert.equal(elements.aisend.classList.contains('busy'),false);
 finishSecond();await short;
 assert.equal(ctx.AI.hist['Short PDF'].at(-1).content,'Short result');
 assert(!elements.ailog.children.some(n=>n.answer==='Short result'));
 elements.aimodel.value='mock';
 console.log('PASS: parallel PDF requests, per-reading drafts and in-chat progress, independent models and completion');
 vm.runInContext(source.slice(source.indexOf('const aiTableRule='),source.indexOf('const aiCite='))+
   source.slice(source.indexOf('const aiTrace='),source.indexOf('window.__aiTrace=')),ctx);
 ctx.aiModelPick=()=>'mock';
 ctx.pdf={pages:['The estimate fell after adjustment.','The sample included twelve cases.'],text:'[p.1] The estimate fell after adjustment.\n[p.2] The sample included twelve cases.'};
 ctx.pywebview.api.ai_chat=async()=>({ok:true,text:'1. [p.1: "The estimate fell after adjustment and became zero."]\n2. [p.2: "The sample included twelve cases."]'});
 const checked=await vm.runInContext(`aiTrace('The estimate fell. [p.1: "The estimate fell after adjustment."]\\n\\nIt became zero. [p.2: "The estimate fell after adjustment."]\\n\\nThe sample had twelve cases.',pdf)`,ctx);
 assert(checked.includes('The estimate fell. [p.1: "The estimate fell after adjustment."]'));
 assert(!checked.includes('It became zero'));
 assert(!checked.includes('Detail withheld'));
 assert(checked.includes('The sample had twelve cases. [p.2: "The sample included twelve cases."]'));
 console.log('PASS: exact citations survive, wrong-page and fabricated quotes do not, and exact repairs are retained');
 const ocrPdf={pages:['The electoral system and the social structure interact.','Different evidence.']};
 ocrPdf.text=ocrPdf.pages.join("\n");
 const quotes=vm.runInContext('aiTrace',ctx);
 assert.equal(await quotes('They refer to "Theelectoralsystem". [p.1: "The electoralsystemand the socialstructure interact."]',ocrPdf),
   'They refer to "The electoral system". [p.1: "The electoral system and the social structure interact."]');
 const visible='They write "The electoralsystemand the socialstructure interact."';
 const spaced=vm.runInContext('aiQuoteSpacing',ctx);
 assert.equal(spaced(visible,ocrPdf),'They write "The electoral system and the social structure interact."');
 assert.equal(spaced('[p.2: "The electoralsystemand the socialstructure interact."]',ocrPdf),
   '[p.2: "The electoralsystemand the socialstructure interact."]','Whitespace repair cannot borrow another page');
 assert.equal(spaced('They write "The electoralsystem aloneaccounts for party competition."',ocrPdf),
   'They write "The electoralsystem aloneaccounts for party competition."','Whitespace repair cannot invent a quotation');
 const layers=[];
 let scanned=null;
 const extraction={
   aiDoc:async()=>({numPages:2,getPage:async page=>{layers.push(page);return {getTextContent:async()=>({items:[{str:page===1?'The electoralsystemand the socialstructure interact.':'An unscanned page.'}]})}},
     destroy:async()=>{}}),
   aiId:()=> 'scanned-reading',AI:{loads:new Map(),pending:new Set()},
   ocrHydrate:async()=>scanned,nk:text=>text.toLowerCase().replace(/[^a-z0-9]/g,'')
 };
 vm.createContext(extraction);
 for(const [start,end] of [['const aiPageText=','window.readNotePages='],['const aiBookmarkPage=','const aiGo=']]){
   vm.runInContext(source.slice(source.indexOf(start),source.indexOf(end)),extraction);
 }
 const load=vm.runInContext('aiLoad',extraction),drop=vm.runInContext('aiDropLoad',extraction);
 assert.match((await load()).text,/electoralsystemand/);
 scanned={1:{text:'The electoral system and the\nsocial structure interact.'}};
 drop('scanned-reading');
 const refreshed=await load();
 assert.deepEqual([...refreshed.pages],['The electoral system and the social structure interact.','An unscanned page.']);
 assert.deepEqual(layers,[1,2,2],'Saved OCR takes precedence and unscanned pages use the PDF layer');
 console.log('PASS: OCR refresh replaces stale extraction and exact-page quotes recover original spacing');
 ctx.pywebview.api.ai_chat=async()=>({ok:true,text:'1. NONE'});
 const table=['## Evidence','### Comparison','| Case | Finding |','| --- | --- |',
   '| A | The estimate fell. [p.1: "The estimate fell after adjustment."] |',
   '| B | An unsupported row. |',
   '| C | The sample was small. [p.2: "The sample included twelve cases."] |'].join('\n');
 ctx.table=table;
 const checkedTable=await vm.runInContext('aiTrace(table,pdf)',ctx);
 assert(checkedTable.startsWith('## Evidence\n### Comparison\n| Case | Finding |\n| --- | --- |'));
 assert.match(checkedTable,/The estimate fell after adjustment\."\] \|\n\| C \|/);
 assert.doesNotMatch(checkedTable,/unsupported row/);
 console.log('PASS: citation checking keeps table headings and removes unsupported rows without breaking the table');
 let repairs=0;
 ctx.pywebview.api.ai_chat=()=>{repairs++;return new Promise(()=>{})};
 const cited='The estimate fell. [p.1: "The estimate fell after adjustment."]';
 const trace=vm.runInContext('aiTrace',ctx);
 assert.equal(await trace(cited,ctx.pdf),cited);
 assert.equal(repairs,0,'Exact citations require no provider call');
 ctx.setTimeout=(fn,ms)=>{assert.equal(ms,12000);return setTimeout(fn,0)};
 const slow=await trace(cited+'\n\n'+Array(12).fill('An unsupported detail.').join('\n\n'),ctx.pdf);
 assert.equal(repairs,1,'A slow provider must not trigger retries or extra batches');
 assert.equal(slow,cited);
 console.log('PASS: citation repair times out without delaying verified evidence or exposing unsupported details');
 let completeCalls=0;
 ctx.setTimeout=(fn,ms)=>{assert.equal(ms,15000);return setTimeout(fn,100)};
 ctx.pywebview.api.ai_chat=async()=>{
   completeCalls++;
   return {ok:true,text:'1. [p.2: "The sample included twelve cases."]'};
 };
 const points=Array.from({length:25},(_,i)=>'Detail '+(i+1)+'.').join('\n\n');
 const complete=await trace(points,ctx.pdf,true);
 assert.equal(completeCalls,4,'More complete runs at most four repair batches');
 assert(complete.includes('Detail 19. [p.2: "The sample included twelve cases."]'));
 assert(!complete.includes('Detail 25.'));
 console.log('PASS: More complete repairs later details within its request budget');
 const run=code=>vm.runInContext(code,ctx);
 for(const name of ['aiflow','aigranularity','aichapterpace','aiflowstep','ainotes','aipagenumber','aiflowread','aiflowmap'])elements[name]={dataset:{}};
 const readPageButton=elements.aiflowread;
 elements.aiflowpage={};
 elements.aiflowpanel={hidePopover(){}};
 elements.aipagenumber.setCustomValidity=message=>{elements.aipagenumber.validationMessage=message};
 elements.aipagenumber.reportValidity=()=>!elements.aipagenumber.validationMessage;
 const workspace=fs.readFileSync(require('path').join(__dirname,'../lib/workspace.js'),'utf8');
 run(workspace.slice(workspace.indexOf('function sectionPages('),workspace.indexOf('function openNewNote(')));
 run(source.slice(source.indexOf('$("aiflowpage").onsubmit='),source.indexOf('$("ainotes").onclick=')));
 const step=()=>elements.aiflowstep.onclick({target:elements.aiflowstep});
 const pickPage=(page,submitter=readPageButton)=>{
   elements.aipagenumber.value=String(page);
   return elements.aiflowpage.onsubmit({preventDefault(){},currentTarget:elements.aiflowpage,submitter});
 };
 id='Paper';
 ctx.aiLoad=async()=>ctx.pdf;
 ctx.pywebview.api.ai_stream=undefined;
 let response=cited;
 const requests=[];
 ctx.pywebview.api.ai_chat=async input=>{requests.push(JSON.parse(input));return {ok:true,text:response}};
 run('aiFlowModes.set(aiId(), "guided"); aiFlowSync()');
 assert.equal(elements.aiflowstep.textContent,'Map the paper');
 await step();
 assert.match(requests.at(-1)[0].content,/Pass 1/);
 assert.equal(elements.aiflowstep.textContent,'Read first section');
 response='**Unverified heading**\n\n[[close-reading:synthesis-ready]]';
 await step();
 assert.equal(elements.aiflowstep.textContent,'Read first section','An unsupported answer cannot advance the workflow');
 assert.match(requests.at(-1)[0].content,/first substantive unit proposed in the map/);
 assert(requests.at(-1).some(m=>m.role==='assistant'&&m.content===cited),'The first reading gets the saved map');
 response=cited;
 await step();
 assert.equal(ctx.AI.hist.Paper.at(-1).flow.action,'first');
 assert.equal(elements.aiflowstep.textContent,'Next section');
 elements.aigranularity.value='paragraph';
 run('aiFlowSync()');
 assert.equal(elements.aiflowstep.textContent,'Next paragraph');
 response=cited+'\n\n[[close-reading:synthesis-ready]]';
 await step();
 assert.match(requests.at(-1)[0].content,/exactly one source paragraph/);
 assert.match(requests.at(-1)[0].content,/source text actually explained in Pass 2/);
 assert(requests.at(-1).some(m=>m.role==='assistant'&&m.content===cited),'Guided progression includes previous evidence');
 assert.equal(ctx.AI.hist.Paper.at(-1).content,cited,'Internal stage marker must stay out of the visible notes');
 assert.equal(elements.aiflowstep.textContent,'Synthesize and critique');
 response=cited;
 await run('aiSend("What was the method?", {mode:"guided",action:"question"})');
 assert.equal(elements.aiflowstep.textContent,'Synthesize and critique');
 await run('aiSend("Synthesize", {mode:"guided",action:"synthesis"})');
 assert.equal(elements.ainotes.hidden,false);
 assert.equal(elements.aiflowstep.hidden,true);
 id='Another paper';run('aiFlowSync()');
 assert.equal(elements.aiflow.value,'');
 assert.equal(elements.ainotes.hidden,true);
 id='Paper';run('aiFlowModes.clear(); aiFlowSync()');
 assert.equal(elements.aiflow.value,'guided','Saved turns restore the workflow');
 assert.equal(elements.ainotes.hidden,false);
 run('aiFlowModes.set(aiId(), "autonomous"); aiFlowSync()');
 await run('aiSend("Read the full paper", {mode:"autonomous",action:"full"})');
 assert.match(requests.at(-1)[0].content,/Pass 1.*Pass 2.*Pass 3/);
 assert.equal(requests.at(-1).length,2,'Full reading starts with the paper and no Guided history');
 assert.equal(elements.ainotes.hidden,false);
 id='Book';
 run('aiFlowModes.set(aiId(), "guided"); aiFlowSync()');
 assert.equal(elements.aiflowstep.textContent,'Map the book');
 assert.equal(elements.aigranularity.value,'chapter');
 assert.equal(elements.aichapterpace.hidden,false);
 const mappedPages=[];
 ctx.aiDoc=async()=>({numPages:343,getOutline:async()=>[{title:'Chapter One',dest:[19]},
   {title:'Conclusion',dest:[279]}],destroy:async()=>{}});
 ctx.aiPageText=async(_,page)=>{mappedPages.push(page);return (ctx.pdf.pages[page-1]||'Book excerpt.')+' '.repeat(1)+'x'.repeat(10000)};
 const beforeMap=requests.length;
 response=cited+'\n\n[[close-reading:next-pages=1-1]]';
 await step();
 assert.equal(requests.length,beforeMap+1,'Book mapping makes one overview request');
 assert.match(requests.at(-1)[0].content,/table of contents and chapter openings/);
 assert(mappedPages.includes(7)&&mappedPages.includes(20)&&mappedPages.includes(280),'Map includes front matter and bookmarked openings');
 assert(mappedPages.length<25&&!mappedPages.includes(150),'Map samples rather than extracting all 343 pages');
 assert(requests.at(-1).at(-1).content.length<45000);
 assert.equal(elements.aiflowstep.textContent,'Read first chapter');
 assert.equal(ctx.AI.hist.Book.at(-1).content,cited);
 const fullLoad=ctx.aiLoad;
 ctx.aiLoad=async()=>assert.fail('Typing Map the book should use sampled pages');
 await run('aiSend("Map the book", {mode:"guided",action:"question"})');
 assert.equal(requests.length,beforeMap+2);
 assert.equal(ctx.AI.hist.Book.at(-1).flow.action,'map');
 ctx.aiLoad=fullLoad;
 const bookPagesRead=[];
 ctx.aiDoc=async()=>({numPages:ctx.pdf.pages.length,destroy:async()=>{}});
 ctx.aiPageText=async(_,page)=>{bookPagesRead.push(page);return ctx.pdf.pages[page-1]};
 response=cited;
 await step();
 assert.deepEqual(bookPagesRead,[1],'Guided book reading only extracts the opening chapter span');
 assert.match(requests.at(-1)[0].content,/Read exactly one chapter/);
 assert(!requests.at(-1).at(-1).content.includes(ctx.pdf.pages[1]));
 assert.equal(elements.aiflowstep.textContent,'Next chapter');
 id='Paged PDF';
 run('aiFlowModes.set(aiId(), "guided"); aiFlowSync()');
 elements.aigranularity.value='page';
 run('aiFlowSync()');
 response=cited+'\n\n[[close-reading:next-pages=1-1]]';
 await step();
 assert.equal(elements.aiflowstep.textContent,'Read first page');
 const pagesRead=[];
 ctx.aiDoc=async()=>({numPages:3,destroy:async()=>{}});
 ctx.aiPageText=async(_,page)=>{pagesRead.push(page);return [ctx.pdf.pages[0],'',ctx.pdf.pages[1]][page-1]};
 response=cited+'\n\n[[close-reading:next-pages=3-3]]';
 await step();
 assert.match(requests.at(-1)[0].content,/Read exactly one supplied PDF page/);
 assert.deepEqual(pagesRead,[1]);
 assert.equal(elements.aiflowstep.textContent,'Next page');
 const beforeBlank=requests.length;
 await step();
 assert.deepEqual(pagesRead,[1,2]);
 assert.equal(requests.length,beforeBlank,'Empty pages do not ask the model to guess');
 assert.match(ctx.AI.hist[id].at(-1).content,/PDF page 2 has no extractable text/);
 response='Sample. [p.3: "The sample included twelve cases."]';
 await step();
 assert.deepEqual(pagesRead,[1,2,3]);
 assert.equal(elements.aiflowstep.textContent,'Synthesize and critique');
 id='Direct guided start';
 run('aiFlowModes.set(aiId(), "guided"); aiFlowSync()');
 const directPages=[];
 ctx.aiDoc=async()=>({numPages:300,destroy:async()=>{}});
 ctx.aiPageText=async(_,page)=>{directPages.push(page);return 'Evidence specific to page '+page+'.'};
 ctx.aiLoad=async()=>assert.fail('An explicit PDF page should never load the whole book');
 response='Page 23. [p.23: "Evidence specific to page 23."]';
 await run('aiSend("Start guided reading with the page 23", {mode:"guided",action:"question"})');
 assert.deepEqual(directPages,[23]);
 assert.equal(requests.at(-1).length,2);
 assert.deepEqual([...requests.at(-1).at(-1).content.matchAll(/\[p\.(\d+)\]/g)].map(m=>m[1]),['23']);
 assert.equal(elements.aiflowstep.textContent,'Next page');
 response='Page 24. [p.24: "Evidence specific to page 24."]';
 await step();
 assert.deepEqual(directPages,[23,24]);
 await run('aiSend("Explain only page 23", {mode:"guided",action:"question"})');
 assert.deepEqual(directPages,[23,24,23]);
 assert.equal(requests.at(-1).length,2,'Focused page questions omit unrelated chat history');
 assert.match(requests.at(-1).at(-1).content,/\[p\.23\]/);
 assert(!requests.at(-1).at(-1).content.includes('[p.24]'));
 assert.equal(ctx.AI.hist[id].filter(m=>m.role==='assistant'&&m.flow.action==='next').length,1);
 assert.deepEqual(Array.from(vm.runInContext('aiScope("Review pages 23–25").pages',ctx)),[23,25]);
 console.log('PASS: typed page 23 reads only page 23, and an explicit guided start continues with page 24');
 id='Manual page selection';
 run('aiFlowModes.set(aiId(), "guided"); aiFlowSync()');
 assert.equal(elements.aiflowpage.hidden,false);
 assert.equal(readPageButton.hidden,true);
 elements.aigranularity.value='page';
 run('aiFlowSync()');
 assert.equal(elements.aiflowpage.hidden,false);
 assert.equal(elements.aipagenumber.value,'','Page numbers do not carry over between PDF tabs');
 directPages.length=0;
 const beforePick=requests.length;
 await pickPage(301);
 assert.equal(requests.length,beforePick,'Out-of-range pages never reach the provider');
 assert(ctx.AI.logs[id].some(node=>node.textContent.includes('Choose a page from 1 to 300')));
 response='Page 23. [p.23: "Evidence specific to page 23."]';
 await pickPage(23);
 assert.deepEqual(directPages,[23],'The picker bypasses mapping and reads only the selected PDF page');
 assert.equal(ctx.AI.hist[id].at(-1).flow.action,'first');
 response='Page 24. [p.24: "Evidence specific to page 24."]';
 await step();
 response='Page 300. [p.300: "Evidence specific to page 300."]';
 await pickPage(300);
 assert.deepEqual(directPages,[23,24,300]);
 assert.equal(elements.aiflowstep.textContent,'Synthesize and critique');
 assert.equal(elements.aiflowpage.hidden,false,'The picker remains available after the final page');
 console.log('PASS: the Guided page picker skips mapping, enforces PDF bounds and resumes from the selected page');
 const beforeRange=requests.length;
 await pickPage('25–23');
 assert.match(elements.aipagenumber.validationMessage,/ascending range/);
 await pickPage('299-301');
 assert.equal(requests.length,beforeRange);
 assert(ctx.AI.logs[id].some(node=>node.textContent.includes('ascending PDF page range from 1 to 300')));
 directPages.length=0;
 response='Page 23. [p.23: "Evidence specific to page 23."]';
 await pickPage('23–25');
 assert.deepEqual(directPages,[23]);
 assert.deepEqual(Array.from(ctx.AI.hist[id].at(-1).flow.pageRange),[23,25]);
 id='Other tab';run('aiFlowSync()');
 id='Manual page selection';run('aiFlowSync()');
 response='Page 24. [p.24: "Evidence specific to page 24."]';
 await step();
 response='Page 25. [p.25: "Evidence specific to page 25."]';
 await step();
 assert.equal(requests.at(-1).length,2,'Range pages do not use unrelated prior turns');
 assert.equal(elements.aiflowstep.textContent,'Range complete');
 assert.equal(elements.aiflowstep.disabled,true);
 assert.equal(readPageButton.disabled,false);
 await step();
 assert.deepEqual(directPages,[23,24,25],'The selected range stops before page 26');
 console.log('PASS: the Guided range picker validates both endpoints and stops at the last selected page');
 id='Book';
 run('aiFlowSync()');
 assert.equal(elements.aigranularity.value,'chapter');
 directPages.length=0;
 const mapPages={id:'aiflowmap'};
 const beforeInvalidMap=requests.length;
 await pickPage('299-301',mapPages);
 assert.equal(requests.length,beforeInvalidMap,'An invalid map span never reaches the provider');
 response='The opening. [p.23: "Evidence specific to page 23."]\n\n[[close-reading:next-pages=1-1]]';
 await pickPage('23-25',mapPages);
 assert.deepEqual(directPages,[23,24,25],'A scoped book map reads every selected page and never samples other chapters');
 assert.match(requests.at(-1)[0].content,/map only PDF pages 23 through 25/i);
 const mapFlow=ctx.AI.hist.Book.at(-1).flow;
 assert.equal(mapFlow.action,'map');
 assert.deepEqual(Array.from(mapFlow.mapRange),[23,25]);
 assert(!mapFlow.nextPages,'A map cannot direct the reader to a page outside the chosen span');
 elements.aigranularity.value='page';
 run('aiFlowSync()');
 response='PDF page 23. [p.23: "Evidence specific to page 23."]';
 await step();
 assert.deepEqual(directPages,[23,24,25,23],'Read first page falls back to the beginning of the mapped span');
 assert.deepEqual(Array.from(ctx.AI.hist.Book.at(-1).flow.pageRange),[23,25]);
 console.log('PASS: a scoped book map and its first page stay within the selected PDF range');
 console.log('PASS: page pace loads one PDF page per step, advances in order, and handles empty pages');
 console.log('PASS: Guided reading starts with the mapped opening, follows the selected pace, and supports scoped book chapters');
 id='Long response';
 ctx.aiLoad=async()=>({pages:['Evidence.'],text:'[p.1] Evidence.'});
 ctx.aiTrace=async text=>text;
 const chunks=Array.from({length:6},(_,i)=>'Point '+(i+1)+'.');
 let sent=0;
 const checkRequest=input=>{
   const messages=JSON.parse(input);
   assert.match(messages[0].content,/Explain every quotation in plain language/);
   if(sent)assert.match(messages.at(-1).content,/Continue exactly where/);
   return sent++;
 };
 ctx.pywebview.api.ai_stream=async input=>({ok:true,token:String(checkRequest(input))});
 ctx.pywebview.api.ai_stream_poll=async token=>({ok:true,done:true,c:chunks[+token],finish:+token<5?'length':'stop'});
 await run('aiSend("Give a detailed explanation")');
 assert.equal(sent,6);
 assert.equal(ctx.AI.hist[id].at(-1).content,chunks.join(' '));
 sent=0;
 ctx.pywebview.api.ai_stream=undefined;
 ctx.pywebview.api.ai_chat=async input=>{
   const i=checkRequest(input);
   return {ok:true,text:chunks[i],finish:i<5?'length':'stop'};
 };
 await run('aiSend("Give another detailed explanation")');
 assert.equal(sent,6);
 assert.equal(ctx.AI.hist[id].at(-1).content,chunks.join(' '));
 const history=Object.fromEntries(Array.from({length:401},(_,i)=>[i,[]]));
 history[0]=Array.from({length:4001},()=>({role:'user',content:'Saved turn'}));
 let saved;
 const saveStart=source.indexOf('const AIK='),saveEnd=source.indexOf('// The chat reads',saveStart);
 vm.runInNewContext(source.slice(saveStart,saveEnd)+'aiSave()',{
   AI:{hist:{}},store:{get(){return JSON.stringify(history);},set(key,value){saved=JSON.parse(value);}}
 });
 assert.equal(Object.keys(saved).length,401);
 assert.equal(saved[0].length,4001);
 console.log('PASS: streamed and one-shot replies continue past the old limit and long chat histories stay saved');
 id='Quick visual';
 ctx.curSrc=()=>id;
 ctx.currentPdfPage=()=>3;
 const visualPages=[];
 ctx.aiPageText=async(_,page)=>{
   visualPages.push(page);
   return 'The authors report 12 cases and 8 comparisons.';
 };
 const diagram={type:'bars',title:'Evidence overview',summary:'The study reports more cases than comparisons.',unit:'count',
   items:[
     {label:'Cases',detail:'The study reports 12 cases.',page:3,quote:'The authors report 12 cases',value:12},
     {label:'Comparisons',detail:'The study reports 8 comparisons.',page:3,quote:'8 comparisons.',value:8}
   ]};
 let visualCalls=0;
 ctx.pywebview.api.ai_chat=async input=>{
   visualCalls++;
   assert.match(JSON.parse(input).at(-1).content,/\[p\.3\]/);
   return {ok:true,text:JSON.stringify(diagram)};
 };
 await run('aiSend("Visualize the current page",null,true)');
 assert.equal(visualCalls,1);
 assert.deepEqual(visualPages,[3]);
 assert.equal(ctx.AI.hist[id].at(-1).visual.type,'bars');
 diagram.items[1].value=9;
 await run('aiSend("Visualize PDF page 3",null,true)');
 assert.equal(visualCalls,2,'Unverified visuals must not trigger another provider request');
 assert.equal(ctx.AI.hist[id].at(-1).role,'user');
 console.log('PASS: visuals require one provider call on the PDF page requested and reject numbers absent from the cited excerpt');
 id='Automatic visual';
 elements.aimodel.value='other';
 ctx.aiModelPick=()=>elements.aimodel.value;
 ctx.aiLoad=async()=>({pages:['The first policy spread after the reform. The second policy retained its original rules.'],
   text:'[p.1] The first policy spread after the reform. The second policy retained its original rules.'});
 const answer='The first policy reached more places. [p.1: "The first policy spread after the reform."]\n\nThe second policy kept the same rules. [p.1: "The second policy retained its original rules."]';
 const layout={type:'compare',title:'How the two policies changed',summary:'The policies changed in different ways.',
   items:[
     {label:'First policy',detail:'It spread after reform.',page:1,quote:'The first policy spread after the reform.'},
     {label:'Second policy',detail:'It kept its original rules.',page:1,quote:'The second policy retained its original rules.'}
   ]};
 let structured=true,autoCalls=0;
 ctx.pywebview.api.ai_chat=async (input,model)=>{
   autoCalls++;
   assert.equal(model,'other');
   assert.match(JSON.parse(input)[0].content,/include a visual by default/i);
   return {ok:true,text:answer+(structured?'\n\n```claim-visual\n'+JSON.stringify(layout)+'\n```':'')};
 };
 await run('aiSend("Explain the two policies")');
 assert.equal(autoCalls,1);
 assert.equal(ctx.AI.hist[id].at(-1).content,answer);
 assert.equal(ctx.AI.hist[id].at(-1).visual.type,'compare');
 assert.equal(ctx.AI.hist[id].at(-1).visualInAnswer,true);
 structured=false;
 await run('aiSend("Compare the policies again")');
 assert.equal(autoCalls,2);
 assert.equal(ctx.AI.hist[id].at(-1).visual.length,2);
 assert(ctx.AI.hist[id].at(-1).visual.every(visual=>visual.type==='evidence'&&visual.items.length===1));
 ctx.pywebview.api.ai_chat=async input=>{
   assert.match(JSON.parse(input)[0].content,/selected passage/);
   return {ok:true,text:answer.split('\n\n')[0]};
 };
 ctx.aiPageText=async()=>ctx.aiLoad().then(pdf=>pdf.pages[0]);
 await run('aiSend("Explain this passage from page 1: The first policy spread after the reform.")');
 assert.equal(ctx.AI.hist[id].at(-1).visual.type,'evidence','A single cited passage explanation gets a visual');
 console.log('PASS: normal replies include source-checked visuals with structured and text-only models using the same request');
})().catch(e=>{console.error(e);process.exitCode=1});
