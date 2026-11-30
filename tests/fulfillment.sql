-- Run under a transaction after the migration. All fixtures are rolled back.
select set_config('test.owner',gen_random_uuid()::text,true),set_config('test.admin',gen_random_uuid()::text,true),set_config('test.other',gen_random_uuid()::text,true),set_config('test.order',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at) select v::uuid,v||'@example.invalid',now() from (values(current_setting('test.owner')),(current_setting('test.admin')),(current_setting('test.other'))) x(v);
insert into bharat_private.admins values(current_setting('test.admin')::uuid);
insert into public.bss_orders(id,customer_id,name,mobile,email,address,district,state,pin,purpose,amount,first_party,method,status)
values(current_setting('test.order')::uuid,current_setting('test.owner')::uuid,'Fixture','9000000000','form@example.invalid','Fixture','Kanina','Haryana','123027','Agreement',100,'Fixture','pickup','preparing');
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('test.admin'),true);
insert into storage.objects(bucket_id,name) values('kanina-issued',current_setting('test.order')||'.pdf');
select public.kanina_publish(current_setting('test.order')::uuid);
select public.kanina_publish(current_setting('test.order')::uuid);
select set_config('request.jwt.claim.sub',current_setting('test.owner'),true);
do $$begin
 if not exists(select from public.kanina_history(current_setting('test.order'),0,false) where status='delivered') or not exists(select from storage.objects where bucket_id='kanina-issued' and name=current_setting('test.order')||'.pdf') then raise exception 'owner access';end if;
end$$;
select set_config('request.jwt.claim.sub',current_setting('test.other'),true);
do $$begin
 if exists(select from public.kanina_history(current_setting('test.order'),0,true)) or exists(select from storage.objects where bucket_id='kanina-issued' and name=current_setting('test.order')||'.pdf') then raise exception 'cross-customer access';end if;
 if has_function_privilege(current_user,'public.kanina_claim_mail()','execute') then raise exception 'mail privilege';end if;
 begin perform public.kanina_publish(current_setting('test.order')::uuid);raise exception 'unexpected permission';exception when raise_exception then if sqlerrm<>'Forbidden' then raise;end if;end;
end$$;
reset role;
do $$declare j record;begin
 select * into strict j from public.kanina_claim_mail();
 if j.order_id<>current_setting('test.order')::uuid or j.recipient<>current_setting('test.owner')||'@example.invalid' then raise exception 'recipient mismatch';end if;
 if exists(select from public.kanina_claim_mail()) then raise exception 'duplicate claim';end if;
 perform public.kanina_mail_sent(j.order_id,'fixture');
 if exists(select from public.kanina_claim_mail()) then raise exception 'duplicate after send';end if;
end$$;
