const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const elements={},calls=[],memory=new Map();
const ctx={document:{getElementById:id=>elements[id]},sessionStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)},setInterval:()=>0,clearInterval(){},location:{origin:'https://example.test'},Date, t:(a)=>a,escapeHtml:s=>s,render(){},toast(){},window:{BSS_CONFIG:{}}};
vm.createContext(ctx);const run=s=>vm.runInContext(s,ctx);run(fs.readFileSync('site/account.js','utf8'));
function el(id){return elements[id]={textContent:'',disabled:false,value:'',querySelector:()=>({disabled:false})};}
el('authForm');el('authEmail').value='test@example.invalid';el('feedback');el('useGoogle');
ctx.calls=calls;run("db={auth:{signInWithOtp:async a=>(calls.push(a),{}),verifyOtp:async a=>(calls.push(a),{error:true}),signInWithOAuth:async a=>(calls.push(a),{})}}; bindSignin()");
const submit=()=>elements.authForm.onsubmit({preventDefault(){},currentTarget:elements.authForm});
(async()=>{await submit();assert.equal(calls[0].email,'test@example.invalid');el('resendCode');el('changeEmail');el('otp').value='123456';run('bindSignin()');assert.ok(elements.resendCode.disabled);await submit();assert.equal(calls[1].type,'email');assert.match(elements.feedback.textContent,/expired/);ctx.route='login';await elements.useGoogle.onclick();assert.equal(calls[2].provider,'google');console.log('PASS OTP request, verification error, resend cooldown and Google dispatch');})().catch(e=>{console.error(e);process.exit(1)});
