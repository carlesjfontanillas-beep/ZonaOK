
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
 const next='https://zonaok.github.io';
 assert.equal(publisherKeyFromInput(origin+'/ZonaOK/activate-training-editor.html#'+key,next),key);
 assert.equal(publisherKeyFromInput(next+'/activate-training-editor.html#'+key,origin),key);
 assert.equal(publisherKeyFromInput(next+'/untrusted/activate-training-editor.html#'+key,origin),'');
 assert.equal(publisherKeyFromInput(origin+'/ZonaOK/activate-training-editor.html?redirect=evil#'+key,next),'');
 assert.equal(publisherKeyFromInput(origin+'/ZonaOK/activate-training-editor.html#'+key,'https://different.invalid'),'');
});
test('both public cards keep the three-dot control visible while permissions govern edit',()=>{
 const js=fs.readFileSync(require.resolve('../zonaok-amistosos.js'),'utf8');
 assert.match(js,/const edit=button\('⋯','zok-friendly-edit'\).*?\n edit\.onclick=\(\)=>void eventMenu\('friendly',r\);top\.append\(edit\)/s);
 assert.match(js,/const edit=button\('⋯','zok-training-edit'\).*?edit\.onclick=\(\)=>void eventMenu\('training',r\);\n top\.append\(edit\)/s);
 assert.match(js,/async function eventMenu[\s\S]+if\(canManage\(r,kind\)\)\{void eventEditor/);
});test('temporary admin code only reaches official Worker and accepts an exact public editor credential',async()=>{
 const api=require('../zonaok-amistosos.js'),code='ZOK-'+'C'.repeat(22),token='zd1_'+'B'.repeat(39);
 let requests=0;
 const mock=async (url,options)=>{
  requests++;assert.match(url,/^https:\/\/zonaok-trainings\.carles-j-fontanillas\.workers\.dev\/v1\/admin-device$/);
  assert.deepEqual(JSON.parse(options.body),{action:'redeem',code});assert.equal(options.credentials,'omit');
  assert.equal(options.headers.Authorization,undefined);return {ok:true,json:async()=>({confirmed:true,action:'redeem',role:'admin',token})};
 };
 assert.equal(await api.redeemAdminEditorCode(mock,code,'https://zonaok.github.io'),token);
 await assert.rejects(api.redeemAdminEditorCode(mock,code,'https://unrelated.invalid'));
 assert.equal(requests,1);
});
