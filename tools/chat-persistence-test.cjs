const fs=require('fs'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync(require('path').join(__dirname,'../template/template.html'),'utf8');
class Element{
 constructor(){this.children=[];this.textContent='';this.style={};this.classList={remove(){}};this.isConnected=false;}
 append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);n.isConnected=this.isConnected;}}
 appendChild(n){this.append(n);}
 replaceChildren(...nodes){for(const n of this.children){n.parent=null;n.isConnected=false;}this.children=[];this.append(...nodes);}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;this.isConnected=false;}
 setAttribute(){}
 querySelector(sel){if(sel==='.aithink')return this.children.find(n=>n.className==='aithink');if(sel==='summary')return this.children[0];if(sel==='summary span')return this.children[0]?.children[0]?.children[0];return null;}
}
const elements={ailog:new Element(),aisend:new Element(),aiin:{value:''},aimodel:{options:[{value:'mock'},{value:'other'}],value:'mock'}};elements.ailog.isConnected=true;
let id='A',release;const held=new Promise(r=>release=r);let polls=0;
const ctx={AI:{hist:{},logs:{},pending:new Set(),restoring:new Map(),drafts:new Map()},document:{createElement:()=>new Element()},$:key=>elements[key],aiId:()=>id,
 meta:key=>({type:key==="Book"?"book":"article"}),
 aiClearBtn(){},aiSave(){},histOf:key=>ctx.AI.hist[key]||(ctx.AI.hist[key]=[]),aiLoad:async()=>({text:'[p.1] A passage.',pages:['A passage.']}),
 aiTrimLoads(){},aiTitle:key=>key,aiModelPick:()=>elements.aimodel.value,aiPin(){},aiTrace:async text=>text,
 aiCite:(box,text)=>{box.answer=text},progShow(){assert.fail('Ask AI must not use the shared progress banner')},
 performance,setTimeout,clearTimeout,setInterval,clearInterval,
 pywebview:{api:{ai_chat:async()=>{throw Error('Unexpected fallback')},ai_stream:async(...args)=>{
 assert.equal(args.length,2,'Older desktop executables accept only messages and model');
 return {ok:true,token:'t'}},ai_stream_poll:async()=>{
 if(++polls===1)return {ok:true,r:'Visible reasoning',c:'Partial answer',done:false};await held;return {ok:true,r:'Visible reasoning',c:'Complete answer',done:true};}}}};
ctx.window=ctx;vm.createContext(ctx);
for(const [start,end] of [['const aiLine=','// Follow the newest'],['const aiThinkNew=','const aiStatus='],['const aiChatControls=','const rtab='],['const aiRead=','const histOf='],['const aiScope=','const aiAsk=']])vm.runInContext(source.slice(source.indexOf(start),source.indexOf(end)),ctx);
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
   assert(messages[0].content.includes('one short paragraph'));
   assert(messages.at(-1).content.includes('Chapter 1 conclusion'));
   assert(!messages.at(-1).content.includes('Chapter 1 opening'));
   return {ok:true,token:'passage'};
 };
 await vm.runInContext('aiSend("Explain this passage from page 2: An excerpt.")',ctx);
 assert.equal(ctx.AI.hist.A.at(-1).role,'assistant');
 console.log('PASS: passage explanations request one short paragraph and use only the requested page');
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
 assert.equal(elements.aisend.disabled,true);
 assert(elements.ailog.children.some(n=>n.textContent==='Reading part 1 of 2…'));
 await vm.runInContext('aiSend("Duplicate question")',ctx);
 assert.equal(ctx.AI.hist[id].length,1);
 elements.aiin.value='Draft for the long book';
 id='Short PDF';await vm.runInContext('aiLogSync()',ctx);
 assert.equal(elements.aisend.disabled,false);
 assert.equal(elements.aiin.value,'');
 assert(!elements.ailog.children.some(n=>n.textContent.includes('Reading part')));
 elements.aimodel.value='other';
 const short=vm.runInContext('aiSend("Short question")',ctx);
 await new Promise(r=>setImmediate(r));
 assert.deepEqual(started,['long','short']);
 finishFirst();await long;
 assert.equal(elements.aisend.disabled,true,'Finishing another chat must not unlock this one');
 assert.equal(ctx.AI.hist['Long book'].at(-1).content,'Long result');
 assert(!elements.ailog.children.some(n=>n.answer==='Long result'));
 id='Long book';await vm.runInContext('aiLogSync()',ctx);
 assert.equal(elements.aiin.value,'Draft for the long book');
 assert.equal(elements.aisend.disabled,false);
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
 for(const name of ['aiflow','aigranularity','aichapterpace','aiflowstep','ainotes'])elements[name]={dataset:{}};
 run(source.slice(source.indexOf('$("aiflowstep").onclick='),source.indexOf('$("ainotes").onclick=')));
 const step=()=>elements.aiflowstep.onclick({target:elements.aiflowstep});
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
 response=cited+'\n\n[[close-reading:next-pages=1-1]]';
 await step();
 assert.match(requests.at(-1)[0].content,/table of contents and chapter openings/);
 assert.equal(elements.aiflowstep.textContent,'Read first chapter');
 assert.equal(ctx.AI.hist.Book.at(-1).content,cited);
 const bookPagesRead=[];
 ctx.aiDoc=async()=>({numPages:ctx.pdf.pages.length,destroy:async()=>{}});
 ctx.aiPageText=async(_,page)=>{bookPagesRead.push(page);return ctx.pdf.pages[page-1]};
 response=cited;
 await step();
 assert.deepEqual(bookPagesRead,[1],'Guided book reading only extracts the opening chapter span');
 assert.match(requests.at(-1)[0].content,/Read exactly one chapter/);
 assert(!requests.at(-1).at(-1).content.includes(ctx.pdf.pages[1]));
 assert.equal(elements.aiflowstep.textContent,'Next chapter');
 console.log('PASS: Guided reading starts with the mapped opening, follows the selected pace, and supports scoped book chapters');
})().catch(e=>{console.error(e);process.exitCode=1});
