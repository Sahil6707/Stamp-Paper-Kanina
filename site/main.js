STATES.forEach((name,i)=>hindi.set(name,stateHindi[i]));
PURPOSES.forEach((name,i)=>hindi.set(name,purposeHindi[i]));
const translated = value => lang==='hi' ? hindi.get(value) || value : value;
function capture(){
  const form=$('orderForm');
  if(!form)return;
  const data=new FormData(form);
  for(const key of ['customerName','mobile','email','pin','address','district','firstParty','secondParty','instructions'])formDraft[key]=data.get(key)||'';
  Object.assign(order,{state:data.get('state'),purpose:data.get('purpose'),amount:Number(data.get('amount')),method:data.get('method')});
}
function render(){
  viewGeneration++;
  const pages={home,order:orderPage,track:trackPage,login:accountPage,admin:accountPage,about,contact};
  if(route.startsWith('request/')) app.innerHTML=panel(`<button class="btn btn-light" data-route="${isAdmin?'admin':'login'}">${t('Back to account','खाते पर लौटें')}</button><div id="details"></div><div id="feedback" role="status"></div>`);
  else if(route.startsWith('policy:'))app.innerHTML=policy(route.slice(7));
  else app.innerHTML=(Object.hasOwn(pages,route)?pages[route]:home)();
  if(route==='order'&&orderStep===2)$('previewSubmit').insertAdjacentHTML('afterend','<p id="feedback" role="status"></p>');
  document.documentElement.lang=lang;
  document.title=t('Stamp Paper Kanina | Non-judicial stamp paper requests','स्टाम्प पेपर कनीना | स्टाम्प पेपर के लिए आवेदन');
  document.querySelector('meta[name="description"]').content=t('Request non-judicial stamp paper assistance in Kanina. Choose a denomination, review the estimate and follow the progress of your order.','स्टाम्प पेपर के लिए आवेदन करें और वितरण की स्थिति देखें।');
  document.querySelectorAll('.navlink').forEach(el=>el.classList.toggle('active',el.dataset.route===route));
  $('languageBtn').textContent=t('हिंदी','English');
  localize(document.body);
  if($('orderForm')){
    bindFile(true);
    $('orderForm').onsubmit=e=>{e.preventDefault();capture();orderStep=2;render();window.scrollTo(0,0);};
    $('customAmount').oninput=e=>{
      order.amount=Number(e.target.value);
      document.querySelector('.sticky-summary').outerHTML=summary();
      localize(document.querySelector('.sticky-summary'));
      for(const btn of document.querySelectorAll('[data-choice]')) btn.classList.toggle('active',btn.dataset.choice===String(order.amount)||(btn.dataset.choice==='custom'&&![10,50,100,500,1000,5000].includes(order.amount)));
    };
  }
  if($('editOrder'))$('editOrder').onclick=()=>{orderStep=1;render();};
  if($('previewSubmit'))$('previewSubmit').onclick=e=>submitRequest(e.currentTarget);
  if($('contactForm'))$('contactForm').onsubmit=e=>{e.preventDefault();toast(t('Enquiry preview complete. Your message has not been sent.','पूछताछ का पूर्वावलोकन पूरा हुआ। आपका संदेश भेजा नहीं गया है।'));};
  bindAccount();
}
function go(page){
  capture();route=page;
  $('nav').classList.remove('open');
  $('menuToggle').setAttribute('aria-expanded','false');
  if(location.hash!=='#'+page)history.pushState(null,'','#'+page);
  render();window.scrollTo(0,0);
}
document.addEventListener('click',e=>{
  const el=e.target.closest('button,a');if(!el)return;
  const {route:page,policy:which,amount,choice,auth,open}=el.dataset;
  if(page){e.preventDefault();if(page==='order')orderStep=1;go(page);}
  else if(which)go('policy:'+which);
  else if(amount){order.amount=amount==='custom'?250:Number(amount);orderStep=1;go('order');}
  else if(choice){capture();order.amount=choice==='custom'?250:Number(choice);render();if(choice==='custom')$('customAmount').select();}

  else if(open)go('request/'+open);
});
document.addEventListener('invalid',e=>{
  const f=e.target;
  if(lang==='hi')f.setCustomValidity(f.validity.valueMissing?'कृपया यह जानकारी भरें।':f.type==='email'?'सही ईमेल पता लिखें।':f.id==='mobile'?'6 से 9 के बीच शुरू होने वाला 10 अंकों का मोबाइल नंबर भरें।':f.id==='pin'?'6 अंकों का पिन कोड भरें।':f.type==='password'?'कम से कम 8 अक्षरों का पासवर्ड लिखें।':f.type==='number'?'₹10 से ₹10,00,000 के बीच पूरी राशि लिखें।':'कृपया सही विवरण भरें।');
},true);
document.addEventListener('input',e=>e.target.setCustomValidity?.(''));
$('menuToggle').onclick=()=>{$('menuToggle').setAttribute('aria-expanded',String($('nav').classList.toggle('open')));};
$('languageBtn').onclick=()=>{
  capture();
  const values=Array.from(app.querySelectorAll('input:not([type=file]),textarea,select')).map(el=>[el.id||el.name,el.value]);
  const offset=window.scrollY;
  lang=t('hi','en');localStorage.setItem('bss-language',lang);
  render();
  for(const [key,value] of values){
    const el=Array.from(app.querySelectorAll('input,textarea,select')).find(e=>(e.id||e.name)===key);
    if(el && el.type!=='file')el.value=value;
  }
  window.scrollTo(0,offset);
};
window.addEventListener('hashchange',()=>{capture();route=location.hash.slice(1)||'home';render();});
route=location.hash.slice(1)||'home';
render();
initAccount();
