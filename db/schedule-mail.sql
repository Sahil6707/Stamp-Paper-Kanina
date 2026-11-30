-- Run after Vault has kanina_worker_secret matching KANINA_WORKER_SECRET.
-- Requires pg_cron and pg_net in this project.
do $$ begin
 if not exists(select from vault.decrypted_secrets where name='kanina_worker_secret') then
   raise exception 'Missing worker secret'; end if;
end $$;
select cron.schedule('kanina-pdf-mail','*/3 * * * *',$job$
 select net.http_post(
 url:='https://apphvvlfgyyqekdzibhp.supabase.co/functions/v1/kanina-mail',
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='kanina_worker_secret')),
 body:='{}'::jsonb
 ) where exists(select from bharat_private.pdf_email where sent_at is null
 and (lease_until is null or lease_until<now()) and (first_attempt is null or first_attempt>now()-interval '23 hours'));
$job$);
