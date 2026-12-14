
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {publisherKeyFromInput}=require('../zonaok-amistosos.js');
const origin='https://carlesjfontanillas-beep.github.io', key='A'.repeat(43);
test('shared activation accepts the private ZonaOK link without visiting or trusting other sites',()=>{
 assert.equal(publisherKeyFromInput(origin+'/ZonaOK/activate-training-editor.html#'+key,origin),key);
 assert.equal(publisherKeyFromInput('https://different.invalid/activate-training-editor.html#'+key,origin),'');
 assert.equal(publisherKeyFromInput(origin+'/ZonaOK/#'+key,origin),'');
 assert.equal(publisherKeyFromInput('  '+key+'  ',origin),key);
});
test('both public cards keep the three-dot control visible while permissions govern edit',()=>{
 const js=fs.readFileSync(require.resolve('../zonaok-amistosos.js'),'utf8');
 assert.match(js,/const edit=button\('⋯','zok-friendly-edit'\).*?\n edit\.onclick=\(\)=>void eventMenu\('friendly',r\);top\.append\(edit\)/s);
 assert.match(js,/const edit=button\('⋯','zok-training-edit'\).*?edit\.onclick=\(\)=>void eventMenu\('training',r\);\n top\.append\(edit\)/s);
 assert.match(js,/async function eventMenu[\s\S]+if\(canManage\(r,kind\)\)\{void eventEditor/);
});