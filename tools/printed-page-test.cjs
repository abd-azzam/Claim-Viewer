// Printed page = PDF page + the reading's offset. The offset comes from Library (typed), else a journal "pages" range.
// An explicit cite_page from the ledger wins; a cite_page that only repeats the PDF page counts as not set.
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const html=fs.readFileSync('C:/Apps/ClaimViewer/template/template.html','utf8').replace(/\r\n/g,'\n');
const from=html.indexOf('function pageOffset('),to=html.indexOf('async function detectOffset(');
const ctx={LIB:{items:{
  typed:{meta:{pageOffset:'-14'}},article:{meta:{type:'article',pages:'345\u2013367'}},book:{meta:{type:'book',pages:'320'}},
  both:{meta:{type:'article',pages:'345-367',pageOffset:'0'}},bad:{meta:{pageOffset:'abc'}}}}};
vm.createContext(ctx);vm.runInContext(html.slice(from,to)+';this.k={pageOffset,printedNum,printedPages,pageLabel}',ctx);
const {pageOffset,printedNum,printedPages,pageLabel}=ctx.k;
assert.equal(printedNum('typed',15),1);  // PDF page 15 is printed page 1
assert.equal(printedNum('typed',3),null);  // front matter has no printed number
assert.equal(printedNum('article',1),345);  // an article PDF starts at its first printed page
assert.equal(pageOffset('book'),0);  // a book's pages field is its length, never a first page
assert.equal(pageOffset('both'),0);  // a typed 0 beats the pages range
assert.equal(pageOffset('bad'),0);assert.equal(pageOffset('missing'),0);
const c=(o)=>({src:'typed',pdf_page:[17],...o});
assert.deepEqual({...printedPages(c({cite_page:'17'}))},{text:'3',pdf:'17',known:true});  // user claim: cite_page repeats the PDF page
assert.equal(printedPages(c({cite_page:'p. 80'})).text,'80');  // the ledger's own page wins
assert.equal(printedPages({src:'book',pdf_page:[12],cite_page:'12'}).known,false);
assert.equal(pageLabel(c({cite_page:'17'})),'p. 3 \u00b7 PDF 17');
assert.equal(pageLabel({src:'book',pdf_page:[12]}),'PDF p.12');
assert.equal(pageLabel({src:'book',pdf_page:[]}),'no page');
assert.equal(printedPages(c({pdf_page:[16,17]})).text,'2, 3');
console.log('printed-page-test ok');
