const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const path=require('path'),root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'template/template.html'),'utf8');
class Target{
 constructor(){this.handlers={};this.scrollLeft=100;this.scrollTop=100;this.classList={add(){},remove(){}};this.captures=0}
 addEventListener(k,f){(this.handlers[k]??=[]).push(f)}
 fire(k,props={}){const e={button:0,buttons:1,pointerId:7,clientX:0,clientY:0,target:{closest:()=>null},preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true},...props};(this.handlers[k]||[]).forEach(f=>f(e));return e}
 setPointerCapture(){this.captures++}releasePointerCapture(){this.captures--}
}
const document=new Target,window=new Target,ctx=vm.createContext({document,window,Math});
vm.runInContext(html.slice(html.indexOf('const panInit=el=>'),html.indexOf('panInit($("gout"))'))+'\nthis.initPan=panInit;',ctx);
let checks=0;
for(const [button,buttons] of [[0,1],[1,4],[2,2]]){
 const el=new Target;ctx.initPan(el);el.fire('pointerdown',{button,buttons});el.fire('pointermove',{buttons,clientX:20});assert.equal(el.scrollLeft,80);
 el.fire('pointerup',{button,buttons:0});el.fire('pointermove',{buttons:0,clientX:90});assert.equal(el.scrollLeft,80);assert.equal(el.captures,0);checks++;
}
for(const stop of ['missing-button','outside-release','cancel','lost-capture','blur']){
 const el=new Target;ctx.initPan(el);el.fire('pointerdown',{button:2,buttons:2});el.fire('pointermove',{buttons:2,clientX:20});
 if(stop==='missing-button')el.fire('pointermove',{buttons:0,clientX:25});
 if(stop==='outside-release')document.fire('pointerup',{buttons:0});
 if(stop==='cancel')el.fire('pointercancel');if(stop==='lost-capture')el.fire('lostpointercapture');if(stop==='blur')window.fire('blur');
 el.fire('pointermove',{buttons:2,clientX:90});assert.equal(el.scrollLeft,80,stop);assert.equal(el.captures,0);checks++;
}
const el=new Target;ctx.initPan(el);el.fire('pointerdown',{target:{closest:()=>({})}});assert.equal(el.captures,0);checks++;
assert.equal(el.fire('mousedown',{button:1}).prevented,true);checks++;
let opened,scrolled=0;ctx.zkNote=id=>({id});ctx.show=(...args)=>opened=args;document.querySelectorAll=()=>[{dataset:{zk:'chosen'},scrollIntoView(){scrolled++}}];
const js=fs.readFileSync(path.join(root,'lib/workspace.js'),'utf8');vm.runInContext(js.slice(0,js.indexOf('function ideaMapSVG')),ctx);ctx.openIdeaNote('chosen');assert.deepEqual(opened,['notes','chosen']);assert.equal(scrolled,1);checks++;

const bulk=html.slice(html.indexOf('async function clearWorkspace('),html.indexOf('const doDelete='));
const claim={id:'saved',quote:'Evidence',links:[{to:'other'}]};
const own={id:'custom',links:[{to:'other'}]},hidden={id:'hidden',links:[{to:'other'}]};
const note={title:'Note',links:[{to:'child'}],claims:['saved']};
const files={'cv:zkpos':'{}','cv:idea-pos:sections:question:nested':'{}','cv:idea-pos:claims:question:nested':'{}','cv:hl':'{}'};
let confirmed=false,redraws=0,undo=[];
const state=vm.createContext({
  nask:async()=>confirmed,zkFlush(){},ZK:{notes:{note},order:['note']},zkSel:'note',zkPick:{},
  pushUndo(){undo.push(JSON.stringify(state.ZK))},zkSave(){},saveED(){},refresh(){redraws++},toast(){},
  store:{del:key=>delete files[key]},FS:files,localStorage:{},all:[claim,own],ED:{a:[own,hidden],m:{}},kc:c=>c.id,
  document:{addEventListener(){},body:{classList:{remove(){}}}},$:()=>({replaceChildren(){}})
});
vm.runInContext(bulk,state);
(async()=>{
  await state.clearWorkspace('notes');
  assert.equal(redraws,0,'Cancel leaves all data alone');
  assert.equal(note.links.length,1);
  confirmed=true;
  await state.clearWorkspace('note-links');
  assert.deepEqual(note.claims,['saved']);
  assert.equal(note.links.length,0);
  assert.equal(claim.links.length,1);
  assert(Object.hasOwn(files,'cv:idea-pos:claims:question:nested'));
  assert(!Object.hasOwn(files,'cv:idea-pos:sections:question:nested'));
  await state.clearWorkspace('all-graphs');
  assert.equal(claim.quote,'Evidence');
  assert.equal(claim.links.length+own.links.length+hidden.links.length,0);
  assert.equal(state.ED.m.saved.links.length,0);
  assert.deepEqual(Object.keys(files),['cv:hl']);
  await state.clearWorkspace('notes');
  assert.equal(Object.keys(state.ZK.notes).length,0);
  assert.equal(state.ZK.order.length,0);
  assert.equal(JSON.parse(undo.at(-1)).notes.note.title,'Note');
  assert.equal(redraws,3);
  console.log(`${checks} graph interaction checks and bulk-clear tests passed.`);
})().catch(error=>{console.error(error);process.exitCode=1});
