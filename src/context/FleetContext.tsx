import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import {
  Vehicle,
  MaintenanceRecord,
  MaintenanceRule,
  MaintenanceAlert,
  VehicleType,
  VehicleStatus,
  CautelaRecord,
  ChecklistItem,
  DamagePhoto,
  MonthlyBackup,
  BackupScheduleConfig,
} from '../types';
import {
  INITIAL_VEHICLES,
  INITIAL_MAINTENANCE_RECORDS,
  INITIAL_RULES
} from '../data/mockData';
import { INITIAL_CAUTELAS } from '../data/defaultChecklist';
import { calculateMaintenanceAlerts } from '../utils/alertEngine';
import {
  getAllMonthlyBackups,
  saveMonthlyBackup,
  deleteMonthlyBackup,
  getBackupScheduleConfig,
  saveBackupScheduleConfig,
  DEFAULT_BACKUP_CONFIG,
} from '../utils/indexedDBStorage';
import {
  buildMonthlyBackup,
  checkShouldRunMonthlyBackup,
  downloadMonthlyBackupFile,
  downloadMonthlySQLDump,
  formatMonthLabel,
} from '../utils/monthlyBackupEngine';

interface FleetContextType {
  vehicles: Vehicle[];
  allVehicles: Vehicle[];
  maintenanceRecords: MaintenanceRecord[];
  rules: MaintenanceRule[];
  cautelas: CautelaRecord[];
  allCautelas: CautelaRecord[];
  activeTab: string;
  setActiveTab: (tab: string) => void;
  activeUnit: 'batalhao_rocam_natal' | '3_cpm_rocam_mossoro';
  setActiveUnit: (unit: 'batalhao_rocam_natal' | '3_cpm_rocam_mossoro') => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  typeFilter: 'TODAS' | VehicleType;
  setTypeFilter: (type: 'TODAS' | VehicleType) => void;
  statusFilter: 'TODOS' | VehicleStatus;
  setStatusFilter: (status: 'TODOS' | VehicleStatus) => void;

  // Actions
  addVehicle: (vehicleData: Omit<Vehicle, 'id' | 'dataUltimaAtualizacaoKm'>) => void;
  updateVehicle: (id: string, updates: Partial<Vehicle>) => Promise<boolean>;
  markVehicleDown: (id: string, reason: string) => Promise<boolean>;
  deleteVehicle: (id: string) => Promise<boolean>;
  updateOdometer: (id: string, newKm: number, observacao?: string) => void;
  
  addMaintenanceRecord: (recordData: Omit<MaintenanceRecord, 'id' | 'numeroOS'>) => void;
  updateMaintenanceRecord: (id: string, updates: Partial<MaintenanceRecord>) => void;
  deleteMaintenanceRecord: (id: string) => void;
  
  // Cautela / Descautela Actions
  addCautela: (cautelaData: Omit<CautelaRecord, 'id' | 'numeroTermo' | 'status'>) => Promise<boolean>;
  finalizeDescautela: (
    id: string,
    descautelaData: {
      dataHoraRetorno: string;
      kmRetorno: number;
      combustivelRetorno: 'RESERVA' | '1/4' | '1/2' | '3/4' | 'CHEIO';
      recebedorNome?: string;
      recebedorRE?: string;
      observacoesRetorno?: string;
      checklistRetorno: ChecklistItem[];
      houveAvaria: boolean;
      descricaoAvaria?: string;
      baixarViatura?: boolean;
      motivoBaixa?: string;
      fotosAvariasRetorno?: DamagePhoto[];
    }
  ) => Promise<void>;
  deleteCautela: (id: string) => void;

  updateRule: (id: string, updates: Partial<MaintenanceRule>) => void;
  resetToDefaultData: () => void;
  clearAllRecords: () => void;
  exportDatabaseJSON: () => void;
  importDatabaseJSON: (jsonStr: string) => boolean;

  // Monthly Backups
  monthlyBackups: MonthlyBackup[];
  backupConfig: BackupScheduleConfig;
  backupNotification: string | null;
  setBackupNotification: (msg: string | null) => void;
  generateMonthlyBackupNow: (mesReferencia?: string, tipo?: 'AUTOMATICO' | 'MANUAL') => Promise<MonthlyBackup>;
  restoreFromMonthlyBackup: (backup: MonthlyBackup) => boolean;
  deleteMonthlyBackupItem: (id: string) => Promise<void>;
  updateBackupConfig: (updates: Partial<BackupScheduleConfig>) => Promise<void>;
  downloadBackupFile: (backup: MonthlyBackup) => void;
  downloadBackupSQL: (backup: MonthlyBackup) => void;

  // Computed
  alerts: MaintenanceAlert[];
  criticalAlertCount: number;
  warningAlertCount: number;
  activeCautelasCount: number;
  stats: {
    total: number;
    motos: number;
    quatroRodas: number;
    operacionais: number;
    baixadas: number;
    emManutencao: number;
    reserva: number;
    taxaProntidao: number;
  };
}

const FleetContext = createContext<FleetContextType | undefined>(undefined);

// Supabase is the single source of truth for shared operational data.
// Do not initialize fleet records from localStorage/mock data: that causes each
// phone/browser to keep a different copy of the fleet.
export const FleetProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState<MaintenanceRecord[]>([]);
  const [rules, setRules] = useState<MaintenanceRule[]>(INITIAL_RULES);
  const [cautelas, setCautelas] = useState<CautelaRecord[]>([]);

  const [activeTab, setActiveTab] = useState<string>('frota');
  const [activeUnit, setActiveUnit] = useState<'batalhao_rocam_natal' | '3_cpm_rocam_mossoro'>(() => {
    try { return localStorage.getItem('rocam_active_unit') === '3_cpm_rocam_mossoro' ? '3_cpm_rocam_mossoro' : 'batalhao_rocam_natal'; } catch { return 'batalhao_rocam_natal'; }
  });
  useEffect(() => { try { localStorage.setItem('rocam_active_unit', activeUnit); } catch {} }, [activeUnit]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<'TODAS' | VehicleType>('TODAS');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | VehicleStatus>('TODOS');

  // Monthly Backups & Database Vault
  const [monthlyBackups, setMonthlyBackups] = useState<MonthlyBackup[]>([]);
  const [backupConfig, setBackupConfig] = useState<BackupScheduleConfig>(DEFAULT_BACKUP_CONFIG);
  const [backupNotification, setBackupNotification] = useState<string | null>(null);

  // Shared Supabase data layer
  const fromDbVehicle = (v: any): Vehicle => ({
    id:v.id,prefixo:v.prefix,placa:v.plate||'',tipo:v.vehicle_type==='viatura_4_rodas'?'QUATRO_RODAS':'MOTOCICLETA',marca:v.brand||'',modelo:v.model||'',ano:v.year||new Date().getFullYear(),kmAtual:v.mileage||0,
    status:v.status==='manutencao_externa'?'MANUTENCAO_EXTERNA':v.status==='manutencao'?'EM_MANUTENCAO':v.status==='indisponivel'?'BAIXADA':v.status==='reserva'?'RESERVA':'OPERACIONAL',
    pelotao:v.pelotao||'ROCAM',batalhao:v.unit_id==='3_cpm_rocam_mossoro'?'3ª CPM ROCAM Mossoró':'Batalhão ROCAM Natal',motivoBaixa:v.motivo_baixa,condutorPadrao:v.condutor_padrao,dataUltimaAtualizacaoKm:v.updated_at?.split('T')[0]||new Date().toISOString().split('T')[0],observacoes:v.notes||''
  });
  const toDbVehicleType = (t: VehicleType) => t === 'QUATRO_RODAS' ? 'viatura_4_rodas' : 'moto';
  const toDbVehicleStatus = (s: VehicleStatus) => s === 'MANUTENCAO_EXTERNA' ? 'manutencao_externa' : s === 'EM_MANUTENCAO' ? 'manutencao' : s === 'BAIXADA' ? 'indisponivel' : s === 'RESERVA' ? 'reserva' : 'disponivel';
  const fromDbCautela = (c:any, fleetVehicles: Vehicle[] = vehicles): CautelaRecord => {
    const vehicle = fleetVehicles.find((v) => v.id === c.vehicle_id);
    return {
      id:c.id,numeroTermo:c.numero_termo,viaturaId:c.vehicle_id,
      prefixoViatura:c.prefixo_viatura||vehicle?.prefixo||'',
      tipoViatura:c.tipo_viatura==='viatura_4_rodas'||vehicle?.tipo==='QUATRO_RODAS'?'QUATRO_RODAS':'MOTOCICLETA',
      modeloViatura:c.modelo_viatura||vehicle?.modelo||'',placaViatura:c.placa_viatura||vehicle?.placa||'',pelotao:c.pelotao||vehicle?.pelotao||'ROCAM',
      dataHoraSaida:c.data_hora_saida,kmSaida:c.km_saida,combustivelSaida:c.combustivel_saida,condutorNome:c.condutor_nome,condutorRE:c.condutor_re,condutorGraduacao:c.condutor_graduacao,encarregadoVtr:c.encarregado_vtr,areaPatrulhamento:c.area_patrulhamento||'',observacoesSaida:c.observacoes_saida,checklistSaida:c.checklist_saida||[],fotosAvariasSaida:c.fotos_saida||[],
      status:c.status==='CONCLUIDA'?'CONCLUIDA':'EM_PATRULHAMENTO',dataHoraRetorno:c.data_hora_retorno,kmRetorno:c.km_retorno,kmPercorrido:c.km_percorrido,combustivelRetorno:c.combustivel_retorno,recebedorNome:c.recebedor_nome,recebedorRE:c.recebedor_re,observacoesRetorno:c.observacoes_retorno,checklistRetorno:c.checklist_retorno||[],houveAvaria:c.houve_avaria,descricaoAvaria:c.descricao_avaria,viaturaBaixadaAposRetorno:c.viatura_baixada,fotosAvariasRetorno:c.fotos_retorno||[]
    };
  };
  const loadSharedFleet = async () => {
    const [vr, mr, cr] = await Promise.all([
      supabase.from('vehicles').select('*').order('prefix'),
      supabase.from('maintenance').select('*').order('opened_at', { ascending: false }),
      supabase.from('cautelas').select('*').order('data_hora_saida', { ascending: false }),
    ]);

    const sharedVehicles = (vr.data || []).map(fromDbVehicle);
    if (vr.error) console.error('Erro ao carregar viaturas do Supabase:', vr.error);
    else setVehicles(sharedVehicles);

    if (mr.error) console.error('Erro ao carregar manutenções do Supabase:', mr.error);
    else setMaintenanceRecords((mr.data || []).map((r: any) => {
      const vehicle = sharedVehicles.find((v) => v.id === r.vehicle_id);
      let parts: any[] = [];
      try {
        parts = Array.isArray(r.parts) ? r.parts : typeof r.parts === 'string' ? JSON.parse(r.parts || '[]') : [];
      } catch {
        parts = [];
      }
      return {
        id:r.id,numeroOS:r.id,viaturaId:r.vehicle_id,prefixoViatura:vehicle?.prefixo||'Viatura não identificada',tipoViatura:vehicle?.tipo||'MOTOCICLETA',
        tipoManutencao:r.maintenance_type==='preventiva'?'PREVENTIVA':'CORRETIVA',categoria:'OUTROS',
        status:r.status==='em_andamento'?'EM_EXECUCAO':r.status==='concluida'?'CONCLUIDA':r.status==='cancelada'?'CANCELADA':r.status==='aberta'?'AGENDADA':'AGENDADA',
        dataEntrada:r.opened_at?.split('T')[0] || '',dataConclusao:r.closed_at?.split('T')[0],kmEntrada:r.mileage||0,
        descricaoProblema:r.description||'',servicosExecutados:r.service_performed||'',pecasSubstituidas:parts,
        tipoOficina:r.workshop_type==='externa'?'EXTERNA':r.workshop_type==='interna'?'INTERNA':undefined,oficinaResponsavel:r.workshop_name||'',mecanicoResponsavel:'',policialSolicitante:'',matriculaRE:'',urgencia:'MEDIA',dataHoraSaidaOficina:r.external_exit_at||undefined,dataHoraRetornoOficina:r.external_return_at||undefined,aguardandoLiberacaoAdmin:!!r.admin_release_pending,liberadoPor:r.admin_released_by||undefined,liberadoEm:r.admin_released_at||undefined
      };
    }));

    if (cr.error) {
      console.error('Erro ao carregar cautelas do Supabase:', cr.error);
    } else {
      // Migração segura de fotos antigas em Base64 para Storage: só substitui o JSON
      // depois que o upload do arquivo foi confirmado. Se falhar, mantém a foto original.
      const migratePhotoField = async (record: any, field: 'fotos_saida' | 'fotos_retorno', moment: 'saida' | 'retorno') => {
        const currentPhotos = Array.isArray(record[field]) ? record[field] : [];
        if (!currentPhotos.some((photo: any) => photo?.dataUrl?.startsWith('data:image/') && !photo.storagePath)) return;
        const migrated: any[] = [];
        for (const photo of currentPhotos) {
          if (!photo?.dataUrl?.startsWith('data:image/') || photo.storagePath) {
            migrated.push(photo);
            continue;
          }
          try {
            const blob = await (await fetch(photo.dataUrl)).blob();
            const path = `legacy/${record.id}/${moment}/${photo.id || crypto.randomUUID()}.jpg`;
            const { error: uploadError } = await supabase.storage.from('rocam-avarias').upload(path, blob, {
              contentType: 'image/jpeg', upsert: true, cacheControl: '3600',
            });
            if (uploadError) throw uploadError;
            const { dataUrl: _oldDataUrl, ...metadata } = photo;
            migrated.push({ ...metadata, storagePath: path });
          } catch (error) {
            console.error('Foto antiga mantida no banco porque a migração falhou:', error);
            migrated.push(photo);
          }
        }
        // Nunca grava uma lista parcial: se qualquer foto antiga falhar, mantém o campo inteiro intacto.
        if (migrated.some((photo, index) => photo?.dataUrl && !photo.storagePath && currentPhotos[index]?.dataUrl)) return;
        const { error: updateError } = await supabase.from('cautelas').update({ [field]: migrated }).eq('id', record.id);
        if (!updateError) record[field] = migrated;
        else console.error('Não foi possível atualizar as referências das fotos migradas:', updateError);
      };
      const records = cr.data || [];
      await Promise.all(records.map(async (record: any) => {
        await migratePhotoField(record, 'fotos_saida', 'saida');
        await migratePhotoField(record, 'fotos_retorno', 'retorno');
      }));
      setCautelas(records.map((c: any) => fromDbCautela(c, sharedVehicles)));
    }
  };

  // Load shared state on startup, in realtime, when the app returns to foreground,
  // and periodically as a fallback for phones with intermittent realtime connections.
  useEffect(() => {
    let alive = true;
    let refreshInFlight = false;

    const refresh = async () => {
      if (!alive || refreshInFlight || document.visibilityState === 'hidden') return;
      refreshInFlight = true;
      try {
        await loadSharedFleet();
      } catch (error) {
        console.error('Falha ao atualizar dados compartilhados do ROCAM FROTA:', error);
      } finally {
        refreshInFlight = false;
      }
    };

    void refresh();

    const channel = supabase
      .channel('rocam-frota-shared-data')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles' }, () => {
        void refresh();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance' }, () => {
        void refresh();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cautelas' }, () => {
        void refresh();
      })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Canal realtime do ROCAM FROTA indisponível; a atualização periódica continuará ativa.');
        }
      });

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const onFocus = () => void refresh();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocus);
    const refreshTimer = window.setInterval(() => void refresh(), 15000);

    return () => {
      alive = false;
      window.clearInterval(refreshTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onFocus);
      void supabase.removeChannel(channel);
    };
  }, []);

  // Actions
  const addVehicle = (vehicleData: Omit<Vehicle, 'id' | 'dataUltimaAtualizacaoKm'>) => {
    const today = new Date().toISOString().split('T')[0];
    const newVehicle: Vehicle = {
      ...vehicleData,
      id: crypto.randomUUID(),
      dataUltimaAtualizacaoKm: today,
    };
    setVehicles((prev) => [newVehicle, ...prev]);
    supabase.from('vehicles').insert({id:newVehicle.id,unit_id:newVehicle.batalhao?.toLowerCase().includes('mossor')?'3_cpm_rocam_mossoro':'batalhao_rocam_natal',vehicle_type:toDbVehicleType(newVehicle.tipo),prefix:newVehicle.prefixo,plate:newVehicle.placa,brand:newVehicle.marca,model:newVehicle.modelo,year:newVehicle.ano,mileage:newVehicle.kmAtual,status:toDbVehicleStatus(newVehicle.status),notes:newVehicle.observacoes||''}).then(({error})=>{if(error)console.error('Erro ao salvar viatura:',error)});
  };

  const updateVehicle = async (id: string, updates: Partial<Vehicle>): Promise<boolean> => {
    const db: Record<string, unknown> = {};
    if (updates.prefixo !== undefined) db.prefix = updates.prefixo;
    if (updates.placa !== undefined) db.plate = updates.placa;
    if (updates.marca !== undefined) db.brand = updates.marca;
    if (updates.modelo !== undefined) db.model = updates.modelo;
    if (updates.ano !== undefined) db.year = updates.ano;
    if (updates.kmAtual !== undefined) db.mileage = updates.kmAtual;
    if (updates.status !== undefined) db.status = toDbVehicleStatus(updates.status);
    if (Object.prototype.hasOwnProperty.call(updates, 'motivoBaixa')) db.motivo_baixa = updates.motivoBaixa ?? null;
    if (updates.observacoes !== undefined) db.notes = updates.observacoes;
    if (updates.batalhao !== undefined) {
      db.unit_id = updates.batalhao.toLowerCase().includes('mossor')
        ? '3_cpm_rocam_mossoro'
        : 'batalhao_rocam_natal';
    }

    if (Object.keys(db).length === 0) return true;

    try {
      // Persist first and request the updated row back. This detects both RLS
      // rejections and silent zero-row updates before changing the local UI.
      const { data, error } = await supabase
        .from('vehicles')
        .update(db)
        .eq('id', id)
        .select('id')
        .maybeSingle();

      if (error) throw error;
      if (!data?.id) {
        throw new Error('O banco de dados não confirmou a atualização da viatura. Verifique as permissões do usuário e tente novamente.');
      }

      setVehicles((prev) => prev.map((vehicle) =>
        vehicle.id === id ? { ...vehicle, ...updates } : vehicle
      ));
      return true;
    } catch (error) {
      console.error('Erro ao atualizar viatura no Supabase:', error);
      const message = error instanceof Error ? error.message : 'Erro desconhecido ao gravar a viatura.';
      window.alert(`Não foi possível atualizar a viatura. Nenhuma alteração foi confirmada. Motivo: ${message}`);
      return false;
    }
  };

  const markVehicleDown = async (id: string, reason: string): Promise<boolean> => {
    const finalReason = reason.trim() || 'Constatada falha operacional / avaria.';
    const { error } = await supabase.rpc('operator_mark_vehicle_down', {
      p_vehicle_id: id,
      p_reason: finalReason,
    });
    if (error) {
      console.error('Erro ao registrar baixa da viatura:', error);
      window.alert(error.message || 'Não foi possível registrar a baixa. Tente novamente ou contate o administrador.');
      return false;
    }
    setVehicles((prev) => prev.map((v) => v.id === id
      ? { ...v, status: 'BAIXADA', motivoBaixa: finalReason }
      : v));
    return true;
  };

  const deleteVehicle = async (id: string): Promise<boolean> => {
    // Preserve the operational history: a vehicle with cautelas or maintenance
    // records cannot be deleted from the fleet.
    const [cautelasResult, maintenanceResult] = await Promise.all([
      supabase.from('cautelas').select('id', { count: 'exact', head: true }).eq('vehicle_id', id),
      supabase.from('maintenance').select('id', { count: 'exact', head: true }).eq('vehicle_id', id),
    ]);

    if (cautelasResult.error || maintenanceResult.error) {
      console.error('Não foi possível verificar o histórico da viatura:', cautelasResult.error || maintenanceResult.error);
      window.alert('Não foi possível verificar o histórico. A viatura não foi excluída.');
      return false;
    }

    const cautelasCount = cautelasResult.count || 0;
    const maintenanceCount = maintenanceResult.count || 0;
    if (cautelasCount > 0 || maintenanceCount > 0) {
      window.alert(
        `A viatura não pode ser excluída porque possui histórico operacional: ${cautelasCount} cautela(s) e ${maintenanceCount} manutenção(ões). Os registros foram preservados. Utilize a opção de baixa/descarga para retirar a viatura da operação.`
      );
      return false;
    }

    const { error } = await supabase.from('vehicles').delete().eq('id', id);
    if (error) {
      console.error('Erro ao excluir viatura:', error);
      window.alert('Não foi possível excluir a viatura. Nenhum registro foi removido.');
      return false;
    }

    setVehicles((prev) => prev.filter((v) => v.id !== id));
    return true;
  };

  const updateOdometer = (id: string, newKm: number, observacao?: string) => {
    const today = new Date().toISOString().split('T')[0];
    setVehicles((prev) =>
      prev.map((v) => {
        if (v.id === id) {
          return {
            ...v,
            kmAtual: newKm,
            dataUltimaAtualizacaoKm: today,
            observacoes: observacao ? `${observacao} | ${v.observacoes || ''}` : v.observacoes,
          };
        }
        return v;
      })
    );
    const db:any={mileage:newKm};
    if(observacao) db.notes = observacao;
    supabase.from('vehicles').update(db).eq('id',id).then(({error})=>{if(error)console.error('Erro ao salvar hodômetro:',error)});
  };

  const addMaintenanceRecord = (recordData: Omit<MaintenanceRecord, 'id' | 'numeroOS'>) => {
    const nextSeq = maintenanceRecords.length + 84;
    const padded = String(nextSeq).padStart(4, '0');
    const currentYear = new Date().getFullYear();
    const numeroOS = `OS-${currentYear}-${padded}`;

    const newRecord: MaintenanceRecord = {
      ...recordData,
      id: crypto.randomUUID(),
      numeroOS,
    };

    setMaintenanceRecords((prev) => [newRecord, ...prev]);
    supabase.auth.getUser().then(({data:{user}})=>{
      if(!user){console.error('Usuário não autenticado para salvar manutenção.');return;}
      const dbStatus = newRecord.status==='EM_EXECUCAO'||newRecord.status==='AGUARDANDO_PECAS'?'em_andamento':newRecord.status==='CONCLUIDA'?'concluida':newRecord.status==='CANCELADA'?'cancelada':'aberta';
      supabase.from('maintenance').insert({id:newRecord.id,vehicle_id:newRecord.viaturaId,reported_by:user.id,maintenance_type:newRecord.tipoManutencao==='PREVENTIVA'?'preventiva':'corretiva',status:dbStatus,mileage:newRecord.kmEntrada,description:newRecord.descricaoProblema,service_performed:newRecord.servicosExecutados,parts:JSON.stringify(newRecord.pecasSubstituidas||[]),opened_at:newRecord.dataEntrada,workshop_type:newRecord.tipoOficina==='EXTERNA'?'externa':'interna',workshop_name:newRecord.oficinaResponsavel,external_exit_at:newRecord.dataHoraSaidaOficina||null,external_return_at:newRecord.dataHoraRetornoOficina||null,admin_release_pending:!!newRecord.aguardandoLiberacaoAdmin,admin_released_by:newRecord.liberadoPor||null,admin_released_at:newRecord.liberadoEm||null}).then(({error})=>{if(error)console.error('Erro ao salvar manutenção:',error)});
    });

    // Also update vehicle status and km if relevant
    const vehicle = vehicles.find((v) => v.id === recordData.viaturaId);
    if (vehicle) {
      const updates: Partial<Vehicle> = {};
      if (recordData.status === 'EM_EXECUCAO' || recordData.status === 'AGUARDANDO_PECAS') {
        updates.status = recordData.tipoOficina === 'EXTERNA' ? 'MANUTENCAO_EXTERNA' : 'EM_MANUTENCAO';
        updates.motivoBaixa = recordData.descricaoProblema;
      } else if (recordData.status === 'CONCLUIDA' && (vehicle.status === 'EM_MANUTENCAO' || vehicle.status === 'MANUTENCAO_EXTERNA')) {
        updates.status = 'OPERACIONAL';
        updates.motivoBaixa = undefined;
      }
      if (recordData.kmEntrada > vehicle.kmAtual) {
        updates.kmAtual = recordData.kmEntrada;
        updates.dataUltimaAtualizacaoKm = recordData.dataEntrada;
      }
      if (Object.keys(updates).length > 0) {
        updateVehicle(vehicle.id, updates);
      }
    }
  };

  const updateMaintenanceRecord = (id: string, updates: Partial<MaintenanceRecord>) => {
    const db:any={}; if(updates.status!==undefined)db.status=updates.status==='EM_EXECUCAO'||updates.status==='AGUARDANDO_PECAS'?'em_andamento':updates.status==='CONCLUIDA'?'concluida':updates.status==='CANCELADA'?'cancelada':'aberta';if(updates.kmEntrada!==undefined)db.mileage=updates.kmEntrada;if(updates.descricaoProblema!==undefined)db.description=updates.descricaoProblema;if(updates.servicosExecutados!==undefined)db.service_performed=updates.servicosExecutados;if(updates.dataConclusao!==undefined)db.closed_at=updates.dataConclusao;if(updates.tipoOficina!==undefined)db.workshop_type=updates.tipoOficina==='EXTERNA'?'externa':'interna';if(updates.oficinaResponsavel!==undefined)db.workshop_name=updates.oficinaResponsavel;if(updates.dataHoraSaidaOficina!==undefined)db.external_exit_at=updates.dataHoraSaidaOficina||null;if(updates.dataHoraRetornoOficina!==undefined)db.external_return_at=updates.dataHoraRetornoOficina||null;if(updates.aguardandoLiberacaoAdmin!==undefined)db.admin_release_pending=updates.aguardandoLiberacaoAdmin;if(updates.liberadoPor!==undefined)db.admin_released_by=updates.liberadoPor||null;if(updates.liberadoEm!==undefined)db.admin_released_at=updates.liberadoEm||null;
    if(Object.keys(db).length)supabase.from('maintenance').update(db).eq('id',id).then(({error})=>{if(error)console.error(error)});
    setMaintenanceRecords((prev) =>
      prev.map((r) => {
        if (r.id === id) {
          const updated = { ...r, ...updates };
          // Concluir a ordem de serviço não libera a viatura automaticamente.
          // A liberação deve passar pelo fluxo de confirmação e descrição do reparo em VehicleList.
          return updated;
        }
        return r;
      })
    );
  };

  const deleteMaintenanceRecord = (id: string) => {
    setMaintenanceRecords((prev) => prev.filter((r) => r.id !== id));
    supabase.from('maintenance').delete().eq('id',id).then(({error})=>{if(error)console.error(error)});
  };

  // Cautela Actions
  const addCautela = async (cautelaData: Omit<CautelaRecord, 'id' | 'numeroTermo' | 'status'>): Promise<boolean> => {
    // Impede que a mesma pessoa mantenha mais de uma viatura em cautela ativa.
    const normalizedRE = (cautelaData.condutorRE || '').trim().toUpperCase();
    const userActiveCautela = cautelas.some(
      (c) => c.status === 'EM_PATRULHAMENTO' &&
        (c.condutorRE || '').trim().toUpperCase() === normalizedRE
    );
    if (userActiveCautela) {
      console.warn(`Cautela bloqueada: RE ${normalizedRE} já possui uma viatura em cautela ativa.`);
      return false;
    }

    // Bloqueio local rápido para UX: não permite cautelar novamente a mesma viatura.
    const activeCautelaExists = cautelas.some(
      (c) => c.viaturaId === cautelaData.viaturaId && c.status === 'EM_PATRULHAMENTO'
    );
    if (activeCautelaExists) {
      console.warn(`Tentativa bloqueada: Viatura ${cautelaData.prefixoViatura} já possui cautela ativa.`);
      return false;
    }

    // O número do termo é reservado no banco com operação atômica.
    // Não usar cautelas.length: históricos incompletos e acessos simultâneos
    // podem gerar um número já existente e bloquear o INSERT por UNIQUE.
    const { data: numeroTermoGerado, error: numeroTermoError } = await supabase.rpc('next_cautela_numero_termo');
    if (numeroTermoError || typeof numeroTermoGerado !== 'string' || !numeroTermoGerado) {
      console.error('Não foi possível gerar um número exclusivo para a cautela:', numeroTermoError);
      return false;
    }

    const newRecord: CautelaRecord = {
      ...cautelaData,
      id: crypto.randomUUID(),
      numeroTermo: numeroTermoGerado,
      status: 'EM_PATRULHAMENTO',
    };

    const cautelaVehicle = vehicles.find((v) => v.id === cautelaData.viaturaId);
    if (!cautelaVehicle) {
      console.error('Cautela bloqueada: viatura selecionada não encontrada na frota compartilhada.');
      return false;
    }
    const cautelaUnitId = (cautelaVehicle.batalhao || '').toLocaleLowerCase().includes('mossor')
      ? '3_cpm_rocam_mossoro'
      : 'batalhao_rocam_natal';

    const { error } = await supabase.from('cautelas').insert({
      id:newRecord.id,numero_termo:newRecord.numeroTermo,vehicle_id:newRecord.viaturaId,unit_id:cautelaUnitId,data_hora_saida:newRecord.dataHoraSaida,
      km_saida:newRecord.kmSaida,combustivel_saida:newRecord.combustivelSaida,condutor_nome:newRecord.condutorNome,condutor_re:newRecord.condutorRE,
      condutor_graduacao:newRecord.condutorGraduacao,encarregado_vtr:newRecord.encarregadoVtr,area_patrulhamento:newRecord.areaPatrulhamento||null,observacoes_saida:newRecord.observacoesSaida,
      checklist_saida:newRecord.checklistSaida||[],fotos_saida:newRecord.fotosAvariasSaida||[],status:newRecord.status
    });

    if (error) {
      if (error.code === '23505') {
        console.warn(`Cautela concorrente bloqueada: Viatura ${cautelaData.prefixoViatura} já foi cautelada por outro operador.`);
      } else {
        console.error('Erro ao salvar cautela:', error);
      }
      return false;
    }

    setCautelas((prev) => [newRecord, ...prev]);

    // Cada AVARIA do checklist vira uma pendência permanente vinculada à viatura.
    // Não altera a situação operacional: registrar uma alteração não é dar baixa.
    const vehicle = cautelaVehicle;
    const flaggedItems = (newRecord.checklistSaida || []).filter((item) => !item.conforme);
    if (vehicle && flaggedItems.length > 0) {
      const [{ data: authData }, { data: existingIssues, error: issuesReadError }] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from('vehicle_checklist_issues')
          .select('checklist_item_id')
          .eq('vehicle_id', vehicle.id)
          .eq('status', 'PENDENTE'),
      ]);
      const { data: creatorProfile } = authData.user
        ? await supabase.from('profiles').select('full_name, re').eq('id', authData.user.id).maybeSingle()
        : { data: null };
      if (issuesReadError) {
        console.error('Cautela salva, mas não foi possível consultar alterações pendentes:', issuesReadError);
      } else {
        const pendingIds = new Set((existingIssues || []).map((issue: any) => issue.checklist_item_id));
        const unitId = (vehicle.batalhao || '').toLocaleLowerCase().includes('mossor')
          ? '3_cpm_rocam_mossoro'
          : 'batalhao_rocam_natal';
        const issueRows = flaggedItems
          .filter((item) => !pendingIds.has(item.id))
          .map((item) => {
            const matchingPhotos = (newRecord.fotosAvariasSaida || []).filter((photo) => photo.itemChecklistId === item.id);
            return {
              vehicle_id: vehicle.id,
              unit_id: unitId,
              source_cautela_id: newRecord.id,
              source_numero_termo: newRecord.numeroTermo,
              checklist_item_id: item.id,
              item: item.item,
              observation: item.observacao || null,
              photos: matchingPhotos.length ? matchingPhotos : (newRecord.fotosAvariasSaida || []),
              status: 'PENDENTE',
              created_by: authData.user?.id || null,
              created_by_name: creatorProfile?.full_name || null,
              created_by_re: creatorProfile?.re || null,
            };
          });
        if (issueRows.length > 0) {
          const { error: issueInsertError } = await supabase.from('vehicle_checklist_issues').insert(issueRows);
          if (issueInsertError) console.error('Cautela registrada, mas houve falha ao salvar alterações persistentes:', issueInsertError);
        }
      }
    }

    if (vehicle && cautelaData.kmSaida > vehicle.kmAtual) {
      updateOdometer(vehicle.id, cautelaData.kmSaida, `Saída em Cautela ${newRecord.numeroTermo}`);
    }

    return true;
  };

  const finalizeDescautela = async (
    id: string,
    descautelaData: {
      dataHoraRetorno: string;
      kmRetorno: number;
      combustivelRetorno: 'RESERVA' | '1/4' | '1/2' | '3/4' | 'CHEIO';
      recebedorNome?: string;
      recebedorRE?: string;
      observacoesRetorno?: string;
      checklistRetorno: ChecklistItem[];
      houveAvaria: boolean;
      descricaoAvaria?: string;
      baixarViatura?: boolean;
      motivoBaixa?: string;
      fotosAvariasRetorno?: DamagePhoto[];
    }
  ): Promise<boolean> => {
    const currentCautela = cautelas.find((c) => c.id === id);
    if (!currentCautela) {
      console.error('Cautela não encontrada para concluir a descautela.');
      return false;
    }
    const dbUpdate = {
      status:'CONCLUIDA',data_hora_retorno:descautelaData.dataHoraRetorno,km_retorno:descautelaData.kmRetorno,
      km_percorrido:Math.max(0,descautelaData.kmRetorno-currentCautela.kmSaida),
      combustivel_retorno:descautelaData.combustivelRetorno,recebedor_nome:descautelaData.recebedorNome,recebedor_re:descautelaData.recebedorRE,
      observacoes_retorno:descautelaData.observacoesRetorno,checklist_retorno:descautelaData.checklistRetorno||[],houve_avaria:descautelaData.houveAvaria,
      descricao_avaria:descautelaData.descricaoAvaria,viatura_baixada:descautelaData.baixarViatura||false,fotos_retorno:descautelaData.fotosAvariasRetorno||[]
    };
    const { error: cautelaUpdateError } = await supabase.from('cautelas').update(dbUpdate).eq('id', id);
    if (cautelaUpdateError) {
      console.error('Erro ao salvar devolução da cautela no Supabase:', cautelaUpdateError);
      return false;
    }

    // Atualiza o hodômetro por uma função segura no banco.
    // Operadores/adjuntos só podem atualizar a viatura da própria cautela concluída.
    const motivoBaixa = descautelaData.motivoBaixa
      || descautelaData.descricaoAvaria
      || 'Avaria constatada no retorno da cautela.';
    const { error: vehicleUpdateError } = await supabase.rpc('finalize_cautela_vehicle_update', {
      p_cautela_id: id,
      p_km_retorno: descautelaData.kmRetorno,
      p_baixar_viatura: !!descautelaData.baixarViatura,
      p_motivo_baixa: descautelaData.baixarViatura ? motivoBaixa : null,
    });

    if (vehicleUpdateError) {
      console.error('Devolução salva, mas houve falha ao atualizar a quilometragem da viatura:', vehicleUpdateError);
      window.alert(`A devolução foi registrada, mas a quilometragem da viatura não foi atualizada: ${vehicleUpdateError.message}. Avise o administrador.`);
      return false;
    }

    setCautelas((prev) => prev.map((c) => c.id === id ? {
      ...c,
      status: 'CONCLUIDA',
      dataHoraRetorno: descautelaData.dataHoraRetorno,
      kmRetorno: descautelaData.kmRetorno,
      kmPercorrido: Math.max(0, descautelaData.kmRetorno - c.kmSaida),
      combustivelRetorno: descautelaData.combustivelRetorno,
      recebedorNome: descautelaData.recebedorNome,
      recebedorRE: descautelaData.recebedorRE,
      observacoesRetorno: descautelaData.observacoesRetorno,
      checklistRetorno: descautelaData.checklistRetorno,
      houveAvaria: descautelaData.houveAvaria,
      descricaoAvaria: descautelaData.descricaoAvaria,
      viaturaBaixadaAposRetorno: descautelaData.baixarViatura || false,
      fotosAvariasRetorno: descautelaData.fotosAvariasRetorno,
    } : c));

    setVehicles((prev) => prev.map((vehicle) => {
      if (vehicle.id !== currentCautela.viaturaId) return vehicle;
      return {
        ...vehicle,
        kmAtual: descautelaData.kmRetorno,
        dataUltimaAtualizacaoKm: descautelaData.dataHoraRetorno.split('T')[0],
        ...(descautelaData.baixarViatura
          ? { status: 'BAIXADA' as const, motivoBaixa }
          : {}),
      };
    }));
    return true;
  };

  const deleteCautela = (id: string) => {
    setCautelas((prev) => prev.filter((c) => c.id !== id));
    supabase.from('cautelas').delete().eq('id',id).then(({error})=>{if(error)console.error('Erro ao excluir cautela:',error)});
  };

  const updateRule = (id: string, updates: Partial<MaintenanceRule>) => {
    setRules((prev) =>
      prev.map((rule) => (rule.id === id ? { ...rule, ...updates } : rule))
    );
  };

  const clearAllRecords = () => {
    setMaintenanceRecords([]);
    setCautelas([]);
    setVehicles((prev) =>
      prev.map((v) =>
        v.status === 'EM_MANUTENCAO' || v.status === 'BAIXADA'
          ? { ...v, status: 'OPERACIONAL', motivoBaixa: undefined }
          : v
      )
    );
    // Shared records are maintained in Supabase; localStorage is intentionally unused.
  };

  const resetToDefaultData = () => {
    setVehicles(INITIAL_VEHICLES);
    setMaintenanceRecords(INITIAL_MAINTENANCE_RECORDS);
    setRules(INITIAL_RULES);
    setCautelas(INITIAL_CAUTELAS);
    // Resetting operational data should be done through the shared database tools.
  };

  const exportDatabaseJSON = () => {
    const data = {
      exportDate: new Date().toISOString(),
      vehicles,
      maintenanceRecords,
      rules,
      cautelas,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rocam_frota_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importDatabaseJSON = (jsonStr: string): boolean => {
    try {
      const data = JSON.parse(jsonStr);
      if (Array.isArray(data.vehicles) && Array.isArray(data.maintenanceRecords)) {
        setVehicles(data.vehicles);
        setMaintenanceRecords(data.maintenanceRecords);
        if (Array.isArray(data.rules)) {
          setRules(data.rules);
        }
        if (Array.isArray(data.cautelas)) {
          setCautelas(data.cautelas);
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  // Load monthly backups vault & check scheduled auto-backup on mount
  useEffect(() => {
    let isMounted = true;
    async function initMonthlyBackups() {
      try {
        const [loadedBackups, loadedConfig] = await Promise.all([
          getAllMonthlyBackups(),
          getBackupScheduleConfig(),
        ]);
        if (!isMounted) return;
        setMonthlyBackups(loadedBackups);
        setBackupConfig(loadedConfig);

        // Check if an automated monthly backup needs to run
        const check = checkShouldRunMonthlyBackup(loadedConfig, loadedBackups);
        if (check.shouldRun && check.targetMonth) {
          const autoBackup = buildMonthlyBackup(
            check.targetMonth,
            'AUTOMATICO',
            vehicles,
            maintenanceRecords,
            rules,
            cautelas
          );
          await saveMonthlyBackup(autoBackup);
          const updatedConfig: BackupScheduleConfig = {
            ...loadedConfig,
            ultimoBackupAutomatico: new Date().toISOString(),
            ultimoMesBackupAutomatico: check.targetMonth,
          };
          await saveBackupScheduleConfig(updatedConfig);
          if (isMounted) {
            setBackupConfig(updatedConfig);
            setMonthlyBackups((prev) => [autoBackup, ...prev.filter((b) => b.id !== autoBackup.id)]);
            if (loadedConfig.notificarNovoBackup) {
              setBackupNotification(
                `Backup mensal de ${formatMonthLabel(check.targetMonth)} gerado e arquivado com sucesso no banco de dados!`
              );
            }
          }
        }
      } catch (err) {
        console.warn('Erro ao carregar cofre de backups mensais', err);
      }
    }

    initMonthlyBackups();
    return () => {
      isMounted = false;
    };
  }, []);

  const generateMonthlyBackupNow = async (
    mesReferencia?: string,
    tipo: 'AUTOMATICO' | 'MANUAL' = 'MANUAL'
  ): Promise<MonthlyBackup> => {
    const today = new Date();
    const targetMonth =
      mesReferencia || `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const newBackup = buildMonthlyBackup(
      targetMonth,
      tipo,
      vehicles,
      maintenanceRecords,
      rules,
      cautelas
    );
    await saveMonthlyBackup(newBackup);
    setMonthlyBackups((prev) => [newBackup, ...prev.filter((b) => b.id !== newBackup.id)]);
    setBackupNotification(`Backup de ${newBackup.labelMes} salvo com sucesso no banco de dados!`);
    return newBackup;
  };

  const restoreFromMonthlyBackup = (backup: MonthlyBackup): boolean => {
    try {
      if (backup && backup.dados) {
        if (Array.isArray(backup.dados.vehicles)) {
          setVehicles(backup.dados.vehicles);
        }
        if (Array.isArray(backup.dados.maintenanceRecords)) {
          setMaintenanceRecords(backup.dados.maintenanceRecords);
        }
        if (Array.isArray(backup.dados.rules)) {
          setRules(backup.dados.rules);
        }
        if (Array.isArray(backup.dados.cautelas)) {
          setCautelas(backup.dados.cautelas);
        }
        setBackupNotification(`Banco de dados restaurado com sucesso a partir do backup de ${backup.labelMes}.`);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const deleteMonthlyBackupItem = async (id: string): Promise<void> => {
    await deleteMonthlyBackup(id);
    setMonthlyBackups((prev) => prev.filter((b) => b.id !== id));
  };

  const updateBackupConfig = async (updates: Partial<BackupScheduleConfig>): Promise<void> => {
    const updated = { ...backupConfig, ...updates };
    setBackupConfig(updated);
    await saveBackupScheduleConfig(updated);
  };

  const downloadBackupFile = (backup: MonthlyBackup): void => {
    downloadMonthlyBackupFile(backup);
  };

  const downloadBackupSQL = (backup: MonthlyBackup): void => {
    downloadMonthlySQLDump(backup);
  };

  // Alerts
  const alerts = useMemo(() => {
    return calculateMaintenanceAlerts(vehicles, maintenanceRecords, rules);
  }, [vehicles, maintenanceRecords, rules]);

  const criticalAlertCount = useMemo(() => {
    return alerts.filter((a) => a.severidade === 'CRITICO').length;
  }, [alerts]);

  const warningAlertCount = useMemo(() => {
    return alerts.filter((a) => a.severidade === 'ATENCAO').length;
  }, [alerts]);

  const activeCautelasCount = useMemo(() => {
    return cautelas.filter((c) => c.status === 'EM_PATRULHAMENTO').length;
  }, [cautelas]);

  const unitVehicles = useMemo(() => vehicles.filter(v => activeUnit === '3_cpm_rocam_mossoro' ? v.batalhao?.toLowerCase().includes('mossor') : !v.batalhao?.toLowerCase().includes('mossor')), [vehicles, activeUnit]);
  const unitVehicleIds = useMemo(() => new Set(unitVehicles.map(v => v.id)), [unitVehicles]);
  const unitCautelas = useMemo(() => cautelas.filter(c => unitVehicleIds.has(c.viaturaId)), [cautelas, unitVehicleIds]);
  const unitMaintenanceRecords = useMemo(() => maintenanceRecords.filter(m => unitVehicleIds.has(m.viaturaId)), [maintenanceRecords, unitVehicleIds]);
  const unitAlerts = useMemo(() => alerts.filter(a => unitVehicleIds.has(a.viaturaId)), [alerts, unitVehicleIds]);

  // Stats
  const stats = useMemo(() => {
    const total = unitVehicles.length;
    const motos = unitVehicles.filter((v) => v.tipo === 'MOTOCICLETA').length;
    const quatroRodas = unitVehicles.filter((v) => v.tipo === 'QUATRO_RODAS').length;
    const operacionais = unitVehicles.filter((v) => v.status === 'OPERACIONAL').length;
    const baixadas = unitVehicles.filter((v) => v.status === 'BAIXADA').length;
    const emManutencao = unitVehicles.filter((v) => v.status === 'EM_MANUTENCAO' || v.status === 'MANUTENCAO_EXTERNA').length;
    const reserva = unitVehicles.filter((v) => v.status === 'RESERVA').length;
    const taxaProntidao = total > 0 ? Math.round(((operacionais + reserva) / total) * 100) : 0;

    return {
      total,
      motos,
      quatroRodas,
      operacionais,
      baixadas,
      emManutencao,
      reserva,
      taxaProntidao,
    };
  }, [unitVehicles]);

  return (
    <FleetContext.Provider
      value={{
        vehicles: unitVehicles,
        allVehicles: vehicles,
        maintenanceRecords: unitMaintenanceRecords,
        rules,
        cautelas: unitCautelas,
        allCautelas: cautelas,
        activeTab,
        setActiveTab,
        activeUnit,
        setActiveUnit,
        searchQuery,
        setSearchQuery,
        typeFilter,
        setTypeFilter,
        statusFilter,
        setStatusFilter,
        addVehicle,
        updateVehicle,
        markVehicleDown,
        deleteVehicle,
        updateOdometer,
        addMaintenanceRecord,
        updateMaintenanceRecord,
        deleteMaintenanceRecord,
        addCautela,
        finalizeDescautela,
        deleteCautela,
        updateRule,
        resetToDefaultData,
        clearAllRecords,
        exportDatabaseJSON,
        importDatabaseJSON,
        monthlyBackups,
        backupConfig,
        backupNotification,
        setBackupNotification,
        generateMonthlyBackupNow,
        restoreFromMonthlyBackup,
        deleteMonthlyBackupItem,
        updateBackupConfig,
        downloadBackupFile,
        downloadBackupSQL,
        alerts: unitAlerts,
        criticalAlertCount: unitAlerts.filter(a => a.severidade === 'CRITICO').length,
        warningAlertCount: unitAlerts.filter(a => a.severidade === 'ATENCAO').length,
        activeCautelasCount: unitCautelas.filter(c => c.status === 'EM_PATRULHAMENTO').length,
        stats,
      }}
    >
      {children}
    </FleetContext.Provider>
  );
};

export const useFleet = () => {
  const context = useContext(FleetContext);
  if (!context) {
    throw new Error('useFleet must be used within a FleetProvider');
  }
  return context;
};
