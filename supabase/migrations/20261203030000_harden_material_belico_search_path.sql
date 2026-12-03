alter function public.issue_material_caution(uuid,text,timestamptz,text,jsonb) set search_path='';
alter function public.return_material_caution(uuid,text) set search_path='';
alter function public.audit_material_item_change() set search_path='';
