-- Additive migration. Existing orders and their original status history stay intact.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('kanina-issued','kanina-issued',false,5242880,array['application/pdf']);
create table public.kanina_products (
  order_id uuid primary key references public.bss_orders(id) on delete restrict,
  issued_at timestamptz not null default now()
);
alter table public.kanina_products enable row level security;
revoke all on public.kanina_products from public,anon,authenticated;
grant select on public.kanina_products to authenticated;
create policy kanina_product_reader on public.kanina_products for select to authenticated using
(exists(select from public.bss_orders o where o.id=order_id and (o.customer_id=auth.uid() or public.bss_is_admin())));
create policy kanina_pdf_reader on storage.objects for select to authenticated using
(bucket_id='kanina-issued' and exists(select from public.kanina_products p where p.order_id::text||'.pdf'=storage.objects.name));
create policy kanina_pdf_writer on storage.objects for insert to authenticated with check
(bucket_id='kanina-issued' and public.bss_is_admin() and exists(select from public.bss_orders o where o.id::text||'.pdf'=storage.objects.name and o.status in ('preparing','ready','dispatched','delivered')));
create table bharat_private.pdf_email (
  order_id uuid primary key references public.kanina_products(order_id),
  recipient text not null, first_attempt timestamptz, lease_until timestamptz,
  sent_at timestamptz, provider_id text
);
revoke all on bharat_private.pdf_email from public,anon,authenticated;
alter table bharat_private.pdf_email enable row level security;
create function public.kanina_publish(p_order uuid) returns void language plpgsql security definer set search_path='' as $$
declare o public.bss_orders; recipient text;
begin
 if not public.bss_is_admin() then raise exception 'Forbidden'; end if;
 select * into strict o from public.bss_orders where id=p_order for update;
 if exists(select from public.kanina_products where order_id=p_order) then return; end if;
 if o.status not in ('preparing','ready','dispatched','delivered') then raise exception 'Review order first'; end if;
 if not exists(select from storage.objects where bucket_id='kanina-issued' and name=p_order::text||'.pdf') then raise exception 'Missing PDF'; end if;
 select email into strict recipient from auth.users where id=o.customer_id and email_confirmed_at is not null;
 insert into public.kanina_products(order_id) values(p_order);
 insert into bharat_private.pdf_email(order_id,recipient) values(p_order,recipient);
 update public.bss_orders set status='delivered' where id=p_order;
 insert into public.bss_updates(order_id,status,note) values(p_order,'delivered','PDF');
end; $$;
revoke all on function public.kanina_publish(uuid) from public,anon;
grant execute on function public.kanina_publish(uuid) to authenticated;
create function public.kanina_claim_mail() returns table(order_id uuid,recipient text)
language sql security definer set search_path='' as $$
 with candidate as (select e.order_id from bharat_private.pdf_email e where sent_at is null
 and (lease_until is null or lease_until<now()) and (first_attempt is null or first_attempt>now()-interval '23 hours')
 order by first_attempt nulls first,e.order_id limit 1 for update skip locked)
 update bharat_private.pdf_email e set first_attempt=coalesce(first_attempt,now()),lease_until=now()+interval '3 minutes'
 from candidate where e.order_id=candidate.order_id returning e.order_id,e.recipient;
$$;
create function public.kanina_mail_sent(p_order uuid,p_provider text) returns void language sql security definer set search_path='' as $$
 update bharat_private.pdf_email set provider_id=p_provider,sent_at=now() where order_id=p_order and sent_at is null;
$$;
revoke all on function public.kanina_claim_mail(),public.kanina_mail_sent(uuid,text) from public,anon,authenticated;
grant execute on function public.kanina_claim_mail(),public.kanina_mail_sent(uuid,text) to service_role;
create function public.kanina_history(p_query text,p_skip integer,p_staff boolean) returns setof public.bss_orders
language sql stable security invoker set search_path='' as $$
 select o.* from public.bss_orders o where (o.customer_id=auth.uid() or (p_staff and public.bss_is_admin()))
 and strpos(lower(concat_ws(' ',o.id,o.name,o.purpose,o.status,o.amount,to_char(o.created_at at time zone 'Asia/Kolkata','YYYY-MM-DD'))),lower(left(trim(p_query),100)))>0
 order by o.created_at desc,o.id limit 25 offset greatest(p_skip,0);
$$;
revoke all on function public.kanina_history(text,integer,boolean) from public,anon;
grant execute on function public.kanina_history(text,integer,boolean) to authenticated;
create policy kanina_vendor_staged_read on storage.objects for select to authenticated using
(bucket_id='kanina-issued' and public.bss_is_admin());
