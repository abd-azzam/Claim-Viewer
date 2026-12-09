const $=id=>document.getElementById(id);
let sources=[],collections=[],recent=[],state=null,selectedSource='',selectedFolder='',selectedStyle='',availableStyles=[];
let basket=[],claimCache=new Map(),ticked=new Set(),pagesTouched=false;
const api=()=>{if(!window.pywebview?.api)throw Error('Library connection is starting. Try Refresh.');return window.pywebview.api};
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
const icon=name=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS('http://www.w3.org/2000/svg','use');svg.classList.add('icon');svg.setAttribute('aria-hidden','true');use.setAttribute('href','#'+name+'-icon');svg.append(use);return svg};

// ---- folders ----
function folderPath(id){const path=[],seen=new Set();while(id&&!seen.has(id)){seen.add(id);const c=collections.find(c=>c.id===id);if(!c)break;path.unshift(c.name);id=c.parent}return path.join(' / ')}
function descendantFolders(id){const set=new Set([id]);let changed=true;while(changed){changed=false;collections.forEach(c=>{if(set.has(c.parent)&&!set.has(c.id)){set.add(c.id);changed=true}})}return set}
function folders(){const box=$('folders');box.replaceChildren();const visited=new Set();
  function row(c,depth){if(visited.has(c.id))return;visited.add(c.id);
    const b=el('button'),label=el('span',null,c.name);b.type='button';b.dataset.folder=c.id;b.dataset.child=String(depth>0);b.style.setProperty('--depth',depth);
    b.setAttribute('aria-current',String(selectedFolder===c.id));b.title=folderPath(c.id)||'All references';b.setAttribute('aria-label',b.title);b.append(icon('folder'),label);
    b.onclick=()=>{selectedFolder=c.id;folders();listSources();if(innerWidth<360)$('folder-picker').open=false};box.append(b);
    collections.filter(x=>x.parent===c.id).forEach(x=>row(x,depth+1))}
  row({id:'',name:'All references'},0);
  collections.filter(c=>!c.parent||!collections.some(p=>p.id===c.parent)).forEach(c=>row(c,0));collections.forEach(c=>row(c,0))}

// ---- sources: search ranks title, author, then what the source says ----
const clean=s=>String(s||'').toLowerCase();
function score(s,tokens){let total=0;const fields=[[clean(s.title),3],[clean(s.author)+' '+clean(s.year),2],[clean(s.essence),1],[(s.collections||[]).map(id=>clean(folderPath(id))).join(' '),1]];
  for(const t of tokens){const hit=fields.reduce((best,[text,w])=>text.includes(t)?Math.max(best,w):best,0);if(!hit)return 0;total+=hit}return total}
const shortName=s=>{const first=String(s.author||'').split(';')[0].trim(),last=first.includes(',')?first.split(',')[0].trim():first.split(' ').pop();return [last||s.title.slice(0,24),s.year].filter(Boolean).join(' ')};
function sourceRow(s,box){const b=el('button','source'),top=el('span','source-top'),title=el('strong',null,s.title);b.type='button';b.dataset.source=s.id;b.setAttribute('role','option');b.setAttribute('aria-selected',String(s.id===selectedSource));
  top.append(title);if(s.claims)top.append(el('small','count',s.claims+(s.claims===1?' claim':' claims')));
  b.append(top);const by=[s.author,s.year].filter(Boolean).join(' · ');if(by)b.append(el('small','by',by));if(s.essence)b.append(el('small','essence',s.essence));
  b.onclick=()=>chooseSource(s.id);box.append(b)}
function listSources(){const query=clean($('search').value).trim(),tokens=query.split(/\s+/).filter(Boolean),ids=selectedFolder?descendantFolders(selectedFolder):null;
  let rows=sources.filter(s=>!ids||(s.collections||[]).some(id=>ids.has(id)));
  if(tokens.length)rows=rows.map(s=>({s,n:score(s,tokens)})).filter(x=>x.n).sort((a,b)=>b.n-a.n||a.s.title.localeCompare(b.s.title)).map(x=>x.s);
  else rows.sort((a,b)=>a.title.localeCompare(b.title));
  const box=$('sources');box.replaceChildren();
  const rec=!tokens.length?recent.map(id=>rows.find(s=>s.id===id)).filter(Boolean):[];
  if(rec.length){box.append(el('p','group','Recently cited'));rec.forEach(s=>sourceRow(s,box));box.append(el('p','group','All references'))}
  rows.filter(s=>!rec.includes(s)).forEach(s=>sourceRow(s,box));  // a recent source is listed once, at the top
  if(!rows.length)box.append(el('p','empty','No matching references'));
  $('folder-name').textContent=folderPath(selectedFolder)||'All references';$('source-count').textContent=String(rows.length);buttons()}

// ---- claims of the chosen source: ticking them fills in the printed pages ----
const claimsOf=async id=>{if(claimCache.has(id))return claimCache.get(id);const r=await api().word_action('claims',JSON.stringify({source:id}));if(!r.ok)throw Error(r.error);claimCache.set(id,r.claims);return r.claims};
function pageText(nums){const sorted=[...new Set(nums)].sort((a,b)=>a-b),out=[];for(let i=0;i<sorted.length;){let j=i;while(sorted[j+1]===sorted[j]+1)j++;out.push(j>i?sorted[i]+'–'+sorted[j]:String(sorted[i]));i=j+1}return out.join(', ')}
async function chooseSource(id){selectedSource=id;ticked=new Set();pagesTouched=false;$('pages').value='';
  $('sources').querySelectorAll('[data-source]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.source===id)));
  const s=sources.find(x=>x.id===id),section=$('claim-picker'),list=$('claims');
  section.hidden=!s||!s.claims;list.replaceChildren();$('pages-note').textContent='';buttons();
  if(!s||!s.claims)return;
  $('claims-hint').textContent='Tick the claims you are citing. Their printed pages fill in below.';
  try{const claims=await claimsOf(id);if(selectedSource!==id)return;renderClaims(claims)}
  catch(e){$('claims-hint').textContent=e.message}}
function renderClaims(claims){const list=$('claims');list.replaceChildren();
  claims.forEach(c=>{const li=el('li'),label=el('label','claim'),box=el('input');box.type='checkbox';box.value=c.id;box.checked=ticked.has(c.id);
    const body=el('span','claim-body'),text=el('span','claim-text',c.gist||c.quote),page=el('small','claim-page',c.known?'p. '+c.page:c.pdf?'PDF '+c.pdf:'');
    if(c.gist)text.title=c.quote;body.append(text,page);label.append(box,body);li.append(label);list.append(li)});
  if(!claims.length)list.append(el('li','empty','This source has no claims yet.'))}
function syncPages(){const claims=claimCache.get(selectedSource)||[],picked=claims.filter(c=>ticked.has(c.id));
  const nums=picked.flatMap(c=>c.nums||[]),unknown=picked.filter(c=>!c.known).length;
  if(!pagesTouched)$('pages').value=pageText(nums);
  $('pages-note').textContent=unknown?(unknown===1?'One ticked claim has':unknown+' ticked claims have')+' no printed page. Set Page offset for this source in the Claim Viewer Library.':'';}

// ---- the citation: one or several sources ----
function entries(){const list=[...basket];if(selectedSource&&!list.some(b=>b.source===selectedSource&&b.pages===$('pages').value.trim()))list.push({source:selectedSource,pages:$('pages').value.trim()});return list}
function drawBasket(){const box=$('basket');box.replaceChildren();
  basket.forEach((b,i)=>{const s=sources.find(x=>x.id===b.source),li=el('li','basket-item'),name=el('span','basket-name',(s?shortName(s):b.source)+(b.pages?', p. '+b.pages:'')),rm=el('button','icon-button');
    rm.type='button';rm.setAttribute('aria-label','Remove '+(s?shortName(s):b.source)+' from this citation');rm.title='Remove';rm.append(icon('close'));rm.onclick=()=>{basket.splice(i,1);drawBasket();buttons()};li.append(name,rm);box.append(li)});
  box.hidden=!basket.length}
function buttons(){const n=entries().length,connected=!!state?.ok;
  $('cite').disabled=!connected||!n;$('cite').textContent=n>1?'Insert citation of '+n+' sources':'Insert citation';
  $('add').disabled=!selectedSource;
  const many=n>1,narrative=$('form-narrative');narrative.disabled=many;if(many&&narrative.checked)document.querySelector('[name=citation-form][value=parenthetical]').checked=true;
  $('apply-style').disabled=!connected||!selectedStyle;$('bibliography').disabled=!connected;$('refresh').disabled=!connected}
function addSource(){if(!selectedSource)return;basket.push({source:selectedSource,pages:$('pages').value.trim()});drawBasket();
  selectedSource='';ticked=new Set();pagesTouched=false;$('pages').value='';$('pages-note').textContent='';$('claim-picker').hidden=true;
  $('sources').querySelectorAll('[data-source]').forEach(b=>b.setAttribute('aria-selected','false'));$('search').focus();buttons();$('status').textContent='Added. Pick the next source.'}

// ---- styles ----
function styleLabel(style){return style.replace(/\.xsl$/i,'')}
function renderStyles(){const query=$('style-search').value.toLowerCase(),box=$('styles');box.replaceChildren();availableStyles.filter(s=>s.toLowerCase().includes(query)).forEach(s=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','option');b.setAttribute('aria-selected',String(s===selectedStyle));b.textContent=styleLabel(s);b.onclick=()=>{selectedStyle=s;$('style-current').textContent=styleLabel(s);$('style-picker').open=false;$('style-picker').querySelector('summary').focus();buttons();renderStyles()};box.append(b)});if(!box.children.length)box.textContent='No matching styles'}
function setStyles(styles,current=''){availableStyles=styles||[];if(availableStyles.includes(current))selectedStyle=current;else if(!availableStyles.includes(selectedStyle))selectedStyle=availableStyles[0]||'';$('style-current').textContent=selectedStyle?styleLabel(selectedStyle):'No Word styles found';renderStyles();buttons()}

// ---- connection and actions ----
async function library(){const data=await api().word_sources(true);
  if(Array.isArray(data)){sources=data;collections=[];recent=[]}else{sources=data.sources;collections=data.collections;recent=data.recent||[];setStyles(data.styles)}
  claimCache=new Map();folders();listSources();if(selectedSource&&!sources.some(s=>s.id===selectedSource))selectedSource=''}
async function connect(){try{const result=await api().word_action('state');if(!result.ok)throw Error(result.error);state=result;$('document').textContent='Citing into '+result.name;setStyles(result.styles,result.style.split(/[\\/]/).pop());$('status').textContent=''}catch(e){state=null;$('document').textContent='Document not connected';$('status').textContent=e.message}finally{buttons()}}
async function refreshLibrary(){
  $('connect').disabled=true;
  try{await library();await connect()}
  catch(e){state=null;$('document').textContent='Document not connected';$('status').textContent=e.message;$('sources').textContent='Could not load your library. Select Refresh to try again.'}
  finally{$('connect').disabled=false;buttons()}
}
async function action(name){const button=$(name==='citation'?'cite':name==='style'?'apply-style':name);button.disabled=true;
  try{if(!state?.ok)throw Error('Save this document, then select Refresh.');
    const items=name==='citation'?entries():[];if(name==='citation'&&!items.length)throw Error('Pick a source first.');
    const r=await api().word_action(name,JSON.stringify({document:state.document,items,style:selectedStyle,form:document.querySelector('[name=citation-form]:checked').value}));
    if(!r.ok)throw Error(r.error);
    if(name==='citation'){const done=items.length;basket=[];drawBasket();selectedSource='';ticked=new Set();pagesTouched=false;$('pages').value='';$('pages-note').textContent='';$('claim-picker').hidden=true;
      try{const d=await api().word_sources(true);recent=d.recent||recent}catch(e){}listSources();$('status').textContent=done>1?'Citation of '+done+' sources inserted':'Citation inserted'}
    else $('status').textContent=name==='style'?'Style applied':'Citations and bibliography updated'}
  catch(e){$('status').textContent=e.message}finally{buttons()}}
window.cvRibbonAction=async name=>{await refreshLibrary();if(name==='choose-style'){$('document-options').open=true;$('style-picker').open=true;$('style-picker').scrollIntoView({block:'nearest'});$('style-search').focus()}else if(state?.ok)await action(name)};
function listKeys(e){if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;const options=[...e.currentTarget.querySelectorAll('[role=option]')];if(!options.length)return;e.preventDefault();const index=options.indexOf(document.activeElement),next=e.key==='Home'?0:e.key==='End'?options.length-1:e.key==='ArrowDown'?Math.min(options.length-1,index+1):Math.max(0,index-1);options[next].focus()}
window.addEventListener('pywebviewready',refreshLibrary);
$('connect').onclick=refreshLibrary;$('search').oninput=listSources;$('sources').onkeydown=listKeys;$('style-search').oninput=renderStyles;$('styles').onkeydown=listKeys;
$('style-picker').onkeydown=e=>{if(e.key==='Escape'){$('style-picker').open=false;$('style-picker').querySelector('summary').focus()}};
$('claims').onchange=e=>{const box=e.target;if(box.type!=='checkbox')return;box.checked?ticked.add(box.value):ticked.delete(box.value);syncPages()};
$('pages').oninput=()=>{pagesTouched=true;buttons()};
$('add').onclick=addSource;$('cite').onclick=()=>action('citation');$('bibliography').onclick=()=>action('bibliography');$('refresh').onclick=()=>action('refresh');$('apply-style').onclick=()=>action('style');
drawBasket();buttons();
if(innerWidth<360)$('folder-picker').open=false;
