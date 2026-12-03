alter function public.issue_material_caution(uuid,text,timestamptz,text,jsonb) security definer;
alter function public.return_material_caution(uuid,text) security definer;

revoke insert,update on public.material_cautions from authenticated;
revoke insert on public.material_caution_items from authenticated;
revoke insert on public.material_events from authenticated;

create or replace function public.audit_material_item_change()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare v_actor uuid:=(select auth.uid());
begin
 if v_actor is null then return new; end if;
 insert into public.material_events(unit_id,event_type,material_item_id,actor_id,detail)
 values(new.unit_id,case when tg_op='INSERT' then 'CADASTRO' else 'ATUALIZACAO' end,new.id,v_actor,
 jsonb_build_object('name',new.name,'category',new.category,'status',new.status,'total_quantity',new.total_quantity));
 return new;
end; $$;
revoke execute on function public.audit_material_item_change() from public,anon,authenticated;
drop trigger if exists material_items_audit_trigger on public.material_items;
create trigger material_items_audit_trigger after insert or update on public.material_items
for each row execute function public.audit_material_item_change();
