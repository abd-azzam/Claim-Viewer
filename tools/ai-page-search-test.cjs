// What a question sends: matching pages, a named section, or a page the reader has been asked about.
const fs=require("fs"),path=require("path"),assert=require("assert");
const html=fs.readFileSync(path.join(__dirname,"..","template","template.html"),"utf8").replace(/\r\n/g,"\n");
const code=html.slice(html.indexOf("const AI_STOP="),html.indexOf("const aiScope="));
const nk=s=>s.toLowerCase().replace(/[^a-z0-9]/g,"");
let lines=[];
const {aiPick,aiRanges,aiPageWords,aiPageRewrite,aiSectionName,aiSectionSpan,aiWantsWalk,aiCoverage,aiCoverageLine}=new Function("nk","aiBookmarkPage","aiPageText",
  code+"return {aiPick,aiRanges,aiPageWords,aiPageRewrite,aiSectionName,aiSectionSpan,aiWantsWalk,aiCoverage,aiCoverageLine};")(nk,async(d,item)=>item.page,async(d,n)=>lines[n-1]||"");

const pages=Array.from({length:20},()=>"general words about the study ".repeat(100));
pages[11]+=" remittances reduce poverty among households";
const got=aiPick(pages,"Do remittances reduce poverty?",13000);
assert(got.includes(12)&&got.includes(1)&&got.includes(11)&&got.includes(13),"match, neighbours and page 1: "+got);
assert(got.reduce((a,p)=>a+pages[p-1].length,0)<=13000,"budget held");
assert.strictEqual(aiPick(pages,"Summarize the paper"),null,"broad question sends everything");
assert.strictEqual(aiPick(pages,"What are the main findings?"),null);
assert.strictEqual(aiPick(pages,"Apa hasilnya?"),null,"no match sends everything");
assert.strictEqual(aiPick(pages,"Do remittances reduce poverty? Use the whole PDF"),null,"the escape the status line offers");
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

(async()=>{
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
