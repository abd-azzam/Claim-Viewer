// Sub-roles: a claim keeps "role::name"; the Roles graph draws one band per used sub-role under its role,
// listing only the readings and claims that carry it. A sub-role whose role is not ticked must not draw.
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const html=fs.readFileSync('C:/Apps/ClaimViewer/template/template.html','utf8').replace(/\r\n/g,'\n');
const grab=(from,to)=>html.slice(html.indexOf(from),html.indexOf(to,html.indexOf(from)));
const code=grab('const SUBSEP=','let SUBSEL')+grab('function roleGraph(','function layerGraph(');
const ctx={ROLE:()=>({M:'Method',F:'Finding'}),esc:s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'),
  DATA:{sources:[{id:'a',title:'Alpha 2019'},{id:'b',title:'Beta 2020'}]},LIB:{items:{a:{meta:{essence:'Alpha says X'}}}}};
vm.createContext(ctx);vm.runInContext(code,ctx);
const rows=[{src:'a',id:'1',role:['M'],subrole:['M::Social desirability bias']},{src:'b',id:'2',role:['M'],subrole:['M::Social desirability bias','M::Sampling frame']},
  {src:'b',id:'3',role:['F'],subrole:['M::Social desirability bias']}];  // claim 3: sub-role of a role it does not carry
const svg=ctx.roleGraph(rows),out=[];
for(const m of svg.matchAll(/<g class="(tnode|snode)[^"]*"(?: data-role="(\w+)"(?: data-sub="([^"]+)")?| data-src="(\w+)" data-ids="([^"]*)")/g)){
  if(m[1]==='tnode')out.push({band:m[2]+(m[3]?'>'+m[3]:''),pills:[]});else out.at(-1).pills.push(m[5])}
assert.deepEqual(out.map(b=>b.band),['M','M>Social desirability bias','M>Sampling frame','F']);  // a sub-band sits right under its role
assert.deepEqual(out[1].pills,['1','2']);  // each reading's claims that carry it
assert.deepEqual(out[2].pills,['2']);
assert.deepEqual(out[3].pills,['3']);  // claim 3 names a sub-role of M but is not an M claim, so it never joins an M band
console.log('subrole-graph-test ok');
