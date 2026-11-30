let db, currentUser, isAdmin = false;
let authGeneration = 0, viewGeneration = 0, returningToOrder = false, pendingId, attachment;
const $ = (id) => document.getElementById(id);
const statuses = {
  received:['Received','प्राप्त हुआ'], review:['Under review','जाँच जारी है'],
  preparing:['Preparing document','दस्तावेज़ तैयार हो रहा है'], ready:['Ready for pickup','स्वयं लेने के लिए तैयार'],
  dispatched:['Dispatched','कूरियर से भेजा गया'], delivered:['Delivered','वितरित'], declined:['Declined','अस्वीकृत']
};
const statusText = s => t(...statuses[s]);
const methodText = m => m === 'pickup' ? t('Pickup','स्वयं लें') : t('Courier','कूरियर');
const safe = v => escapeHtml(v);
const verb = v => `<span data-verbatim>${safe(v)}</span>`;
const panel = html => `<section class="work-area"><div class="wrap"><div class="panel center-card">${html}</div></div></section>`;
const available = () => Boolean(window.BSS_CONFIG?.url && window.BSS_CONFIG?.key);
const offline = () => t('Account service is awaiting connection.','खाता सेवा का कनेक्शन अभी बाकी है।');
const genericError = () => t('Could not complete this action. Check your connection and try again.','कार्य पूरा नहीं हुआ। कनेक्शन जाँचकर पुनः प्रयास करें।');
const dateLabel = v => new Intl.DateTimeFormat(lang === 'hi'?'hi-IN':'en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(v));
function feedback(text){ const target=$('feedback'); if(target) target.textContent=text; else toast(text); }
async function initAccount(){
  if (!available()) return;
  try {
    const {createClient} = await import('https://esm.sh/@supabase/supabase-js@2.49.8');
    db=createClient(window.BSS_CONFIG.url,window.BSS_CONFIG.key);
    db.auth.onAuthStateChange((event,session)=>{

      const next=session?.user || null;
      if (currentUser?.id===next?.id && !['INITIAL_SESSION','PASSWORD_RECOVERY','SIGNED_OUT'].includes(event)) return;
      const generation=++authGeneration;
      if(currentUser && currentUser.id!==next?.id) clearDraft();
      currentUser=next; isAdmin=false;

      setTimeout(async()=>{
        if(next){
          const result=await db.rpc('bss_is_admin');
          if(generation!==authGeneration) return;
          isAdmin=result.data===true;
        }
        if(generation!==authGeneration) return;
        if(currentUser && returningToOrder ){returningToOrder=false;go('order');}
        else if(currentUser && sessionStorage.getItem('kanina-return')){const dest=sessionStorage.getItem('kanina-return');sessionStorage.removeItem('kanina-return');go(dest==='admin'?'admin':'login');}
        else render();
      },0);
    });
  }catch{feedback(genericError());}
}
function accountPage(){
  const staff=route==='admin';
  if(currentUser ){
    if(staff && !isAdmin) return panel(`<h2>${t('Administrator access required','प्रशासक की अनुमति आवश्यक है')}</h2><button data-route="login" class="btn btn-light">${t('My account','मेरा खाता')}</button> <button id="logout" class="btn btn-dark">${t('Sign out','लॉग आउट')}</button>`);
    return dashboard(staff);
  }
  const heading=staff?t('Vendor sign in','विक्रेता लॉगिन'):t('Sign in to your account','अपने खाते में लॉगिन करें');
  return header(heading,t('Use an email code or Google to access your orders.','अपने आवेदन देखने के लिए ईमेल कोड या गूगल का उपयोग करें।'),t('ACCOUNT','खाता'))+
    panel(`<form id="authForm"><div class="field"><label for="authEmail">${t('Email address','ईमेल पता')}</label><input type="email" id="authEmail" autocomplete="email" required value="${safe(otpEmail)}" ${otpEmail?'readonly':''}></div>
    ${otpEmail?`<div class="field"><label for="otp">${t('One-time email code','ईमेल पर मिला एक बार का कोड')}</label><input id="otp" inputmode="numeric" pattern="[0-9]{6,10}" autocomplete="one-time-code" required></div>`:''}
    <button class="btn btn-dark">${otpEmail?t('Verify code','कोड सत्यापित करें'):t('Send code','कोड भेजें')}</button></form>
    ${otpEmail?`<div class="form-actions"><button id="resendCode" class="btn btn-light"></button><button id="changeEmail" class="btn btn-light">${t('Change email','ईमेल बदलें')}</button></div>`:''}
    <button class="btn btn-light" id="useGoogle">${t('Continue with Google','गूगल से जारी रखें')}</button><p id="feedback" role="status"></p>`);
}
let otpEmail='', cooldownTimer;
function bindSignin(){
  clearInterval(cooldownTimer);
  if(!$('authForm'))return;
  const nextSend=()=>Number(sessionStorage.getItem('kanina-next-code')||0);
  function refresh(){
    if(!$('resendCode'))return;
    const left=Math.max(0,Math.ceil((nextSend()-Date.now())/1000));
    $('resendCode').disabled=left>0;
    $('resendCode').textContent=left?t('Resend in ','पुनः भेजें · ')+left+t(' seconds',' सेकंड'):t('Resend code','कोड फिर भेजें');
  }
  async function send(email){
    if(Date.now()<nextSend()){feedback(t('Please wait a minute before requesting another code.','नया कोड माँगने से पहले एक मिनट प्रतीक्षा करें।'));return;}
    sessionStorage.setItem('kanina-next-code',String(Date.now()+60000));
    const {error}=await db.auth.signInWithOtp({email,options:{shouldCreateUser:true}});
    if(error && error.status!==422){feedback(t('Code request unavailable. Wait a minute and try again.','कोड अभी उपलब्ध नहीं है। एक मिनट बाद फिर प्रयास करें।'));return;}
    otpEmail=email;render();
    feedback(t('Check your inbox for the latest code. Use it before it expires.','नया कोड अपने ईमेल में देखें और समय सीमा से पहले भरें।'));
  }
  $('authForm').onsubmit=async e=>{
    e.preventDefault();if(!db){feedback(genericError());return;}
    const button=e.currentTarget.querySelector('button');button.disabled=true;
    try {
      if(!otpEmail) await send($('authEmail').value.trim());
      else {const result=await db.auth.verifyOtp({email:otpEmail,token:$('otp').value.trim(),type:'email'});
        if(result.error)feedback(t('Invalid or expired code. Try again or request a new one.','कोड गलत है या उसकी अवधि समाप्त हो गई। पुनः प्रयास करें या नया कोड माँगें।'));
        else otpEmail='';
      }
    }catch{feedback(genericError());}finally{button.disabled=false;}
  };
  if($('resendCode')){
    refresh();cooldownTimer=setInterval(refresh,1000);
    $('resendCode').onclick=()=>send(otpEmail).catch(()=>feedback(genericError()));
    $('changeEmail').onclick=()=>{otpEmail='';render();};
  }
  $('useGoogle').onclick=async()=>{
    if(!db){feedback(genericError());return;}
    sessionStorage.setItem('kanina-return',route==='admin'?'admin':'login');
    try {const {error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/'}});
      if(error)feedback(genericError());
    }catch{feedback(genericError());}
  };
}
function dashboard(staff){
  const title=staff?t('Order and delivery desk','आवेदन और वितरण केंद्र'):t('My requests','मेरे आवेदन');
  return header(title,staff?t('Review requests, prepare documents and arrange delivery.','आवेदन जाँचें, दस्तावेज़ तैयार करें और वितरण की व्यवस्था करें।'):t('Open a request to see its details and delivery history.','विवरण और वितरण का इतिहास देखने के लिए आवेदन खोलें।'),t('ACCOUNT','खाता'))+
  `<section class="work-area"><div class="wrap"><div class="panel"><div class="panel-heading"><strong>${verb(currentUser.email)}</strong><button id="logout" class="btn btn-light">${t('Sign out','लॉग आउट')}</button></div>
  ${isAdmin&&!staff?`<button class="btn btn-dark" data-route="admin">${t('Open admin panel','प्रशासक पैनल खोलें')}</button>`:''}
  ${!staff?`<button class="btn btn-dark" data-route="order">${t('New request','नया आवेदन')}</button>`:''}
  <form id="historySearch" class="field"><label for="historyQuery">${t('Search by reference, purpose, status or date (YYYY-MM-DD)','आवेदन संख्या, उद्देश्य, स्थिति या तारीख (वर्ष-माह-दिन) से खोजें')}</label><input type="search" id="historyQuery" maxlength="100"><button class="btn btn-light">${t('Search history','इतिहास खोजें')}</button></form><div id="orderList" aria-live="polite"></div><button id="more" class="btn btn-light" hidden>${t('Load more','और देखें')}</button><div id="feedback" role="status"></div></div></div></section>`;
}
async function loadList(staff){
  const generation=viewGeneration, target=$('orderList'), more=$('more');let offset=0, search='', revision=0;
  async function fetchPage(){
    more.disabled=true;
    const version=revision;
    const {data,error}=await db.rpc('kanina_history',{p_query:search,p_skip:offset,p_staff:staff});
    if(generation!==viewGeneration||version!==revision)return;
    more.disabled=false;
    if(error){feedback(genericError()); more.hidden=false;return;}
    if(!offset&&!data.length)target.textContent=t('No requests yet.','अभी कोई आवेदन नहीं है।');
    for(const o of data) target.insertAdjacentHTML('beforeend',`<button class="order-row" data-open="${o.id}"><strong>${verb(o.name)} · ${rupees(o.amount)}</strong><span>${statusText(o.status)} · ${methodText(o.method)}</span><small>${dateLabel(o.created_at)} · ${o.id}</small></button>`);
    offset+=data.length;more.hidden=data.length<25;
  }
  $('historySearch').onsubmit=e=>{e.preventDefault();revision++;offset=0;search=$('historyQuery').value.trim();target.textContent='';fetchPage();};
  more.onclick=fetchPage;await fetchPage();
}
function trackPage(){
  return header(t('Track a request','आवेदन की स्थिति देखें'),t('Use your account to view delivery updates.','वितरण की जानकारी देखने के लिए अपने खाते का उपयोग करें।'),t('TRACKING','स्थिति'))+
  (currentUser?panel(`<form id="lookup"><div class="field"><label for="ref">${t('Order reference','आवेदन संख्या')}</label><input id="ref" required maxlength="36" placeholder="${t('Enter the full reference','पूरी आवेदन संख्या लिखें')}"></div><button class="btn btn-dark">${t('Find request','आवेदन खोजें')}</button></form><div id="feedback" role="status"></div>`):panel(`<button class="btn btn-dark" data-route="login">${t('Sign in to track','स्थिति देखने के लिए लॉगिन करें')}</button>`));
}
const uuidPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const nextStates=o=>({received:['review','declined'],review:['preparing','declined'],preparing:[o.method==='pickup'?'ready':'dispatched'],ready:['delivered'],dispatched:['delivered']}[o.status]||[]);
async function loadDetail(id){
  const generation=viewGeneration;
  if(!currentUser||!uuidPattern.test(id)){feedback(t('Sign in to view this request.','आवेदन देखने के लिए लॉगिन करें।'));return;}
  const [{data:o,error},{data:events,error:historyError}]=await Promise.all([db.from('bss_orders').select('*').eq('id',id).maybeSingle(),db.from('bss_updates').select('status,note,created_at').eq('order_id',id).order('id')]);
  if(generation!==viewGeneration)return;
  if(error||historyError){feedback(genericError());return;}
  if(!o){feedback(t('Request not found in this account.','इस खाते में आवेदन नहीं मिला।'));return;}
  const fields=[[t('Reference','आवेदन संख्या'),o.id],[t('Applicant','आवेदक'),o.name],[t('Mobile','मोबाइल'),o.mobile],[t('Email','ईमेल'),o.email],[t('Address','पता'),[o.address,o.district,translated(o.state),o.pin].join(', ')],[t('Purpose','उद्देश्य'),translated(o.purpose)],[t('First party','प्रथम पक्ष'),o.first_party],[t('Second party','द्वितीय पक्ष'),o.second_party],[t('Instructions','निर्देश'),o.instructions],[t('Stamp value','स्टाम्प का मूल्य'),rupees(o.amount)],[t('Delivery method','प्राप्त करने का तरीका'),methodText(o.method)]];
  const transitions=nextStates(o);
  $('details').innerHTML=`<h2>${statusText(o.status)}</h2><div class="review-grid">${fields.filter(([,v])=>v).map(([k,v])=>`<div><small>${k}</small><strong>${verb(v)}</strong></div>`).join('')}</div>
  <h3>${t('Order history','आवेदन का इतिहास')}</h3><div class="timeline">${[{status:'received',created_at:o.created_at,note:''},...events].map(e=>`<p><strong>${statusText(e.status)}</strong> · ${dateLabel(e.created_at)}<br>${verb(e.note)}</p>`).join('')}</div>
  <section id="issuedDocument"></section><div id="documentControls"></div>
  ${isAdmin&&transitions.length?`<form id="advance"><div class="field"><label for="newStatus">${t('Next status','अगली स्थिति')}</label><select id="newStatus">${transitions.map(s=>`<option value="${s}">${statusText(s)}</option>`).join('')}</select></div><div class="field"><label for="deliveryNote">${t('Customer update','ग्राहक के लिए जानकारी')}</label><textarea id="deliveryNote" maxlength="1000" placeholder="${t('For pickup, enter the location and hours. For dispatch, enter the courier and tracking number. For a declined request, explain why.','स्वयं लेने के लिए पता और समय लिखें। कूरियर के लिए कंपनी और ट्रैकिंग नंबर दें। अस्वीकृति का कारण बताएँ।')}"></textarea></div><button class="btn btn-dark">${t('Save update','जानकारी सहेजें')}</button></form>`:''}`;
  if($('advance')) $('advance').onsubmit=async e=>{
    e.preventDefault();const btn=e.submitter||e.currentTarget.querySelector('button'), stage=$('newStatus').value,note=$('deliveryNote').value.trim();
    if(['dispatched','declined','ready'].includes(stage)&&!note){feedback(t('Enter the delivery details or reason first.','पहले वितरण विवरण या कारण भरें।'));return;}
    btn.disabled=true;const res=await db.rpc('bss_advance',{p_id:id,p_expected:o.status,p_status:stage,p_note:note});
    if(generation!==viewGeneration)return;
    if(res.error){btn.disabled=false;feedback(t('Update failed. Refresh to check the latest status.','बदलाव नहीं सहेजा गया। नई स्थिति देखने के लिए पेज रीफ़्रेश करें।'));return;}render();
  };
  await bindIssued(o,generation);
  if(generation!==viewGeneration)return;
  const bucket=db.storage.from('bss-support');
  const {data:files,error:storageError}=await bucket.list('',{search:id,limit:1});
  if(generation!==viewGeneration)return;
  const docs=$('documentControls');
  if(storageError){docs.textContent=t('Attachment status unavailable.','संलग्न फ़ाइल की स्थिति उपलब्ध नहीं है।');return;}
  if(files?.some(f=>f.name===id)){
    docs.innerHTML=`<button id="downloadDoc" class="btn btn-light">${t('Download supporting document','सहायक दस्तावेज़ डाउनलोड करें')}</button>`;
    $('downloadDoc').onclick=async()=>{const result=await bucket.download(id);if(result.error){feedback(genericError());return;}const url=URL.createObjectURL(result.data),a=document.createElement('a');a.href=url;a.download='document-'+id+({'image/png':'.png','image/jpeg':'.jpg','application/pdf':'.pdf'}[result.data.type]||'');a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);};
  }else if(currentUser.id===o.customer_id&&['received','review'].includes(o.status)){
    docs.innerHTML=fileControl()+`<button id="addDoc" class="btn btn-light">${t('Attach document','दस्तावेज़ संलग्न करें')}</button>`;
    localize(docs);bindFile(false);$('addDoc').onclick=async e=>{const file=$('supporting').files[0];if(!validFile(file)){feedback(fileError());return;}e.target.disabled=true;const res=await bucket.upload(id,file);if(generation!==viewGeneration)return;if(res.error){feedback(genericError());e.target.disabled=false;}else render();};
  }
}
function fileError(){return t('Choose a PDF, JPG or PNG file up to 10 MB.','अधिकतम 10 एमबी की पीडीएफ़, जेपीजी या पीएनजी फ़ाइल चुनें।');}
function validFile(f){return f&&f.size<=10485760&&['application/pdf','image/jpeg','image/png'].includes(f.type);}
function fileControl(){return `<div class="filebox"><label class="file-choice" for="supporting">Choose a file<input type="file" id="supporting" accept=".pdf,.jpg,.jpeg,.png"></label> <span id="filename">No file selected</span><small>One PDF, JPG or PNG, up to 10 MB.</small></div>`;}
function bindFile(draft){
  if(draft&&attachment)$('filename').textContent=attachment.name;
  $('supporting').onchange=e=>{const file=e.target.files[0];if(file&&!validFile(file)){e.target.value='';feedback(fileError());}
    const picked=e.target.files[0];if(draft)attachment=picked;
    $('filename').textContent=picked?.name||t('No file selected','कोई फ़ाइल नहीं चुनी');};
}
function clearDraft(){formDraft={};attachment=null;pendingId=null;orderStep=1;order={amount:100,state:'Delhi',purpose:'Rent Agreement',method:'pickup'};}
async function submitRequest(button){
  if(!currentUser){returningToOrder=true;go('login');return;}
  const {customerName:name,mobile,email,address,district,pin,firstParty:first_party,secondParty:second_party,instructions}=formDraft;
  pendingId??=crypto.randomUUID();const id=pendingId;
  button.disabled=true;
  const row={id,name,mobile,email,address,district,pin,first_party,second_party,instructions,amount:order.amount,purpose:order.purpose,state:order.state,method:order.method||'pickup'};
  const res=await db.from('bss_orders').insert(row);
  if(res.error && res.error.code!=='23505'){button.disabled=false;feedback(genericError());return;}
  let uploadFailed=false;
  if(attachment){const result=await db.storage.from('bss-support').upload(id,attachment);uploadFailed=!!result.error;}
  clearDraft();go('request/'+id);
  if(uploadFailed)feedback(t('Request saved. Please attach the document again below.','आवेदन सहेजा गया। कृपया नीचे दस्तावेज़ फिर से संलग्न करें।'));
}
function bindAccount(){
  if($('logout'))$('logout').onclick=async()=>{const {error}=await db.auth.signOut({scope:'local'});if(error){feedback(genericError());return;}clearDraft();go('login');};
  if($('orderList'))loadList(route==='admin');
  if($('details'))loadDetail(route.slice(8));
  if($('lookup'))$('lookup').onsubmit=e=>{e.preventDefault();const id=$('ref').value.trim();if(uuidPattern.test(id))go('request/'+id);else feedback(t('Enter a valid order reference.','सही आवेदन संख्या भरें।'));};
  bindSignin();
}
async function bindIssued(o,generation){
  const {data:product,error}=await db.from('kanina_products').select('issued_at').eq('order_id',o.id).maybeSingle();
  if(generation!==viewGeneration)return;
  const box=$('issuedDocument'), key=o.id+'.pdf',bucket=db.storage.from('kanina-issued');
  if(error){box.textContent=t('Issued document status unavailable.','जारी दस्तावेज़ की स्थिति उपलब्ध नहीं है।');return;}
  if(product){
    box.innerHTML=`<h3>${t('Issued PDF','जारी पीडीएफ़')}</h3><p>${dateLabel(product.issued_at)}</p><button class="btn btn-dark" id="getIssued">${t('Download issued PDF','जारी पीडीएफ़ डाउनलोड करें')}</button>`;
    $('getIssued').onclick=async()=>{const {data,error}=await bucket.download(key);if(error){feedback(genericError());return;}
      const url=URL.createObjectURL(data),a=document.createElement('a');a.href=url;a.download=key;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);};
  }else if(isAdmin&&['preparing','ready','dispatched','delivered'].includes(o.status)){
    box.innerHTML=`<form id="issue"><div class="field"><label for="finalPdf">${t('Final issued PDF (up to 5 MB)','अंतिम जारी पीडीएफ़ (अधिकतम 5 एमबी)')}</label><input id="finalPdf" type="file" accept="application/pdf" required></div><p>${t('Publishing makes this file available to the customer and queues a single email attachment.','प्रकाशित करने पर ग्राहक को फ़ाइल खाते में मिलेगी और ईमेल के लिए एक बार भेजी जाएगी।')}</p><button class="btn btn-dark">${t('Publish final PDF','अंतिम पीडीएफ़ प्रकाशित करें')}</button></form>`;
    $('issue').onsubmit=async e=>{
      e.preventDefault();const button=e.currentTarget.querySelector('button'),file=$('finalPdf').files[0];
      if(!file||file.size>5242880||await file.slice(0,5).text()!=='%PDF-'){feedback(t('Choose a valid PDF up to 5 MB.','अधिकतम 5 एमबी की वैध पीडीएफ़ चुनें।'));return;}
      button.disabled=true;
      try {
        const upload=await bucket.upload(key,file,{contentType:'application/pdf',upsert:false});
        if(upload.error && !['409','Duplicate'].includes(String(upload.error.statusCode)) && upload.error.error!=='Duplicate')throw upload.error;
        if(upload.error){const stored=await bucket.download(key);if(stored.error||!await samePdf(file,stored.data))throw Error('Existing file differs');}
        const result=await db.rpc('kanina_publish',{p_order:o.id});if(result.error)throw result.error;render();
      }catch{feedback(t('Could not publish. Retry with the same original PDF.','प्रकाशित नहीं हुआ। उसी मूल पीडीएफ़ से पुनः प्रयास करें।'));}finally{button.disabled=false;}
    };
  }
}
async function samePdf(a,b){
  if(a.size!==b.size)return false;
  const hash=async blob=>new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));
  const [x,y]=await Promise.all([hash(a),hash(b)]);return x.every((n,i)=>n===y[i]);
}
