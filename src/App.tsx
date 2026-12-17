import React, { useState } from 'react';
import { FleetProvider, useFleet } from './context/FleetContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { TeamProvider, useTeam } from './context/TeamContext';
import { LoginScreen } from './components/LoginScreen';
import { PushNotificationSetup } from './components/PushNotificationSetup';
import { DescautelaAlarm, DescautelaAlarmButton } from './components/DescautelaAlarm';
import { Header } from './components/Header';
import { VehicleList } from './components/VehicleList';
import { VehicleChecklistIssuesPanel } from './components/VehicleChecklistIssuesPanel';
import { VehicleModal } from './components/VehicleModal';
import { OdometerModal } from './components/OdometerModal';
import { MaintenanceList } from './components/MaintenanceList';
import { MaintenanceModal } from './components/MaintenanceModal';
import { AlertsView } from './components/AlertsView';
import { DailyReport } from './components/DailyReport';
import { MonthlyReport } from './components/MonthlyReport';
import { CautelaList } from './components/CautelaList';
import { CautelaModal } from './components/CautelaModal';
import { DescautelaModal } from './components/DescautelaModal';
import { DescautelaSelectModal } from './components/DescautelaSelectModal';
import { CautelaDetailModal } from './components/CautelaDetailModal';
import { DatabaseModal } from './components/DatabaseModal';
import { TeamHub } from './components/TeamHub';
import { Vehicle, MaintenanceRecord, MaintenanceCategory, CautelaRecord } from './types';
import { Shield, Bike, Car, AlertTriangle, CheckCircle2, Lock, ArrowRight, ClipboardCheck, Users } from 'lucide-react';

function AppContent() {
  const {
    activeTab,
    setActiveTab,
    activeUnit,
    vehicles,
    allVehicles,
    addVehicle,
    updateVehicle,
    markVehicleDown,
    deleteVehicle,
    updateOdometer,
    addMaintenanceRecord,
    updateMaintenanceRecord,
    cautelas,
    allCautelas,
    addCautela,
    finalizeDescautela,
    deleteCautela,
    stats,
    criticalAlertCount,
  } = useFleet();

  const { isAuthenticated, isLoading, isAdmin, isOperator, currentUser } = useAuth();
  const isMechanic = currentUser?.role === 'MECANICO';
  const { logActivity } = useTeam();

  // Modals state - Vehicles & Maintenance
  const [isVehicleModalOpen, setIsVehicleModalOpen] = useState(false);
  const [vehicleToEdit, setVehicleToEdit] = useState<Vehicle | null>(null);

  const [isOdometerModalOpen, setIsOdometerModalOpen] = useState(false);
  const [vehicleForOdometer, setVehicleForOdometer] = useState<Vehicle | null>(null);

  const [isMaintenanceModalOpen, setIsMaintenanceModalOpen] = useState(false);
  const [recordToEdit, setRecordToEdit] = useState<MaintenanceRecord | null>(null);
  const [initialVehicleId, setInitialVehicleId] = useState<string | undefined>(undefined);
  const [initialCategory, setInitialCategory] = useState<MaintenanceCategory | undefined>(undefined);

  // Modals state - Cautela & Checklist
  const [isCautelaModalOpen, setIsCautelaModalOpen] = useState(false);
  const [vehicleForCautela, setVehicleForCautela] = useState<Vehicle | null>(null);

  const [isDescautelaModalOpen, setIsDescautelaModalOpen] = useState(false);
  const [selectedCautelaForDescautela, setSelectedCautelaForDescautela] = useState<CautelaRecord | null>(null);
  const [isDescautelaSelectOpen, setIsDescautelaSelectOpen] = useState(false);

  const [isCautelaDetailOpen, setIsCautelaDetailOpen] = useState(false);
  const [selectedCautelaForDetail, setSelectedCautelaForDetail] = useState<CautelaRecord | null>(null);

  // Database Management Modal state
  const [isDatabaseModalOpen, setIsDatabaseModalOpen] = useState(false);

  // In-app Toast state (replaces window.alert for iframe compatibility)
  const [appToast, setAppToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'warning' = 'warning') => {
    setAppToast({ message, type });
    setTimeout(() => {
      setAppToast((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  };

  // Handlers - Vehicles
  const handleOpenNewVehicle = () => {
    if (!isAdmin) return;
    setVehicleToEdit(null);
    setIsVehicleModalOpen(true);
  };

  const handleEditVehicle = (vehicle: Vehicle) => {
    if (!isAdmin) return;
    setVehicleToEdit(vehicle);
    setIsVehicleModalOpen(true);
  };

  const handleSaveVehicle = (data: Omit<Vehicle, 'id' | 'dataUltimaAtualizacaoKm'>) => {
    if (!isAdmin) return;
    if (vehicleToEdit) {
      updateVehicle(vehicleToEdit.id, data);
      logActivity({
        tipo: 'SISTEMA',
        titulo: `Viatura Atualizada: ${data.prefixo}`,
        descricao: `${currentUser?.graduacao || ''} ${currentUser?.name || ''} atualizou os dados da viatura ${data.prefixo} (${data.modelo}).`,
        usuarioNome: currentUser?.name || 'Administrador',
        usuarioRE: currentUser?.re || '000.001-0',
        usuarioRole: currentUser?.role || 'ADMIN',
        badge: data.prefixo,
        linkTab: 'frota',
      });
    } else {
      addVehicle(data);
      logActivity({
        tipo: 'SISTEMA',
        titulo: `Nova Viatura Cadastrada: ${data.prefixo}`,
        descricao: `${currentUser?.graduacao || ''} ${currentUser?.name || ''} cadastrou a viatura ${data.prefixo} (${data.modelo}) na frota.`,
        usuarioNome: currentUser?.name || 'Administrador',
        usuarioRE: currentUser?.re || '000.001-0',
        usuarioRole: currentUser?.role || 'ADMIN',
        badge: data.prefixo,
        linkTab: 'frota',
      });
    }
  };

  const handleOpenOdometer = (vehicle: Vehicle) => {
    setVehicleForOdometer(vehicle);
    setIsOdometerModalOpen(true);
  };

  const handleUpdateOdometer = (id: string, newKm: number, observacao?: string) => {
    updateOdometer(id, newKm, observacao);
    const v = vehicles.find((vtr) => vtr.id === id);
    if (v) {
      logActivity({
        tipo: 'HODOMETRO',
        titulo: `Hodômetro Atualizado: ${v.prefixo}`,
        descricao: `${currentUser?.graduacao || ''} ${currentUser?.name || ''} registrou novo km: ${newKm.toLocaleString('pt-BR')} km.`,
        usuarioNome: currentUser?.name || 'Policial Militar',
        usuarioRE: currentUser?.re || '000.001-0',
        usuarioRole: currentUser?.role || 'OPERADOR',
        badge: `${newKm.toLocaleString('pt-BR')} km`,
        linkTab: 'frota',
      });
    }
  };

  // Handlers - Maintenance (Admin only)
  const handleOpenNewMaintenance = () => {
    if (!isAdmin && !isMechanic) return;
    setRecordToEdit(null);
    setInitialVehicleId(undefined);
    setInitialCategory(undefined);
    setIsMaintenanceModalOpen(true);
  };

  const handleOpenMaintenanceForVehicle = (vehicle: Vehicle) => {
    if (!isAdmin && !isMechanic) return;
    setRecordToEdit(null);
    setInitialVehicleId(vehicle.id);
    setInitialCategory(undefined);
    setIsMaintenanceModalOpen(true);
  };

  const handleEditMaintenance = (record: MaintenanceRecord) => {
    if (!isAdmin && !isMechanic) return;
    setRecordToEdit(record);
    setInitialVehicleId(record.viaturaId);
    setInitialCategory(record.categoria);
    setIsMaintenanceModalOpen(true);
  };

  const handleScheduleFromAlert = (viaturaId: string, categoria: MaintenanceCategory) => {
    if (!isAdmin && !isMechanic) return;
    setRecordToEdit(null);
    setInitialVehicleId(viaturaId);
    setInitialCategory(categoria);
    setIsMaintenanceModalOpen(true);
  };

  const handleSaveMaintenance = (data: Omit<MaintenanceRecord, 'id' | 'numeroOS'>) => {
    if (!isAdmin && !isMechanic) return;
    if (recordToEdit) {
      updateMaintenanceRecord(recordToEdit.id, data);
      logActivity({
        tipo: 'MANUTENCAO',
        titulo: `O.S. Atualizada: ${recordToEdit.numeroOS}`,
        descricao: `Status: ${data.status} • Viatura ${data.prefixoViatura} • Responsável: ${data.oficinaResponsavel}.`,
        usuarioNome: currentUser?.name || 'Administrador',
        usuarioRE: currentUser?.re || '000.001-0',
        usuarioRole: currentUser?.role || 'ADMIN',
        badge: recordToEdit.numeroOS,
        linkTab: 'manutencao',
      });
    } else {
      addMaintenanceRecord(data);
      logActivity({
        tipo: 'MANUTENCAO',
        titulo: `Nova O.S. de Manutenção Aberta`,
        descricao: `${data.tipoManutencao} para ${data.prefixoViatura} (${data.categoria}). Oficina: ${data.oficinaResponsavel}.`,
        usuarioNome: currentUser?.name || 'Administrador',
        usuarioRE: currentUser?.re || '000.001-0',
        usuarioRole: currentUser?.role || 'ADMIN',
        badge: data.prefixoViatura,
        linkTab: 'manutencao',
      });
    }
  };

  // Handlers - Cautela & Checklist (Available for both Admin and Operator!)
  const handleOpenNewCautela = (initialVehicle?: Vehicle) => {
    setVehicleForCautela(initialVehicle || null);
    setIsCautelaModalOpen(true);
  };

  const handleSaveCautela = async (cautelaData: Parameters<typeof addCautela>[0]) => {
    const saved = await addCautela(cautelaData);
    if (!saved) {
      showToast('Não foi possível registrar a cautela. A viatura pode já estar cautelada ou o banco de dados recusou o registro. Tente novamente e, se persistir, informe o administrador.', 'error');
      return false;
    }
    showToast('Viatura cautelada com sucesso!', 'success');
    logActivity({
      tipo: 'CAUTELA',
      titulo: `Cautela Iniciada: ${cautelaData.prefixoViatura}`,
      descricao: `${cautelaData.condutorGraduacao} ${cautelaData.condutorNome} (RE ${cautelaData.condutorRE}) retirou viatura para patrulhamento.`,
      usuarioNome: currentUser?.name || cautelaData.condutorNome,
      usuarioRE: currentUser?.re || cautelaData.condutorRE,
      usuarioRole: currentUser?.role || 'OPERADOR',
      badge: cautelaData.prefixoViatura,
      linkTab: 'cautelas',
    });
    return true;
  };

  const handleBaixarViaturaChecklist = async (vehicleId: string, motivo: string) => {
    const finalReason = motivo || 'Avaria constatada durante checklist de inspeção prévia.';

    // Operadores e adjuntos devem usar a RPC autorizada no Supabase.
    // A atualização direta via updateVehicle é bloqueada pelas políticas RLS.
    if (isOperator || currentUser?.role === 'ADJUNTO') {
      const saved = await markVehicleDown(vehicleId, finalReason);
      if (!saved) return;
    } else if (isAdmin || isMechanic) {
      updateVehicle(vehicleId, { status: 'BAIXADA', motivoBaixa: finalReason });
    } else {
      showToast('Seu perfil não tem autorização para baixar viaturas.', 'error');
      return;
    }

    const v = vehicles.find((veh) => veh.id === vehicleId);
    logActivity({
      tipo: 'AVARIA',
      titulo: `Viatura Baixada no Checklist: ${v?.prefixo || 'Viatura'}`,
      descricao: `Status alterado para BAIXADA devido a: ${motivo || 'Defeito detectado no checklist'}. Encaminhada ao quantitativo de baixadas.`,
      usuarioNome: currentUser?.name || 'Policial',
      usuarioRE: currentUser?.re || '000.001-0',
      usuarioRole: currentUser?.role || 'OPERADOR',
      badge: v?.prefixo || 'ROCAM',
      linkTab: 'frota',
    });
  };

  const handleOpenDescautela = (cautela: CautelaRecord) => {
    // Operador comum só pode devolver a viatura vinculada ao próprio RE.
    // Administrador pode regularizar devoluções excepcionais.
    const operadorRE = (currentUser?.re || '').trim().toUpperCase();
    const responsavelRE = (cautela.condutorRE || '').trim().toUpperCase();
    if (!isAdmin && !isMechanic && (!operadorRE || operadorRE !== responsavelRE)) {
      showToast('Acesso negado: somente o responsável pela cautela pode devolver esta viatura. Procure o administrador para regularização.', 'error');
      return;
    }
    if (cautela.status !== 'EM_PATRULHAMENTO') {
      showToast('Esta cautela já foi encerrada ou não está ativa.', 'warning');
      return;
    }
    setSelectedCautelaForDescautela(cautela);
    setIsDescautelaModalOpen(true);
  };

  const handleFinalizeDescautela = async (
    id: string,
    descautelaData: Parameters<typeof finalizeDescautela>[1]
  ) => {
    const saved = await finalizeDescautela(id, descautelaData);
    if (!saved) {
      showToast('Não foi possível concluir a descautela. Verifique a conexão e informe o administrador se o problema persistir.', 'error');
      return false;
    }
    showToast('Viatura descautelada com sucesso!', 'success');
    const c = cautelas.find((item) => item.id === id);
    logActivity({
      tipo: descautelaData.houveAvaria ? 'AVARIA' : 'DESCAUTELA',
      titulo: descautelaData.houveAvaria
        ? `Devolução com Avaria: ${c?.prefixoViatura || 'Viatura'}`
        : `Devolução Finalizada: ${c?.prefixoViatura || 'Viatura'}`,
      descricao: descautelaData.houveAvaria
        ? `Retorno com registro de avaria: "${descautelaData.descricaoAvaria || 'Dano'}" ${descautelaData.baixarViatura ? '(Viatura baixada)' : ''}.`
        : `Turno finalizado com sucesso. Km retorno: ${descautelaData.kmRetorno?.toLocaleString('pt-BR')} km.`,
      usuarioNome: currentUser?.name || 'Recebedor',
      usuarioRE: currentUser?.re || '000.001-0',
      usuarioRole: currentUser?.role || 'OPERADOR',
      badge: c?.prefixoViatura || 'ROCAM',
      linkTab: 'cautelas',
    });
    return true;
  };

  const handleOpenDescautelarSelector = () => {
    const active = cautelas.filter((c) => c.status === 'EM_PATRULHAMENTO');
    if (active.length === 1) {
      handleOpenDescautela(active[0]);
    } else {
      setIsDescautelaSelectOpen(true);
    }
  };

  const handleViewCautelaDetail = (cautela: CautelaRecord) => {
    setSelectedCautelaForDetail(cautela);
    setIsCautelaDetailOpen(true);
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center text-zinc-400 space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 animate-pulse">
          <Shield className="w-6 h-6 animate-spin" />
        </div>
        <p className="text-xs font-mono uppercase tracking-wider text-zinc-400">
          Carregando credenciais e módulo de segurança ROCAM...
        </p>
      </div>
    );
  }

  // Not authenticated: render tactical login screen
  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-amber-500 selection:text-black">
      {/* Header com Navegação e KPIs */}
      <Header
        onOpenNewVehicle={handleOpenNewVehicle}
        onOpenNewMaintenance={handleOpenNewMaintenance}
        onOpenNewCautela={() => handleOpenNewCautela()}
        onOpenDescautelar={handleOpenDescautelarSelector}
        onOpenDatabaseModal={() => {
          if (isAdmin) setIsDatabaseModalOpen(true);
        }}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <PushNotificationSetup currentUser={currentUser} />
        <DescautelaAlarm currentUser={currentUser} cautelas={cautelas} />

        {/* Consulta pública da situação das cautelas para todos os perfis */}
        {activeTab === 'frota' && (
          <section className="mb-6 rounded-2xl border border-emerald-700/40 bg-zinc-900/80 p-4 sm:p-5 shadow-lg">
            <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Users className="h-4 w-4 text-emerald-400" />
                  Viaturas atualmente cauteladas
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Confira o militar responsável por cada viatura em serviço.
                </p>
              </div>
              <span className="w-fit rounded-full border border-emerald-700/50 bg-emerald-950/50 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                {activeUnit === '3_cpm_rocam_mossoro' ? '3ª CPM ROCAM Mossoró' : 'Batalhão ROCAM Natal'}
              </span>
            </div>

            {cautelas.filter((c) => c.status === 'EM_PATRULHAMENTO').length === 0 ? (
              <p className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-4 text-center text-xs text-zinc-400">
                Nenhuma viatura consta cautelada nesta unidade no momento.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {cautelas
                  .filter((c) => c.status === 'EM_PATRULHAMENTO')
                  .sort((a, b) => a.prefixoViatura.localeCompare(b.prefixoViatura, 'pt-BR'))
                  .map((c) => (
                    <div key={c.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-amber-300">{c.prefixoViatura}</span>
                        <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                          Em serviço
                        </span>
                      </div>
                      <p className="mt-2 text-xs font-semibold text-zinc-100">
                        {c.condutorGraduacao} {c.condutorNome}
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-400">
                        RE: {c.condutorRE || 'Não informado'}
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        Saída: {new Date(c.dataHoraSaida).toLocaleString('pt-BR')}
                      </p>
                      {(isAdmin || currentUser?.role === 'ADJUNTO') && (
                        <div className="mt-3">
                          <DescautelaAlarmButton
                            currentUser={currentUser}
                            cautela={c}
                            canManageAlarms={true}
                          />
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </section>
        )}

        {/* Banner Informativo de Perfil Operador */}
        {isOperator && activeTab === 'frota' && (
          <div className="mb-5 p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-700/50 text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md animate-in fade-in duration-200">
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-lg bg-emerald-600 text-zinc-950 font-bold shrink-0">
                <ClipboardCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                  Acesso Operador: {currentUser?.name} (RE: {currentUser?.re})
                </h3>
                <p className="text-[11px] text-emerald-300">
                  Visualize as viaturas disponíveis para patrulhamento. Use <strong>“Cautelar”</strong> para registrar a saída e <strong>“Devolução de Viatura”</strong> ao final do serviço, incluindo checklist e fotos de avarias.
                </p>
              </div>
            </div>
            <button
              onClick={() => handleOpenNewCautela()}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold transition whitespace-nowrap cursor-pointer shadow"
            >
              + Cautelar Viatura
            </button>
          </div>
        )}

        {/* Banner de Alerta Crítico Global se houver vencidos */}
        {criticalAlertCount > 0 && activeTab !== 'alertas' && (
          <div className="mb-6 p-4 rounded-xl bg-rose-950/60 border border-rose-700/60 text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg shadow-rose-950/40 animate-in fade-in duration-200">
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-lg bg-rose-600 text-white">
                <AlertTriangle className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  Atenção: {criticalAlertCount} viatura(s) com manutenção preventiva vencida!
                </h3>
                <p className="text-xs text-rose-300">
                  Quilometragem limite ultrapassada. Risco de avaria mecânica grave ou perda de garantia.
                </p>
              </div>
            </div>
            <button
              onClick={() => setActiveTab('alertas')}
              className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition whitespace-nowrap cursor-pointer"
            >
              Visualizar Alertas Críticos
            </button>
          </div>
        )}

        {/* View Switcher com RBAC Guards */}
        {activeTab === 'frota' && (
          <VehicleList
            onOpenNewVehicle={handleOpenNewVehicle}
            onEditVehicle={handleEditVehicle}
            onOpenOdometer={handleOpenOdometer}
            onOpenMaintenanceForVehicle={handleOpenMaintenanceForVehicle}
            onOpenNewCautelaForVehicle={(v) => handleOpenNewCautela(v)}
            onOpenDescautelaForVehicle={handleOpenDescautela}
          />
        )}

        {activeTab === 'pendencias' && (isAdmin || isMechanic) && (
          <VehicleChecklistIssuesPanel
            vehicles={vehicles}
            currentUserId={currentUser?.id}
            currentUserName={currentUser?.name}
            currentUserRE={currentUser?.re}
          />
        )}

        
        {activeTab === 'visao-adjunto' && currentUser?.role === 'ADJUNTO' && (
          <section className="space-y-5">
            <div className="rounded-2xl border border-amber-500/30 bg-zinc-900 p-5">
              <p className="text-xs font-bold uppercase tracking-widest text-amber-400">Visão administrativa limitada</p>
              <h2 className="mt-1 text-xl font-extrabold text-white">Resumo da frota ROCAM</h2>
              <p className="mt-1 text-sm text-zinc-400">Quantitativos da unidade selecionada e motocicletas em serviço. Não são exibidos detalhes de ordens de serviço ou diagnósticos de manutenção.</p>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                { label: 'Motocicletas na frota', value: vehicles.filter(v => v.tipo === 'MOTOCICLETA').length },
                { label: 'Motocicletas cauteladas', value: cautelas.filter(c => c.status === 'EM_PATRULHAMENTO' && c.tipoViatura === 'MOTOCICLETA').length },
                { label: 'Motocicletas baixadas', value: vehicles.filter(v => v.tipo === 'MOTOCICLETA' && v.status === 'BAIXADA').length },
                { label: 'Em manutenção (total)', value: vehicles.filter(v => v.tipo === 'MOTOCICLETA' && (v.status === 'EM_MANUTENCAO' || v.status === 'MANUTENCAO_EXTERNA')).length },
                { label: 'Em manutenção interna', value: vehicles.filter(v => v.tipo === 'MOTOCICLETA' && v.status === 'EM_MANUTENCAO').length },
                { label: 'Em oficina externa', value: vehicles.filter(v => v.tipo === 'MOTOCICLETA' && v.status === 'MANUTENCAO_EXTERNA').length },
                { label: 'Disponíveis para cautela', value: vehicles.filter(v => v.tipo === 'MOTOCICLETA' && (v.status === 'OPERACIONAL' || v.status === 'RESERVA') && !cautelas.some(c => c.status === 'EM_PATRULHAMENTO' && c.viaturaId === v.id)).length },
                { label: 'Viaturas de 4 rodas cauteladas', value: cautelas.filter(c => c.status === 'EM_PATRULHAMENTO' && c.tipoViatura === 'QUATRO_RODAS').length },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                  <p className="text-xs text-zinc-400">{item.label}</p>
                  <p className="mt-2 text-2xl font-black text-white">{item.value}</p>
                </div>
              ))}
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5">
              <h3 className="mb-3 text-base font-bold text-white">Motocicletas atualmente cauteladas</h3>
              {cautelas.filter(c => c.status === 'EM_PATRULHAMENTO' && c.tipoViatura === 'MOTOCICLETA').length === 0 ? (
                <p className="text-sm text-zinc-400">Nenhuma motocicleta consta cautelada nesta unidade.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="border-b border-zinc-800 text-xs uppercase text-zinc-500">
                      <tr><th className="px-3 py-2">Motocicleta</th><th className="px-3 py-2">Policial responsável</th><th className="px-3 py-2">RE</th><th className="px-3 py-2">Área de patrulhamento</th></tr>
                    </thead>
                    <tbody>
                      {cautelas.filter(c => c.status === 'EM_PATRULHAMENTO' && c.tipoViatura === 'MOTOCICLETA').map(c => (
                        <tr key={c.id} className="border-b border-zinc-800/70">
                          <td className="px-3 py-3 font-semibold text-amber-300">{c.prefixoViatura}</td>
                          <td className="px-3 py-3 text-zinc-200">{c.condutorNome}</td>
                          <td className="px-3 py-3 text-zinc-300">{c.condutorRE}</td>
                          <td className="px-3 py-3 text-zinc-300">{c.areaPatrulhamento || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === 'cautelas' && (
          <CautelaList
            onOpenNewCautela={() => handleOpenNewCautela()}
            onOpenDescautela={handleOpenDescautela}
            onViewCautelaDetail={handleViewCautelaDetail}
          />
        )}

        {activeTab === 'manutencao' && (
          (isAdmin || isMechanic) ? (
            <MaintenanceList
              onOpenNewMaintenance={handleOpenNewMaintenance}
              onEditMaintenance={handleEditMaintenance}
            />
          ) : (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center max-w-lg mx-auto my-12 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 mx-auto flex items-center justify-center">
                <Lock className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Módulo Restrito a Administradores</h3>
                <p className="text-xs text-zinc-400 mt-1">
                  A abertura e edição de Ordens de Serviço (O.S.) é restrita a administradores da Seção de Logística.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('cautelas')}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Ir para Cautela & Checklist
              </button>
            </div>
          )
        )}

        {activeTab === 'alertas' && (
          <AlertsView onScheduleMaintenance={handleScheduleFromAlert} />
        )}

        {activeTab === 'equipe' && (
          <TeamHub />
        )}

        {activeTab === 'relatorio-diario' && (
          <DailyReport
            onOpenDescautela={handleOpenDescautela}
            onViewCautelaDetail={handleViewCautelaDetail}
          />
        )}

        {activeTab === 'relatorio-mensal' && (
          (isAdmin || currentUser?.role === 'ADJUNTO' || isMechanic) ? (
            <MonthlyReport />
          ) : (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center max-w-lg mx-auto my-12 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 mx-auto flex items-center justify-center">
                <Lock className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Relatório Mensal Restrito</h3>
                <p className="text-xs text-zinc-400 mt-1">
                  O fechamento contábil e backups mensais são de acesso exclusivo de Administradores.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('cautelas')}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold rounded-xl transition cursor-pointer"
              >
                Ir para Cautela & Checklist
              </button>
            </div>
          )
        )}
      </main>

      {/* Footer Tático */}
      <footer className="bg-zinc-950 border-t border-zinc-850 py-4 mt-auto no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between text-xs text-zinc-500 gap-2">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-zinc-400">ROCAM</span>
            <span>• Seção de Logística & Manutenção Automotiva</span>
            <span>•</span>
            <span className="text-[11px] font-mono text-zinc-400">
              Conectado: {currentUser?.name} ({currentUser?.role})
            </span>
          </div>
          <div className="font-mono text-[11px] text-zinc-500">
            Frota Monitorada: {stats.total} Viaturas ({stats.motos} Motocicletas • {stats.quatroRodas} 04 Rodas)
          </div>
        </div>
      </footer>

      {/* Gestão da frota e banco de dados: somente administrador */}
      {isAdmin && (
        <>
          <VehicleModal
            isOpen={isVehicleModalOpen}
            onClose={() => setIsVehicleModalOpen(false)}
            onSave={handleSaveVehicle}
            onDelete={(id) => deleteVehicle(id)}
            vehicleToEdit={vehicleToEdit}
          />

          <DatabaseModal
            isOpen={isDatabaseModalOpen}
            onClose={() => setIsDatabaseModalOpen(false)}
          />
        </>
      )}

      {/* O.S. e manutenção: administrador e mecânico */}
      {(isAdmin || isMechanic) && (
        <MaintenanceModal
          isOpen={isMaintenanceModalOpen}
          onClose={() => setIsMaintenanceModalOpen(false)}
          onSave={handleSaveMaintenance}
          vehicles={vehicles}
          recordToEdit={recordToEdit}
          initialVehicleId={initialVehicleId}
          initialCategory={initialCategory}
        />
      )}

      {/* Hodômetro modal */}
      <OdometerModal
        isOpen={isOdometerModalOpen}
        onClose={() => setIsOdometerModalOpen(false)}
        vehicle={vehicleForOdometer}
        onUpdate={handleUpdateOdometer}
      />

      {/* Modals de Cautela & Checklist (Acessíveis por ambos!) */}
      <CautelaModal
        isOpen={isCautelaModalOpen}
        onClose={() => {
          setIsCautelaModalOpen(false);
          setVehicleForCautela(null);
        }}
        vehicles={allVehicles}
        activeCautelas={allCautelas}
        initialVehicleId={vehicleForCautela?.id}
        onSaveCautela={handleSaveCautela}
        onBaixarViatura={handleBaixarViaturaChecklist}
      />

      <DescautelaModal
        isOpen={isDescautelaModalOpen}
        onClose={() => {
          setIsDescautelaModalOpen(false);
          setSelectedCautelaForDescautela(null);
        }}
        cautela={selectedCautelaForDescautela}
        onFinalizeDescautela={handleFinalizeDescautela}
      />

      <DescautelaSelectModal
        isOpen={isDescautelaSelectOpen}
        onClose={() => setIsDescautelaSelectOpen(false)}
        activeCautelas={cautelas.filter((c) => c.status === 'EM_PATRULHAMENTO')}
        onSelectCautela={(c) => {
          setIsDescautelaSelectOpen(false);
          handleOpenDescautela(c);
        }}
        onOpenNewCautela={() => handleOpenNewCautela()}
      />

      <CautelaDetailModal
        isOpen={isCautelaDetailOpen}
        onClose={() => {
          setIsCautelaDetailOpen(false);
          setSelectedCautelaForDetail(null);
        }}
        cautela={selectedCautelaForDetail}
        onOpenDescautela={(c) => {
          setIsCautelaDetailOpen(false);
          handleOpenDescautela(c);
        }}
      />

      {/* In-app Notification Toast */}
      {appToast && (
        <div className="fixed bottom-6 right-6 z-70 max-w-md w-full px-4 animate-in slide-in-from-bottom-5 duration-200">
          <div
            className={`p-4 rounded-2xl border shadow-2xl flex items-center justify-between gap-3 text-sm backdrop-blur-md ${
              appToast.type === 'error'
                ? 'bg-rose-950/90 border-rose-700 text-rose-200'
                : appToast.type === 'warning'
                ? 'bg-amber-950/90 border-amber-700 text-amber-200'
                : 'bg-emerald-950/90 border-emerald-700 text-emerald-200'
            }`}
          >
            <div className="flex items-center space-x-3">
              {appToast.type === 'error' && <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />}
              {appToast.type === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />}
              {appToast.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />}
              <span className="font-medium text-xs leading-relaxed">{appToast.message}</span>
            </div>
            <button
              onClick={() => setAppToast(null)}
              className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <FleetProvider>
        <TeamProvider>
          <AppContent />
        </TeamProvider>
      </FleetProvider>
    </AuthProvider>
  );
}
