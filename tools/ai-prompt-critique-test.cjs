// Ask AI adds a critique only when the user asks: the Synthesize and critique step, or a question that says so.
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const html=fs.readFileSync('C:/Apps/ClaimViewer/template/template.html','utf8').replace(/\r\n/g,'\n');
const from=html.indexOf('const aiFlowPrompt=');
const src=html.slice(from,html.indexOf('\n};',from)+3);
const ctx={};vm.createContext(ctx);vm.runInContext(src+';this.p=aiFlowPrompt',ctx);
const ask=(action,pace='section')=>ctx.p({action,pace},'paper',null);
const wantsCritique=t=>/synthesize and critique|assess design and inference|interpretations, and critique/i.test(t);
for(const a of ['map','first','next','full','question'])assert.ok(!wantsCritique(ask(a)),a+' must not ask for a critique');
assert.match(ask('synthesis'),/synthesize and critique/i);  // the step the user presses
assert.match(ask('full'),/Add no critique section/);
for(const a of ['map','first','next','synthesis','full','question'])assert.match(ask(a),/do not start sentences with tags/);  // no label-per-sentence answers
assert.doesNotMatch(html,/Label author claims/);
console.log('ai-prompt-critique-test ok');
