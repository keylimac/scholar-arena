// Run with: node tests/password-smoke.cjs
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const code = fs.readFileSync(require('node:path').join(__dirname,'../wwwroot/js/password.js'),'utf8');
let checks = 0;
async function scenario(mode, token, response, input) {
  let onSubmit, called, pageReplaced = false;
  const button = { disabled: false };
  const form = { dataset: {mode}, hidden: false, querySelector:()=>button,
    addEventListener: (evt,handler)=>{ assert.equal(evt,'submit'); onSubmit=handler; } };
  const message={textContent:'',className:''};
  const els={ 'reset-form':form, message, email:{value:input?.email||'student@example.com'},
    password:{value:input?.password||'new-password-123'}, confirm:{value:input?.confirm||'new-password-123'} };
  const context={document:{getElementById:id=>els[id]},
    location:{search:'?token='+token,pathname:'/reset-password.html'},
    history:{replaceState:()=>{pageReplaced=true}},URLSearchParams,
    fetch:async(path,options)=>{called={path,options};return {ok:response.ok,json:async()=>response.body}}};
  vm.runInNewContext(code,context);
  if(!button.disabled){await onSubmit({preventDefault(){}})}
  return {button,form,message,called,pageReplaced};
}
(async()=>{
  const f=await scenario('forgot','',{ok:true,body:{message:'If an account exists, a link will be sent.'}});
  assert.equal(f.called.path,'/api/auth/forgot-password');checks++;
  assert.equal(JSON.parse(f.called.options.body).email,'student@example.com');checks++;
  assert.match(f.message.className,/ok/);checks++;
  const token='a'.repeat(64);
  const r=await scenario('reset',token,{ok:true,body:{ok:true}});
  assert.equal(r.called.path,'/api/auth/reset-password');checks++;
  assert.equal(JSON.parse(r.called.options.body).token,token);checks++;
  assert.equal(r.form.hidden,true);checks++;
  assert.equal(r.pageReplaced,true);checks++;
  const bad=await scenario('reset','bad',{ok:true,body:{ok:true}});
  assert.equal(bad.button.disabled,true);checks++;
  assert.equal(bad.called,undefined);checks++;
  const mismatch=await scenario('reset',token,{ok:true,body:{ok:true}}, {password:'hello12345',confirm:'different'});
  assert.equal(mismatch.called,undefined);checks++;
  assert.match(mismatch.message.textContent,/do not match/);checks++;
  const offline=await scenario('forgot','',{ok:false,body:{error:'Email provider not configured'}});
  assert.match(offline.message.textContent,/not configured/);checks++;
  console.log('PASS '+checks+' password-reset frontend checks');
})().catch(e=>{console.error(e);process.exitCode=1});
