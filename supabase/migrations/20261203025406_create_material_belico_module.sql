create sequence if not exists public.material_caution_term_seq;

create table if not exists public.material_items (
 id uuid primary key default gen_random_uuid(),
 unit_id text not null default 'batalhao_rocam_natal',
 category text not null check (category in ('ARMAMENTO','MUNICAO','COLETE','CARREGADOR','CAPACETE','ESCUDO','RADIO','EPI','ACESSORIO','OUTROS')),
 name text not null, serial_number text, patrimony_number text,
 total_quantity integer not null default 1 check (total_quantity>0),
 condition text not null default 'BOM' check (condition in ('NOVO','BOM','REGULAR','DANIFICADO')),
 status text not null default 'DISPONIVEL' check (status in ('DISPONIVEL','MANUTENCAO','BAIXADO')),
 notes text, created_by uuid references public.profiles(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists material_items_unit_serial_unique on public.material_items(unit_id,serial_number) where serial_number is not null and serial_number<>'';
create index if not exists material_items_unit_category_idx on public.material_items(unit_id,category);

create table if not exists public.material_cautions (
 id uuid primary key default gen_random_uuid(), term_number text not null unique,
 profile_id uuid not null references public.profiles(id), issued_by uuid not null references public.profiles(id),
 unit_id text not null, caution_type text not null check(caution_type in ('TEMPORARIA','PERMANENTE')),
 status text not null default 'EM_CAUTELA' check(status in ('EM_CAUTELA','DEVOLVIDA')),
 issued_at timestamptz not null default now(), due_at timestamptz, returned_at timestamptz,
 received_by uuid references public.profiles(id), notes text, created_at timestamptz not null default now(),
 check(caution_type<>'TEMPORARIA' or due_at is not null)
);
create index if not exists material_cautions_unit_status_idx on public.material_cautions(unit_id,status);
create index if not exists material_cautions_profile_idx on public.material_cautions(profile_id);

create table if not exists public.material_caution_items (
 id uuid primary key default gen_random_uuid(), caution_id uuid not null references public.material_cautions(id) on delete cascade,
 material_item_id uuid not null references public.material_items(id), quantity integer not null check(quantity>0),
 item_snapshot jsonb not null default '{}'::jsonb, notes text, created_at timestamptz not null default now()
);
create index if not exists material_caution_items_caution_idx on public.material_caution_items(caution_id);
create index if not exists material_caution_items_item_idx on public.material_caution_items(material_item_id);

create table if not exists public.material_events (
 id uuid primary key default gen_random_uuid(), unit_id text not null,
 event_type text not null check(event_type in ('CADASTRO','ATUALIZACAO','CAUTELA','DEVOLUCAO','MANUTENCAO','BAIXA')),
 material_item_id uuid references public.material_items(id), caution_id uuid references public.material_cautions(id),
 actor_id uuid not null references public.profiles(id), target_profile_id uuid references public.profiles(id),
 detail jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists material_events_unit_created_idx on public.material_events(unit_id,created_at desc);

alter table public.material_items enable row level security;
alter table public.material_cautions enable row level security;
alter table public.material_caution_items enable row level security;
alter table public.material_events enable row level security;

create policy material_items_select_unit on public.material_items for select to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active=true and p.unit_id=material_items.unit_id));
create policy material_items_manage_unit on public.material_items for all to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active=true and p.unit_id=material_items.unit_id and p.role in('admin','adjunto')))
with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active=true and p.unit_id=material_items.unit_id and p.role in('admin','adjunto')));

create policy material_cautions_select_unit on public.material_cautions for select to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active=true and p.unit_id=material_cautions.unit_id));
create policy material_cautions_insert_self_or_manager on public.material_cautions for insert to authenticated
with check(issued_by=(select auth.uid()) and exists(select 1 from public.profiles actor where actor.id=(select auth.uid()) and actor.active=true and actor.unit_id=material_cautions.unit_id) and
(profile_id=(select auth.uid()) or exists(select 1 from public.profiles actor where actor.id=(select auth.uid()) and actor.role in('admin','adjunto'))));
create policy material_cautions_update_return on public.material_cautions for update to authenticated
using(status='EM_CAUTELA' and (profile_id=(select auth.uid()) or exists(select 1 from public.profiles actor where actor.id=(select auth.uid()) and actor.active=true and actor.role in('admin','adjunto') and actor.unit_id=material_cautions.unit_id)))
with check(exists(select 1 from public.profiles actor where actor.id=(select auth.uid()) and actor.active=true and actor.unit_id=material_cautions.unit_id));

create policy material_caution_items_select_unit on public.material_caution_items for select to authenticated
using(exists(select 1 from public.material_cautions c join public.profiles p on p.id=(select auth.uid()) where c.id=material_caution_items.caution_id and p.active=true and p.unit_id=c.unit_id));
create policy material_caution_items_insert_issuer on public.material_caution_items for insert to authenticated
with check(exists(select 1 from public.material_cautions c where c.id=material_caution_items.caution_id and c.issued_by=(select auth.uid()) and c.status='EM_CAUTELA'));

create policy material_events_select_unit on public.material_events for select to authenticated
using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active=true and p.unit_id=material_events.unit_id));
create policy material_events_insert_actor on public.material_events for insert to authenticated
with check(actor_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.active=true and p.unit_id=material_events.unit_id));

create or replace view public.material_item_stock with(security_invoker=true) as
select i.*,greatest(i.total_quantity-coalesce(issued.quantity,0),0) available_quantity,coalesce(issued.quantity,0) cautioned_quantity
from public.material_items i left join(
 select ci.material_item_id,sum(ci.quantity)::integer quantity from public.material_caution_items ci
 join public.material_cautions c on c.id=ci.caution_id where c.status='EM_CAUTELA' group by ci.material_item_id
) issued on issued.material_item_id=i.id;
grant select on public.material_item_stock to authenticated;

create or replace function public.issue_material_caution(p_profile_id uuid,p_caution_type text,p_due_at timestamptz,p_notes text,p_lines jsonb)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 v_actor uuid:=(select auth.uid()); v_unit text; v_target_unit text; v_is_manager boolean;
 v_caution_id uuid:=gen_random_uuid(); v_term text; v_line jsonb; v_item public.material_items%rowtype; v_qty integer; v_issued integer;
begin
 if v_actor is null then raise exception 'Sessão não autenticada'; end if;
 select unit_id,(role in('admin','adjunto')) into v_unit,v_is_manager from public.profiles where id=v_actor and active=true;
 if v_unit is null then raise exception 'Perfil ativo não encontrado'; end if;
 select unit_id into v_target_unit from public.profiles where id=p_profile_id and active=true;
 if v_target_unit is null then raise exception 'Militar destinatário não está ativo'; end if;
 if v_target_unit<>v_unit then raise exception 'Militar pertence a outra unidade'; end if;
 if p_profile_id<>v_actor and not coalesce(v_is_manager,false) then raise exception 'Somente o próprio militar ou administrador/adjunto pode emitir cautela para este militar'; end if;
 if p_caution_type not in('TEMPORARIA','PERMANENTE') then raise exception 'Tipo de cautela inválido'; end if;
 if p_caution_type='TEMPORARIA' and p_due_at is null then raise exception 'Informe a previsão de devolução'; end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)=0 then raise exception 'Inclua ao menos um material'; end if;
 v_term:='MAT-'||to_char(now(),'YYYY')||'-'||lpad(nextval('public.material_caution_term_seq')::text,6,'0');
 insert into public.material_cautions(id,term_number,profile_id,issued_by,unit_id,caution_type,due_at,notes) values(v_caution_id,v_term,p_profile_id,v_actor,v_unit,p_caution_type,p_due_at,p_notes);
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_qty:=(v_line->>'quantity')::integer;
  if v_qty is null or v_qty<=0 then raise exception 'Quantidade inválida'; end if;
  select * into v_item from public.material_items where id=(v_line->>'material_item_id')::uuid and unit_id=v_unit and status='DISPONIVEL' for update;
  if not found then raise exception 'Material indisponível'; end if;
  select coalesce(sum(ci.quantity),0)::integer into v_issued from public.material_caution_items ci join public.material_cautions c on c.id=ci.caution_id where ci.material_item_id=v_item.id and c.status='EM_CAUTELA';
  if v_item.total_quantity-v_issued<v_qty then raise exception 'Estoque insuficiente para % (disponível: %)',v_item.name,greatest(v_item.total_quantity-v_issued,0); end if;
  insert into public.material_caution_items(caution_id,material_item_id,quantity,item_snapshot) values(v_caution_id,v_item.id,v_qty,jsonb_build_object('name',v_item.name,'category',v_item.category,'serial_number',v_item.serial_number,'patrimony_number',v_item.patrimony_number));
  insert into public.material_events(unit_id,event_type,material_item_id,caution_id,actor_id,target_profile_id,detail) values(v_unit,'CAUTELA',v_item.id,v_caution_id,v_actor,p_profile_id,jsonb_build_object('quantity',v_qty,'term_number',v_term));
 end loop;
 return jsonb_build_object('id',v_caution_id,'term_number',v_term);
end; $$;
revoke execute on function public.issue_material_caution(uuid,text,timestamptz,text,jsonb) from public,anon;
grant execute on function public.issue_material_caution(uuid,text,timestamptz,text,jsonb) to authenticated;

create or replace function public.return_material_caution(p_caution_id uuid,p_notes text default null)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_actor uuid:=(select auth.uid()); v_caution public.material_cautions%rowtype; v_manager boolean;
begin
 if v_actor is null then raise exception 'Sessão não autenticada'; end if;
 select(role in('admin','adjunto')) into v_manager from public.profiles where id=v_actor and active=true;
 select * into v_caution from public.material_cautions where id=p_caution_id for update;
 if not found or v_caution.status<>'EM_CAUTELA' then raise exception 'Cautela não está ativa'; end if;
 if v_caution.profile_id<>v_actor and not coalesce(v_manager,false) then raise exception 'Somente o militar cautelado ou administrador/adjunto pode devolver'; end if;
 update public.material_cautions set status='DEVOLVIDA',returned_at=now(),received_by=v_actor,
 notes=case when nullif(trim(p_notes),'') is null then notes else concat_ws(E'\\n',notes,'Devolução: '||trim(p_notes)) end where id=p_caution_id;
 insert into public.material_events(unit_id,event_type,caution_id,actor_id,target_profile_id,detail) values(v_caution.unit_id,'DEVOLUCAO',p_caution_id,v_actor,v_caution.profile_id,jsonb_build_object('term_number',v_caution.term_number,'notes',p_notes));
 return jsonb_build_object('id',p_caution_id,'status','DEVOLVIDA');
end; $$;
revoke execute on function public.return_material_caution(uuid,text) from public,anon;
grant execute on function public.return_material_caution(uuid,text) to authenticated;

grant select,insert,update on public.material_items to authenticated;
grant select,insert,update on public.material_cautions to authenticated;
grant select,insert on public.material_caution_items to authenticated;
grant select,insert on public.material_events to authenticated;
