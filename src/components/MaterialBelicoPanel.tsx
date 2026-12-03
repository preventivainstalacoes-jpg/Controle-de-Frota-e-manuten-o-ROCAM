import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Package, Plus, Search, ShieldCheck, ClipboardList, RotateCcw, History, AlertTriangle, CheckCircle2, X, Save, Clock, Wrench } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

type MaterialCategory = 'ARMAMENTO' | 'MUNICAO' | 'COLETE' | 'CARREGADOR' | 'CAPACETE' | 'ESCUDO' | 'RADIO' | 'EPI' | 'ACESSORIO' | 'OUTROS';
type MaterialItem = {
  id: string; unit_id: string; category: MaterialCategory; name: string; serial_number: string | null;
  patrimony_number: string | null; total_quantity: number; available_quantity: number; cautioned_quantity: number;
  condition: string; status: string; notes: string | null;
};
type MilitaryProfile = { id: string; full_name: string; re: string | null; graduacao: string | null; pelotao: string | null; unit_id: string };
type CautionLine = { material_item_id: string; quantity: number };
type MaterialCaution = {
  id: string; term_number: string; profile_id: string; caution_type: string; status: string; issued_at: string;
  due_at: string | null; returned_at: string | null; notes: string | null;
  holder?: { full_name: string; re: string | null; graduacao: string | null } | null;
  lines?: Array<{ id: string; quantity: number; item_snapshot: any; material_item?: { name: string; category: string; serial_number: string | null; patrimony_number: string | null } | null }>;
};
type MaterialEvent = { id: string; event_type: string; created_at: string; detail: any; actor?: { full_name: string; re: string | null } | null; target?: { full_name: string; re: string | null } | null; caution_id: string | null };

const categories: MaterialCategory[] = ['ARMAMENTO','MUNICAO','COLETE','CARREGADOR','CAPACETE','ESCUDO','RADIO','EPI','ACESSORIO','OUTROS'];
const categoryLabel: Record<MaterialCategory,string> = { ARMAMENTO:'Armamento', MUNICAO:'Munição', COLETE:'Colete balístico', CARREGADOR:'Carregador', CAPACETE:'Capacete', ESCUDO:'Escudo', RADIO:'Rádio', EPI:'EPI', ACESSORIO:'Acessório', OUTROS:'Outros' };
const dateTime = (value?: string | null) => value ? new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}) : '—';

export const MaterialBelicoPanel: React.FC = () => {
  const { currentUser } = useAuth();
  const isManager = ['admin','adjunto'].includes(String(currentUser?.role || '').toLowerCase());
  const [unitId, setUnitId] = useState('');
  const [items, setItems] = useState<MaterialItem[]>([]);
  const [profiles, setProfiles] = useState<MilitaryProfile[]>([]);
  const [cautions, setCautions] = useState<MaterialCaution[]>([]);
  const [events, setEvents] = useState<MaterialEvent[]>([]);
  const [tab, setTab] = useState<'estoque'|'cautelas'|'historico'>('estoque');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showItemForm, setShowItemForm] = useState(false);
  const [itemForm, setItemForm] = useState({category:'ARMAMENTO' as MaterialCategory,name:'',serial_number:'',patrimony_number:'',total_quantity:'1',condition:'BOM',notes:''});
  const [showCautionForm, setShowCautionForm] = useState(false);
  const [targetProfileId, setTargetProfileId] = useState(currentUser?.id || '');
  const [cautionType, setCautionType] = useState<'TEMPORARIA'|'PERMANENTE'>('TEMPORARIA');
  const [dueAt, setDueAt] = useState('');
  const [cautionNotes, setCautionNotes] = useState('');
  const [lines, setLines] = useState<CautionLine[]>([{material_item_id:'',quantity:1}]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!currentUser?.id) return;
    setLoading(true); setError('');
    const me = await supabase.from('profiles').select('unit_id').eq('id',currentUser.id).single();
    if (me.error || !me.data?.unit_id) { setError('Não foi possível identificar a unidade do militar.'); setLoading(false); return; }
    const unit = String(me.data.unit_id); setUnitId(unit);
    const [itemResult, profileResult, cautionResult, eventResult] = await Promise.all([
      supabase.from('material_item_stock').select('*').eq('unit_id',unit).order('name'),
      supabase.from('profiles').select('id,full_name,re,graduacao,pelotao,unit_id').eq('unit_id',unit).eq('active',true).eq('approval_status','ATIVO').order('full_name'),
      supabase.from('material_cautions').select('id,term_number,profile_id,issued_by,unit_id,caution_type,status,issued_at,due_at,returned_at,notes,holder:profiles!material_cautions_profile_id_fkey(full_name,re,graduacao),lines:material_caution_items(id,quantity,notes,item_snapshot,material_item:material_items(name,category,serial_number,patrimony_number))').eq('unit_id',unit).order('issued_at',{ascending:false}).limit(300),
      supabase.from('material_events').select('id,event_type,created_at,detail,caution_id,actor:profiles!material_events_actor_id_fkey(full_name,re),target:profiles!material_events_target_profile_id_fkey(full_name,re)').eq('unit_id',unit).order('created_at',{ascending:false}).limit(150)
    ]);
    if (itemResult.error || profileResult.error || cautionResult.error || eventResult.error) {
      setError(itemResult.error?.message || profileResult.error?.message || cautionResult.error?.message || eventResult.error?.message || 'Erro ao carregar material.');
    } else {
      setItems((itemResult.data || []) as MaterialItem[]);
      setProfiles((profileResult.data || []) as MilitaryProfile[]);
      setCautions((cautionResult.data || []) as MaterialCaution[]);
      setEvents((eventResult.data || []) as MaterialEvent[]);
      if (!targetProfileId) setTargetProfileId(currentUser.id);
    }
    setLoading(false);
  },[currentUser?.id,targetProfileId]);

  useEffect(() => { void load(); },[load]);

  const activeCautions = useMemo(()=>cautions.filter(c=>c.status==='EM_CAUTELA'),[cautions]);
  const filteredItems = useMemo(()=>{
    const term=search.trim().toLowerCase();
    return items.filter(i=>!term || [i.name,i.category,i.serial_number,i.patrimony_number].some(v=>String(v||'').toLowerCase().includes(term)));
  },[items,search]);
  const filteredCautions = useMemo(()=>{
    const term=search.trim().toLowerCase();
    return cautions.filter(c=>!term || [c.term_number,c.holder?.full_name,c.holder?.re,...(c.lines||[]).map(l=>l.material_item?.name||l.item_snapshot?.name)].some(v=>String(v||'').toLowerCase().includes(term)));
  },[cautions,search]);

  const notify = (message:string, isError=false) => {
    setSuccess(isError?'':message); setError(isError?message:'');
    window.setTimeout(()=>{setSuccess('');setError('');},4500);
  };

  const saveItem = async (e:React.FormEvent) => {
    e.preventDefault();
    if (!isManager || !unitId || !currentUser?.id) return;
    const quantity=Math.floor(Number(itemForm.total_quantity));
    if (!itemForm.name.trim() || !Number.isFinite(quantity) || quantity<1) { notify('Informe o nome e uma quantidade válida.',true); return; }
    setSaving(true);
    const {error:saveError}=await supabase.from('material_items').insert({
      unit_id:unitId,category:itemForm.category,name:itemForm.name.trim(),serial_number:itemForm.serial_number.trim()||null,
      patrimony_number:itemForm.patrimony_number.trim()||null,total_quantity:quantity,condition:itemForm.condition,
      notes:itemForm.notes.trim()||null,created_by:currentUser.id
    });
    setSaving(false);
    if(saveError){notify(saveError.message,true);return;}
    setItemForm({category:'ARMAMENTO',name:'',serial_number:'',patrimony_number:'',total_quantity:'1',condition:'BOM',notes:''});
    setShowItemForm(false); notify('Material cadastrado com sucesso.'); await load();
  };

  const submitCaution = async (e:React.FormEvent) => {
    e.preventDefault();
    if(!targetProfileId || lines.some(l=>!l.material_item_id || l.quantity<1)){notify('Selecione o militar e os materiais/quantidades.',true);return;}
    if(cautionType==='TEMPORARIA'&&!dueAt){notify('Informe a previsão de devolução.',true);return;}
    setSaving(true);
    const {data,error:rpcError}=await supabase.rpc('issue_material_caution',{
      p_profile_id:targetProfileId,p_caution_type:cautionType,p_due_at:cautionType==='TEMPORARIA'?new Date(dueAt).toISOString():null,
      p_notes:cautionNotes.trim()||null,p_lines:lines.map(l=>({material_item_id:l.material_item_id,quantity:Number(l.quantity)}))
    });
    setSaving(false);
    if(rpcError){notify(rpcError.message,true);return;}
    setShowCautionForm(false); setCautionNotes('');setDueAt('');setLines([{material_item_id:'',quantity:1}]); notify('Cautela registrada: '+(data?.term_number||'sucesso')); await load();
  };

  const returnCaution = async (c:MaterialCaution) => {
    if(!window.confirm('Confirmar devolução de todos os materiais do termo '+c.term_number+'?')) return;
    const {error:returnError}=await supabase.rpc('return_material_caution',{p_caution_id:c.id,p_notes:null});
    if(returnError){notify(returnError.message,true);return;}
    notify('Material devolvido e cautela encerrada.'); await load();
  };

  const updateItemStatus = async (item:MaterialItem,status:string) => {
    if(!isManager) return;
    const {error:updateError}=await supabase.from('material_items').update({status,updated_at:new Date().toISOString()}).eq('id',item.id);
    if(updateError){notify(updateError.message,true);return;}
    notify('Situação do material atualizada.'); await load();
  };

  const addLine = () => setLines(prev=>[...prev,{material_item_id:'',quantity:1}]);
  const updateLine = (index:number,field:'material_item_id'|'quantity',value:string|number) => setLines(prev=>prev.map((l,i)=>i===index?(field==='material_item_id'?{...l,material_item_id:String(value)}:{...l,quantity:Number(value)}):l));

  if(loading) return <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center text-sm text-zinc-400">Carregando cadastro de material e militares...</div>;

  return <section className="space-y-5">
    <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-zinc-900 to-zinc-950 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-amber-500/15 p-3 text-amber-400"><Package className="h-6 w-6"/></div>
          <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-400">ROCAM • Seção de Armaria</p><h2 className="text-xl font-extrabold text-white">Controle de Material Bélico</h2><p className="mt-1 text-xs text-zinc-400">Militares sincronizados com o cadastro do Frota ROCAM</p></div>
        </div>
        {isManager&&<button onClick={()=>setShowItemForm(v=>!v)} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-400"><Plus className="h-4 w-4"/> Cadastrar material</button>}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[{label:'Itens cadastrados',value:items.length},{label:'Disponíveis',value:items.filter(i=>i.status==='DISPONIVEL').reduce((n,i)=>n+i.available_quantity,0)},{label:'Em cautela',value:items.reduce((n,i)=>n+i.cautioned_quantity,0)},{label:'Cautelas ativas',value:activeCautions.length}].map(x=><div key={x.label} className="rounded-xl border border-zinc-800 bg-black/25 p-3"><p className="text-[11px] text-zinc-400">{x.label}</p><p className="mt-1 text-2xl font-black text-white">{x.value}</p></div>)}
      </div>
    </div>

    {(error||success)&&<div className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${error?'border-rose-500/40 bg-rose-950/30 text-rose-200':'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'}`}>{error?<AlertTriangle className="h-4 w-4 shrink-0 mt-0.5"/>:<CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5"/>}<span>{error||success}</span><button className="ml-auto" onClick={()=>{setError('');setSuccess('')}}><X className="h-4 w-4"/></button></div>}

    {showItemForm&&isManager&&<form onSubmit={saveItem} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between"><h3 className="font-bold text-white">Novo material</h3><button type="button" onClick={()=>setShowItemForm(false)}><X className="h-4 w-4 text-zinc-400"/></button></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs text-zinc-300">Categoria<select value={itemForm.category} onChange={e=>setItemForm(p=>({...p,category:e.target.value as MaterialCategory}))} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm">{categories.map(c=><option key={c} value={c}>{categoryLabel[c]}</option>)}</select></label>
        <label className="text-xs text-zinc-300">Descrição / modelo<input required value={itemForm.name} onChange={e=>setItemForm(p=>({...p,name:e.target.value}))} placeholder="Ex.: Pistola / colete..." className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm"/></label>
        <label className="text-xs text-zinc-300">Número de série<input value={itemForm.serial_number} onChange={e=>setItemForm(p=>({...p,serial_number:e.target.value}))} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm"/></label>
        <label className="text-xs text-zinc-300">Patrimônio<input value={itemForm.patrimony_number} onChange={e=>setItemForm(p=>({...p,patrimony_number:e.target.value}))} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm"/></label>
        <label className="text-xs text-zinc-300">Quantidade total<input type="number" min="1" required value={itemForm.total_quantity} onChange={e=>setItemForm(p=>({...p,total_quantity:e.target.value}))} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm"/></label>
        <label className="text-xs text-zinc-300">Conservação<select value={itemForm.condition} onChange={e=>setItemForm(p=>({...p,condition:e.target.value}))} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm"><option value="NOVO">Novo</option><option value="BOM">Bom</option><option value="REGULAR">Regular</option><option value="DANIFICADO">Danificado</option></select></label>
      </div>
      <label className="block text-xs text-zinc-300">Observações<textarea value={itemForm.notes} onChange={e=>setItemForm(p=>({...p,notes:e.target.value}))} rows={2} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm"/></label>
      <button disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-zinc-950 disabled:opacity-50"><Save className="h-4 w-4"/>{saving?'Salvando...':'Salvar material'}</button>
    </form>}

    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar material, série, patrimônio ou militar..." className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 pl-9 pr-3 text-sm text-white outline-none focus:border-amber-500"/></div>
      <div className="flex rounded-xl border border-zinc-800 bg-zinc-900 p-1">{[{id:'estoque',label:'Estoque',icon:Package},{id:'cautelas',label:'Cautelas',icon:ClipboardList},{id:'historico',label:'Histórico',icon:History}].map(t=><button key={t.id} onClick={()=>setTab(t.id as any)} className={`rounded-lg px-3 py-2 text-xs font-semibold ${tab===t.id?'bg-zinc-800 text-amber-400':'text-zinc-400 hover:text-white'}`}>{t.label}</button>)}</div>
    </div>

    {tab==='estoque'&&<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {filteredItems.map(item=><article key={item.id} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex items-start justify-between gap-2"><span className="rounded-lg bg-zinc-800 px-2 py-1 text-[10px] font-bold text-amber-300">{categoryLabel[item.category]||item.category}</span>{item.status!=='DISPONIVEL'&&<span className="text-[10px] font-bold text-rose-300">{item.status==='MANUTENCAO'?'EM MANUTENÇÃO':'BAIXADO'}</span>}</div>
        <h3 className="mt-3 font-bold text-white">{item.name}</h3>
        <p className="mt-1 text-xs text-zinc-400">Série: {item.serial_number||'—'} • Patrimônio: {item.patrimony_number||'—'}</p>
        <div className="mt-3 flex items-end justify-between"><div><p className="text-[11px] text-zinc-500">Disponível / total</p><p className="text-xl font-black text-white">{item.status==='DISPONIVEL'?item.available_quantity:0}<span className="text-sm font-medium text-zinc-500"> / {item.total_quantity}</span></p></div><span className="text-[11px] text-zinc-400">{item.condition}</span></div>
        {item.notes&&<p className="mt-2 text-xs text-zinc-500">{item.notes}</p>}
        {isManager&&<select value={item.status} onChange={e=>void updateItemStatus(item,e.target.value)} className="mt-3 w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-300"><option value="DISPONIVEL">Disponível</option><option value="MANUTENCAO">Em manutenção</option><option value="BAIXADO">Baixado</option></select>}
      </article>)}
      {filteredItems.length===0&&<div className="col-span-full rounded-2xl border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-500">Nenhum material encontrado. {isManager?'Cadastre o primeiro item acima.':''}</div>}
    </div>}

    {tab==='cautelas'&&<div className="space-y-3">
      <div className="flex justify-end"><button onClick={()=>{setTargetProfileId(currentUser?.id||'');setShowCautionForm(v=>!v)}} className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"><Plus className="h-4 w-4"/> Emitir cautela</button></div>
      {showCautionForm&&<form onSubmit={submitCaution} className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h3 className="font-bold text-white">Emitir cautela de material</h3>
        <label className="block text-xs text-zinc-300">Militar destinatário<select value={targetProfileId} onChange={e=>setTargetProfileId(e.target.value)} disabled={!isManager} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm">{profiles.map(p=><option key={p.id} value={p.id}>{p.graduacao||''} {p.full_name} • RE {p.re||'—'}</option>)}</select>{!isManager&&<span className="mt-1 block text-[10px] text-zinc-500">Seu usuário está selecionado. Para emitir em nome de outro militar, solicite ao administrador/adjunto.</span>}</label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-zinc-300">Tipo<select value={cautionType} onChange={e=>setCautionType(e.target.value as any)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm"><option value="TEMPORARIA">Temporária</option><option value="PERMANENTE">Permanente</option></select></label>
          {cautionType==='TEMPORARIA'&&<label className="text-xs text-zinc-300">Previsão de devolução<input type="datetime-local" required value={dueAt} onChange={e=>setDueAt(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm"/></label>}
        </div>
        <div className="space-y-2">{lines.map((line,index)=><div key={index} className="grid grid-cols-[1fr_90px_36px] gap-2">
          <select value={line.material_item_id} onChange={e=>updateLine(index,'material_item_id',e.target.value)} required className="min-w-0 rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-xs"><option value="">Selecionar material...</option>{items.filter(i=>i.status==='DISPONIVEL'&&i.available_quantity>0).map(i=><option key={i.id} value={i.id}>{i.name} • disponível {i.available_quantity}</option>)}</select>
          <input type="number" min="1" max={items.find(i=>i.id===line.material_item_id)?.available_quantity||1} value={line.quantity} onChange={e=>updateLine(index,'quantity',Number(e.target.value))} className="rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-xs"/>
          <button type="button" disabled={lines.length===1} onClick={()=>setLines(p=>p.filter((_,i)=>i!==index))} className="rounded-lg border border-zinc-800 text-zinc-500 disabled:opacity-30"><X className="mx-auto h-4 w-4"/></button>
        </div>)}</div>
        <button type="button" onClick={addLine} className="text-xs font-semibold text-amber-400">+ Adicionar outro material</button>
        <label className="block text-xs text-zinc-300">Observações<textarea value={cautionNotes} onChange={e=>setCautionNotes(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-sm"/></label>
        <div className="flex flex-wrap gap-2"><button disabled={saving} className="rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-zinc-950 disabled:opacity-50">{saving?'Registrando...':'Confirmar cautela'}</button><button type="button" onClick={()=>setShowCautionForm(false)} className="rounded-xl border border-zinc-700 px-4 py-2.5 text-xs text-zinc-300">Cancelar</button></div>
      </form>}
      {filteredCautions.map(c=><article key={c.id} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-bold text-amber-400">{c.term_number} • {c.caution_type==='TEMPORARIA'?'TEMPORÁRIA':'PERMANENTE'}</p><h3 className="mt-1 font-bold text-white">{c.holder?.graduacao||''} {c.holder?.full_name||'Militar'} <span className="text-xs font-normal text-zinc-400">RE {c.holder?.re||'—'}</span></h3><p className="mt-1 text-[11px] text-zinc-500">Emitida {dateTime(c.issued_at)} • Devolução prevista {dateTime(c.due_at)}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${c.status==='EM_CAUTELA'?'bg-amber-500/15 text-amber-300':'bg-emerald-500/15 text-emerald-300'}`}>{c.status==='EM_CAUTELA'?'EM CAUTELA':'DEVOLVIDA'}</span></div>
        <div className="mt-3 space-y-1">{(c.lines||[]).map(l=><p key={l.id} className="text-xs text-zinc-300">• {l.quantity} × {l.material_item?.name||l.item_snapshot?.name||'Material'} <span className="text-zinc-500">{l.material_item?.serial_number||l.item_snapshot?.serial_number||''}</span></p>)}</div>
        {c.notes&&<p className="mt-2 text-xs text-zinc-500">{c.notes}</p>}
        {c.status==='EM_CAUTELA'&&(isManager||c.profile_id===currentUser?.id)&&<button onClick={()=>void returnCaution(c)} className="mt-3 inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300"><RotateCcw className="h-3.5 w-3.5"/> Registrar devolução</button>}
      </article>)}
      {filteredCautions.length===0&&<div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-500">Nenhuma cautela encontrada.</div>}
    </div>}

    {tab==='historico'&&<div className="space-y-2">{events.filter(e=>!search||JSON.stringify(e).toLowerCase().includes(search.toLowerCase())).map(e=><div key={e.id} className="flex gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-3"><div className="rounded-lg bg-zinc-800 p-2 text-amber-400"><History className="h-4 w-4"/></div><div className="min-w-0 flex-1"><p className="text-xs font-bold text-white">{e.event_type.replace('_',' ')} {e.detail?.name||''}</p><p className="mt-1 text-[11px] text-zinc-400">{e.actor?.full_name||'Usuário'} • {dateTime(e.created_at)} {e.target?.full_name? ' • Militar: '+e.target.full_name:''}</p>{e.detail?.term_number&&<p className="mt-1 text-[11px] text-amber-300">{e.detail.term_number}</p>}</div></div>)}{events.length===0&&<div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-500">Histórico ainda vazio.</div>}</div>}

    <p className="text-[10px] text-zinc-600">Unidade vinculada: {unitId||'—'} • Acesso protegido pelo login do Frota ROCAM e políticas de segurança do banco.</p>
  </section>;
};
