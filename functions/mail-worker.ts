// Scheduled service invocation. Service credentials stay in Edge Function secrets.
Deno.serve(async req => {
  const env = (k:string) => Deno.env.get(k);
  if (req.method !== 'POST' || !env('KANINA_WORKER_SECRET') ||
      req.headers.get('authorization') !== 'Bearer '+env('KANINA_WORKER_SECRET')) return new Response(null,{status:403});
  const base=env('SUPABASE_URL'), service=env('SUPABASE_SERVICE_ROLE_KEY');
  if (!service || !base || !env('RESEND_API_KEY') || !env('KANINA_FROM_EMAIL')) return new Response('Provider configuration required',{status:503});
  const headers={apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'};
  async function rpc(name:string,args:object){
    const res=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args)});
    if(!res.ok) throw Error('Database operation failed');
    return res;
  }
  try {
    for(let i=0;i<8;i++){
      const [job]=await (await rpc('kanina_claim_mail',{})).json();
      if(!job) break;
      const filename=job.order_id+'.pdf';
      const pdf=await fetch(base+'/storage/v1/object/authenticated/kanina-issued/'+filename,{headers});
      if(!pdf.ok) throw Error('File unavailable');
      const bytes=new Uint8Array(await pdf.arrayBuffer());
      if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw Error('Invalid PDF');
      let raw='';
      for(let pos=0;pos<bytes.length;pos+=8192)raw+=String.fromCharCode(...bytes.subarray(pos,pos+8192));
      const sent=await fetch('https://api.resend.com/emails',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+env('RESEND_API_KEY'),'Idempotency-Key':'issued/'+job.order_id},body:JSON.stringify({from:env('KANINA_FROM_EMAIL'),to:[job.recipient],subject:'Stamp Paper Kanina | Your document',text:'Your issued PDF is attached. You can download it again from your order history.',attachments:[{filename,content:btoa(raw)}]})});
      if(!sent.ok)throw Error('Mail provider unavailable');
      const {id}=await sent.json();
      if(!id)throw Error('Missing receipt');
      await rpc('kanina_mail_sent',{p_order:job.order_id,p_provider:id});
    }
    return new Response('OK');
  }catch{return new Response('Delivery pending',{status:503})}
});
