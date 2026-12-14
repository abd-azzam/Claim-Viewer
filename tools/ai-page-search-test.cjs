// What a question sends: a named section, or a page the reader has been asked about.
const fs=require("fs"),path=require("path"),assert=require("assert");
const html=fs.readFileSync(path.join(__dirname,"..","template","template.html"),"utf8").replace(/\r\n/g,"\n");
const code=html.slice(html.indexOf("const aiRanges="),html.indexOf("const aiScope="));
const nk=s=>s.toLowerCase().replace(/[^a-z0-9]/g,"");
let lines=[];
const {aiRanges,aiPageWords,aiPageRewrite,aiSectionName,aiSectionSpan,aiWantsWalk,aiCoverage,aiCoverageLine,aiEdge,aiFlow,aiDiagrams,aiDraftText}=new Function("nk","aiBookmarkPage","aiPageText",
  code+"return {aiRanges,aiPageWords,aiPageRewrite,aiSectionName,aiSectionSpan,aiWantsWalk,aiCoverage,aiCoverageLine,aiEdge,aiFlow,aiDiagrams,aiDraftText};")(nk,async(d,item)=>item.page,async(d,n)=>lines[n-1]||"");

assert.strictEqual(aiRanges([1,11,12,13,20]),"1, 11–13, 20");

// "page N" is ambiguous; "PDF page N" and the viewer's passage button are not
const hit=aiPageWords("Explain page 77 to me");
assert(hit&&hit.first===77&&!hit.printed);
assert.strictEqual(aiPageRewrite("Explain page 77 to me",hit),"Explain PDF page 77 to me");
assert.strictEqual(aiPageRewrite("Explain page 77 to me",hit,12),"Explain PDF page 89 (printed page 77) to me");
const range=aiPageWords("read pp. 77-80");
assert.strictEqual(aiPageRewrite("read pp. 77-80",range,12),"read PDF pages 89–92 (printed pages 77–80)");
const printed=aiPageWords("read printed page 77");
assert(printed.printed);assert.strictEqual(aiPageRewrite("read printed page 77",printed,12),"read PDF page 89 (printed page 77)");
for(const done of ["Map PDF pages 3–5 and pause.","Explain PDF page 89 (printed page 77)",'Explain this passage from page 4:\n\n“x”',"how many pages?"])
  assert.strictEqual(aiPageWords(done),null,done);

// only explicit section wording names a section
assert.strictEqual(aiSectionName("Summarize section 3.1"),"3.1");
assert.strictEqual(aiSectionName("explain the section on defining causality"),"defining causality");
assert.strictEqual(aiSectionName("Read the running example section"),"running example");
assert.strictEqual(aiSectionName("summarize the conclusion"),"conclusion");
for(const none of ["What does this section argue?","What is the conclusion about trade?","Which section covers data?"])
  assert.strictEqual(aiSectionName(none),null,none);

// a full walkthrough: asked for by a reading verb, and checked sentence by sentence
const asked="Explain Political Settlements: Two Levels of Analysis section from PDF pages 20–24";
assert(aiWantsWalk(asked)&&aiWantsWalk("Can you explain pages 20-24?"));
for(const no of ["Summarize section 3.1","Explain why rents matter on page 5","What is on PDF page 27?",'Explain this passage from page 2: x'])assert(!aiWantsWalk(no),no);
assert.strictEqual(aiSectionName("Explain Political Settlements: Two Levels of Analysis section"),"Political Settlements: Two Levels of Analysis");
const book=["Old section ends with these five words here. The first sentence of this section counts. The second sentence is skipped by the answer. The third sentence is cited in this answer."];
const answer='A [p.1: "first sentence of this section"] B [p.1: "third sentence is cited in this"]';
assert.strictEqual(aiCoverageLine(aiCoverage(book,[1],answer)),"Cited 2 of 4 sentences. Not cited: p.1 s.1, 3.");
assert.strictEqual(aiCoverageLine(aiCoverage(book,[1],answer,true)),"Cited 2 of 3 sentences. Not cited: p.1 s.3.");

// diagrams: boxes in the order of the argument, each backed by its quote on the cited page
const source=["Powerful groups resist enforcement of the rule. Resistance raises enforcement costs. Partial enforcement follows. Conflict imposes transition costs on parties."];
const box=(name,quote)=>name+' [p.1: "'+quote+'"]';
const resist=box("Powerful groups resist enforcement","Powerful groups resist enforcement of the rule");
const costs=box("Enforcement costs rise","Resistance raises enforcement costs");
const partial=box("((Partial enforcement))","Partial enforcement follows");
const conflict=box("Conflict imposes transition costs","Conflict imposes transition costs on parties");
const invented=box("Economic growth collapses","Resistance raises enforcement costs");
const block=list=>["Text.","```diagram",...list,"```","More."].join("\n");
assert.strictEqual(aiDiagrams(block([resist,costs,partial]),source),block([resist,costs,partial]));
const across=["```diagram across",resist,costs,"```"].join("\n");
assert.strictEqual(aiDiagrams(across,source),across,"a left-to-right flow keeps its direction");
assert.strictEqual(aiDiagrams(block([resist,invented,partial]),source),"Text.\nMore.","one unproven box drops the flow, never joins its neighbours");
assert.strictEqual(aiDiagrams(block([resist]),source),"Text.\nMore.","one box is not a flow");
assert.strictEqual(aiDiagrams("Text.\n```diagram\n"+resist+"\nMore prose.",source),"Text.\nMore prose.","an unclosed block is dropped");
const rows=aiFlow([resist,"<->",costs,partial+" | "+conflict]);
assert.deepStrictEqual(rows.map(r=>[r.link,r.boxes.length]),[["",1],["↕",1],["↓",2]]);
assert(rows[2].boxes[0].round&&rows[2].boxes[0].name==="Partial enforcement");
assert.strictEqual(aiFlow([resist,costs,"<->"]),null,"a loop arrow needs a box after it");
assert.strictEqual(aiFlow(['A -> B : causes [p.1: "x"]','B -> C [p.1: "y"]']),null,"the old link format is not a flow");
assert(aiEdge('A -> B : causes [p.1: "x"]'),"but saved chats can still draw it");
// the draft shown while writing hides what is unchecked or unfinished
assert.strictEqual(aiDraftText('## Why\nOrder matters [p.20: "order"].\n```diagram\nA box [p.1: "x"]'),"## Why\nOrder matters .");
assert.strictEqual(aiDraftText("Power lasts [p.2: \"half a quo"),"Power lasts");
assert.strictEqual(aiDraftText("Done.\n[[close-reading:synthesis-ready]]\nMore [p"),"Done.\n\nMore");
// the citation checker keeps the block whole
const part=(from,to)=>html.slice(html.indexOf(from),html.indexOf(to));
const {aiTrace}=new Function("nk","aiEdge","aiDiagrams",part("const aiTableRule=","const aiCite=")+part("const aiTrace=","window.__aiTrace=")+"return {aiTrace};")(nk,aiEdge,aiDiagrams);

(async()=>{
  const cited='Groups push back [p.1: "Powerful groups resist enforcement of the rule"].';
  const checked=await aiTrace("## Heading\n\n"+["```diagram",resist,costs,"```"].join("\n")+"\n\n"+cited,{pages:source,k:source.map(nk),text:"[p.1] "+source[0],scope:null,lbl:{}},false,"m",0);
  assert(checked.includes(["```diagram",resist,costs,"```"].join("\n"))&&checked.startsWith("## Heading"),checked);
  const item=(title,page,items=[])=>({title,page,items});
  const doc={numPages:40,getOutline:async()=>[item("1 Start",1),item("3 Causality",20,[item("3.1 Defining Causality",21),item("3.2 Clarifying",26)]),item("4 Conclusion",33)]};
  assert.deepStrictEqual(await aiSectionSpan(doc,"3.1"),{first:21,last:26});
  assert.deepStrictEqual(await aiSectionSpan(doc,"defining causality"),{first:21,last:26});
  assert.deepStrictEqual(await aiSectionSpan(doc,"3"),{first:20,last:33});
  assert.deepStrictEqual(await aiSectionSpan(doc,"conclusion"),{first:33,last:40},"the last bookmark runs to the end");
  const bare={numPages:10,getOutline:async()=>null};
  lines=["Contents\n3.1 Defining Causality","intro","3.1 Defining Causality\ntext","more","3.2 Clarifying Causality\ntext"];
  assert.deepStrictEqual(await aiSectionSpan(bare,"3.1"),{first:3,last:5});
  assert.deepStrictEqual(await aiSectionSpan(bare,"defining causality"),{first:3,last:8,guessed:true});
  assert.strictEqual(await aiSectionSpan(bare,"nothing here"),null);
  console.log("ai-page-search-test ok");
})().catch(e=>{console.error(e.message);process.exit(1)});
