import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useFleet } from '../context/FleetContext';
import { CautelaRecord, UserProfile, UserRole } from '../types';
import {
  X,
  Users,
  UserPlus,
  Shield,
  ClipboardCheck,
  KeyRound,
  Trash2,
  Power,
  CheckCircle2,
  AlertTriangle,
  Search,
  Lock,
  Eye,
  EyeOff,
  CheckSquare,
  Square,
  Mail,
  Copy,
  Clock,
  Wrench,
  Upload,
  FileText,
  History
} from 'lucide-react';

interface UserManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'list' | 'pending' | 'create';
}

const MILITARY_RANKS = [
  'SD PM',
  'CB PM',
  '3º SGT PM',
  '2º SGT PM',
  '1º SGT PM',
  'SUBTEN PM',
  '2º TEN PM',
  '1º TEN PM',
  'CAP PM',
  'MAJ PM',
  'TEN CEL PM',
  'CEL PM',
];

export const UserManagementModal: React.FC<UserManagementModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'list',
}) => {
  const { cautelas } = useFleet();
  const {
    users,
    currentUser,
    createUser,
    deleteUser,
    deleteMultipleUsers,
    toggleUserActive,
    updateUser,
    changePassword,
    reset3CpmPasswords,
    approveUser,
    rejectUser,
    pendingUsers,
    pendingApprovalsCount,
    sendPasswordRecoveryEmail,
    generatePasswordRecoveryLink,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<'list' | 'pending' | 'create' | 'bulk'>(initialTab);
  const [bulkRowsText, setBulkRowsText] = useState('');
  const [bulkResult, setBulkResult] = useState<string[]>([]);
  const [bulkPdfName, setBulkPdfName] = useState('');
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [isBulkResettingPasswords, setIsBulkResettingPasswords] = useState(false);
  const [bulkPdfError, setBulkPdfError] = useState('');

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const [searchTerm, setSearchTerm] = useState('');
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Multi-selection & batch delete state
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [isBatchDeleteModalOpen, setIsBatchDeleteModalOpen] = useState(false);
  const [pageSize, setPageSize] = useState<number | 'ALL'>(25);

  // New user form state
  const [formName, setFormName] = useState('');
  const [formGraduacao, setFormGraduacao] = useState('CB PM');
  const [formRE, setFormRE] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPelotao, setFormPelotao] = useState('1º Pelotão ROCAM');
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState<UserRole>('OPERADOR');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newUserPassword, setNewUserPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [userToEdit, setUserToEdit] = useState<UserProfile | null>(null);
  const [historyUser, setHistoryUser] = useState<UserProfile | null>(null);
  const [editForm, setEditForm] = useState({ name: '', graduacao: '', re: '', email: '', username: '', pelotao: '', role: 'OPERADOR' as UserRole });

  // Pending user approval & rejection state
  const [userToReject, setUserToReject] = useState<UserProfile | null>(null);
  const [rejectMotivo, setRejectMotivo] = useState('');
  const [approvalRoleMap, setApprovalRoleMap] = useState<Record<string, UserRole>>({});

  // Delete User Confirmation Modal state (requires Admin Password)
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);
  const [deleteAdminPassword, setDeleteAdminPassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [recoveryActionUserId, setRecoveryActionUserId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Filters & Pagination state
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'ADMIN' | 'OPERADOR' | 'ADJUNTO' | 'MECANICO' | 'PENDING' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  if (!isOpen) return null;

  const otherUsers = users.filter((u) => u.id !== currentUser?.id);
  const normalizeRE = (value?: string) => (value || '').replace(/\\D/g, '');
  const individualCautelas: CautelaRecord[] = historyUser
    ? cautelas.filter((c) => normalizeRE(c.condutorRE) === normalizeRE(historyUser.re))
      .sort((a, b) => new Date(b.dataHoraSaida).getTime() - new Date(a.dataHoraSaida).getTime())
    : [];
  const operatorUsers = users.filter((u) => u.role === 'OPERADOR' && u.id !== currentUser?.id);

  const showToast = (text: string, type: 'success' | 'error') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleSendRecoveryEmail = async (user: UserProfile) => {
    if (!user.email) {
      showToast('Este usuário não possui e-mail cadastrado.', 'error');
      return;
    }
    setRecoveryActionUserId(user.id);
    const result = await sendPasswordRecoveryEmail(user.id);
    setRecoveryActionUserId(null);
    if (result.success) {
      showToast(`Solicitação de recuperação enviada para ${user.email}. Oriente o policial a conferir a caixa de entrada e o spam.`, 'success');
    } else {
      showToast(result.error || 'Não foi possível enviar o e-mail de recuperação.', 'error');
    }
  };

  const handleCopyRecoveryLink = async (user: UserProfile) => {
    if (!user.email) {
      showToast('Este usuário não possui e-mail cadastrado.', 'error');
      return;
    }
    setRecoveryActionUserId(user.id);
    const result = await generatePasswordRecoveryLink(user.id);
    if (!result.success || !result.link) {
      setRecoveryActionUserId(null);
      showToast(result.error || 'Não foi possível gerar o link de recuperação.', 'error');
      return;
    }
    try {
      await navigator.clipboard.writeText(result.link);
      setRecoveryActionUserId(null);
      showToast('Link temporário copiado. Envie ao policial pelo WhatsApp; ele poderá usá-lo para criar uma nova senha.', 'success');
    } catch {
      setRecoveryActionUserId(null);
      showToast('O link foi gerado, mas o navegador bloqueou a cópia. Tente novamente em uma página HTTPS.', 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formRE.trim() || !formUsername.trim() || !formPassword.trim()) {
      showToast('Preencha todos os campos obrigatórios (*).', 'error');
      return;
    }

    if (formPassword.trim().length < 4) {
      showToast('A senha deve possuir no mínimo 4 caracteres.', 'error');
      return;
    }

    setIsSubmitting(true);
    const res = await createUser({
      name: `${formGraduacao} ${formName.trim()}`,
      graduacao: formGraduacao,
      re: formRE.trim(),
      email: formEmail.trim().toLowerCase() || undefined,
      pelotao: formPelotao.trim(),
      username: formUsername.trim().toLowerCase(),
      password: formPassword.trim(),
      role: formRole,
    });
    setIsSubmitting(false);

    if (res.success) {
      showToast(`Policial ${formGraduacao} ${formName.trim()} cadastrado e ativado com sucesso!`, 'success');
      setFormName('');
      setFormRE('');
      setFormEmail('');
      setFormUsername('');
      setFormPassword('');
      setFormRole('OPERADOR');
      setActiveTab('list');
    } else {
      showToast(res.error || 'Erro ao cadastrar usuário.', 'error');
    }
  };

  const handlePdfUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setBulkPdfError('Selecione um arquivo PDF.');
      return;
    }
    setIsParsingPdf(true);
    setBulkPdfError('');
    setBulkPdfName(file.name);
    try {
      // Carrega o leitor de PDF no navegador; o arquivo não é enviado a um servidor externo.
      const dynamicImport = new Function('url', 'return import(url)') as (url: string) => Promise<any>;
      const pdfjs = await dynamicImport('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdf = await pdfjs.getDocument({ data: bytes }).promise;
      const textLines: string[] = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const positioned = content.items
          .filter((item: any) => typeof item.str === 'string' && item.str.trim())
          .map((item: any) => ({ text: item.str.trim(), x: item.transform?.[4] || 0, y: item.transform?.[5] || 0 }))
          .sort((a: any, b: any) => Math.abs(b.y - a.y) > 2.5 ? b.y - a.y : a.x - b.x);
        const rows: Array<{ y: number; items: Array<{ text: string; x: number }> }> = [];
        for (const item of positioned) {
          let row = rows.find(candidate => Math.abs(candidate.y - item.y) <= 2.5);
          if (!row) {
            row = { y: item.y, items: [] };
            rows.push(row);
          }
          row.items.push({ text: item.text, x: item.x });
        }
        for (const row of rows.sort((a, b) => b.y - a.y)) {
          const line = row.items.sort((a, b) => a.x - b.x).map(item => item.text).join(' ').replace(/\s+/g, ' ').trim();
          if (line) textLines.push(line);
        }
      }

      const parsed: string[] = [];
      const rankPattern = /^(TEN CEL PM|1º TEN PM|2º TEN PM|1º SGT PM|2º SGT PM|3º SGT PM|SUBTEN PM|SUB TEN PM|CEL PM|TC PM|MAJ PM|CAP PM|ST PM|CB PM|SD PM)\s+/i;
      for (const line of textLines) {
        const emailMatch = line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
        const reMatch = line.match(/\b\d{3}\.?\d{3}-?\d\b|\b\d{6,7}\b/);
        const rankMatch = line.match(rankPattern);
        const roleMatch = line.match(/\b(ADMIN|OPERADOR|MEC[AÂ]NICO|ADJUNTO)\b/i);
        if (!emailMatch || !reMatch || !rankMatch || !roleMatch) continue;
        const re = reMatch[0];
        const reStart = line.indexOf(re);
        const name = line.slice(rankMatch[0].length, reStart).replace(/\s+/g, ' ').trim();
        if (!name) continue;
        const graduacao = rankMatch[1].toUpperCase().replace(/\s+/g, ' ');
        const email = emailMatch[0].toLowerCase();
        const username = email;
        const password = re.replace(/\D/g, '');
        const role = roleMatch[1].toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        parsed.push([graduacao, name, re, email, username, password, role, 'SEDE ROCAM'].join(';'));
      }
      if (!parsed.length) {
        throw new Error('Não consegui reconhecer as linhas da tabela. Verifique se o PDF contém texto selecionável e tente novamente.');
      }
      setBulkRowsText(parsed.join('\n'));
      setBulkResult([]);
      showToast('PDF lido: ' + parsed.length + ' linhas preparadas para conferência. Nenhuma conta foi criada ainda.', 'success');
    } catch (error: any) {
      setBulkPdfError(error?.message || 'Não foi possível ler o PDF. Tente exportá-lo novamente ou use a colagem manual.');
    } finally {
      setIsParsingPdf(false);
    }
  };

  const handleBulkCreate = async () => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      showToast('Somente Administrador pode cadastrar usuários.', 'error');
      return;
    }
    const lines = bulkRowsText.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (!lines.length) {
      showToast('Cole as linhas dos policiais antes de iniciar.', 'error');
      return;
    }
    setIsSubmitting(true);
    setBulkResult([]);
    const results: string[] = [];
    let created = 0;
    let skipped = 0;
    let failed = 0;
    const normalizeRE = (value: string) => value.replace(/\D/g, '');
    for (const [index, line] of lines.entries()) {
      const fields = line.includes(String.fromCharCode(9)) ? line.split(String.fromCharCode(9)) : line.includes(';') ? line.split(';') : line.split(',');
      const [graduacaoRaw, nameRaw, reRaw, emailRaw, usernameRaw, passwordRaw, roleRaw, pelotaoRaw] = fields.map(value => (value || '').trim());
      if (index === 0 && /gradua|posto|nome/i.test([graduacaoRaw, nameRaw].join(' ')) && /email|e-mail/i.test(emailRaw || '')) {
        results.push('Cabeçalho identificado e ignorado.');
        continue;
      }
      const graduacao = graduacaoRaw || 'SD PM';
      const name = nameRaw || '';
      const re = reRaw || '';
      const email = (emailRaw || '').toLowerCase();
      const username = (usernameRaw || '').toLowerCase();
      const password = passwordRaw || '';
      const roleText = (roleRaw || 'OPERADOR').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const role: UserRole = roleText.includes('ADMIN') ? 'ADMIN' : roleText.includes('ADJUNTO') ? 'ADJUNTO' : roleText.includes('MECAN') ? 'MECANICO' : 'OPERADOR';
      const pelotao = pelotaoRaw || 'SEDE ROCAM';
      if (!name || !re || !email.includes('@') || !username || password.length < 6) {
        failed++;
        results.push('Linha ' + (index + 1) + ': dados incompletos (graduação, nome, RE, e-mail, login e senha de pelo menos 6 caracteres são obrigatórios).');
        continue;
      }
      const normalizedRE = normalizeRE(re);
      const existing = users.find(user =>
        (user.email || '').trim().toLowerCase() === email ||
        (normalizedRE.length > 0 && normalizeRE(user.re || '') === normalizedRE)
      );
      if (existing) {
        skipped++;
        results.push('Ignorado: ' + graduacao + ' ' + name + ' — já existe conta correspondente; login e perfil atuais preservados.');
        continue;
      }
      const result = await createUser({
        name: graduacao + ' ' + name,
        graduacao,
        re,
        email,
        username,
        password,
        role,
        pelotao,
      });
      if (result.success) {
        created++;
        results.push('Cadastrado: ' + graduacao + ' ' + name + '.');
      } else {
        failed++;
        results.push('Falha: ' + graduacao + ' ' + name + ' — ' + (result.error || 'erro não informado'));
      }
    }
    setIsSubmitting(false);
    setBulkResult(['Resumo: ' + created + ' cadastrados, ' + skipped + ' existentes ignorados, ' + failed + ' falhas.', ...results]);
    if (created > 0) showToast('Cadastro em lote concluído: ' + created + ' novos usuários.', 'success');
    else showToast('Lote processado; confira o resumo para ver os ignorados e as falhas.', failed > 0 ? 'error' : 'success');
  };

  const handleOpenDeleteModal = (user: UserProfile) => {
    setUserToDelete(user);
    setDeleteAdminPassword('');
    setDeleteError('');
    setShowDeletePassword(false);
    setIsDeleting(false);
  };

  const handleConfirmDelete = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!userToDelete) return;

    setIsDeleting(true);
    setDeleteError('');
    const res = await deleteUser(userToDelete.id, deleteAdminPassword);
    setIsDeleting(false);

    if (res.success) {
      showToast(`Usuário ${userToDelete.name} excluído do sistema com sucesso.`, 'success');
      setSelectedUserIds((prev) => prev.filter((id) => id !== userToDelete.id));
      setUserToDelete(null);
      setDeleteAdminPassword('');
      setDeleteError('');
    } else {
      setDeleteError(res.error || 'Falha ao autorizar exclusão.');
    }
  };

  const handleConfirmBatchDelete = async () => {
    if (selectedUserIds.length === 0) return;
    setIsDeleting(true);
    setDeleteError('');
    const res = await deleteMultipleUsers(selectedUserIds);
    setIsDeleting(false);

    if (res.success) {
      showToast(`${res.deletedCount} policiais excluídos com sucesso!`, 'success');
      setSelectedUserIds([]);
      setIsBatchDeleteModalOpen(false);
      setDeleteError('');
    } else {
      setDeleteError(res.error || 'Falha ao excluir usuários selecionados.');
    }
  };

  const handleToggleSelectUser = (userId: string) => {
    if (userId === currentUser?.id) return;
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSelectAllVisible = (visibleIds: string[]) => {
    const selectable = visibleIds.filter((id) => id !== currentUser?.id);
    const allSelected = selectable.length > 0 && selectable.every((id) => selectedUserIds.includes(id));
    if (allSelected) {
      setSelectedUserIds((prev) => prev.filter((id) => !selectable.includes(id)));
    } else {
      setSelectedUserIds((prev) => Array.from(new Set([...prev, ...selectable])));
    }
  };

  const handleSelectAllUsers = () => {
    const allIds = otherUsers.map((u) => u.id);
    const areAllSelected = allIds.length > 0 && allIds.every((id) => selectedUserIds.includes(id));
    if (areAllSelected) {
      setSelectedUserIds([]);
    } else {
      setSelectedUserIds(allIds);
    }
  };

  const handleSelectAllOperators = () => {
    const opIds = operatorUsers.map((u) => u.id);
    const areAllOpsSelected = opIds.length > 0 && opIds.every((id) => selectedUserIds.includes(id));
    if (areAllOpsSelected) {
      setSelectedUserIds((prev) => prev.filter((id) => !opIds.includes(id)));
    } else {
      setSelectedUserIds((prev) => Array.from(new Set([...prev, ...opIds])));
    }
  };

  const handleQuickDeleteAllOperators = () => {
    const opIds = operatorUsers.map((u) => u.id);
    if (opIds.length === 0) {
      showToast('Nenhum operador encontrado para exclusão.', 'error');
      return;
    }
    setSelectedUserIds(opIds);
    setIsBatchDeleteModalOpen(true);
  };

  const handleQuickDeleteAllUsers = () => {
    const allOtherIds = otherUsers.map((u) => u.id);
    if (allOtherIds.length === 0) {
      showToast('Não há outros usuários para exclusão.', 'error');
      return;
    }
    setSelectedUserIds(allOtherIds);
    setIsBatchDeleteModalOpen(true);
  };

  const handleOpenEditUser = (user: UserProfile) => {
    setNewUserPassword('');
    setUserToEdit(user);
    setEditForm({ name: user.name || '', graduacao: user.graduacao || '', re: user.re || '', email: user.email || '', username: user.username || '', pelotao: user.pelotao || '', role: user.role || 'OPERADOR' });
  };

  const handleSaveEditedUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userToEdit) return;
    if (!editForm.name.trim() || !editForm.username.trim() || !editForm.re.trim()) {
      showToast('Preencha nome, usuário e RE antes de salvar.', 'error');
      return;
    }
    setIsSubmitting(true);
    const result = await updateUser(userToEdit.id, {
      name: editForm.name.trim(), graduacao: editForm.graduacao, re: editForm.re.trim(),
      email: editForm.email.trim(), username: editForm.username.trim(),
      pelotao: editForm.pelotao.trim(), role: editForm.role
    });
    setIsSubmitting(false);
    if (result.success) {
      showToast('Dados do usuário atualizados com sucesso.', 'success');
      setUserToEdit(null);
    } else {
      showToast(result.error || 'Não foi possível atualizar o usuário.', 'error');
    }
  };

  const handleChangeUserPassword = async () => {
    if (!userToEdit) return;
    if (newUserPassword.length < 6) {
      showToast('A nova senha deve ter no mínimo 6 caracteres.', 'error');
      return;
    }
    setIsChangingPassword(true);
    const result = await changePassword(userToEdit.id, newUserPassword);
    setIsChangingPassword(false);
    if (result.success) {
      setNewUserPassword('');
      showToast('Senha do usuário alterada com sucesso.', 'success');
    } else {
      showToast(result.error || 'Não foi possível alterar a senha.', 'error');
    }
  };

  const handleBulkReset3CpmPasswords = async () => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      showToast('Somente Administrador pode executar esta operação.', 'error');
      return;
    }
    const confirmed = window.confirm(
      'Confirma redefinir as senhas de todos os militares ativos da 3ª CPM? Cada senha passará a ser a própria matrícula/RE, somente números. Cleyton Lopes e Coito serão excluídos. Recomenda-se que cada usuário troque a senha imediatamente após o primeiro acesso.'
    );
    if (!confirmed) return;
    setIsBulkResettingPasswords(true);
    const result = await reset3CpmPasswords();
    setIsBulkResettingPasswords(false);
    if (result.success) {
      showToast(`Redefinição concluída: ${result.updated || 0} senhas atualizadas; ${result.skipped || 0} ignoradas.`, 'success');
    } else {
      showToast(
        result.error || `Processamento parcial: ${result.updated || 0} atualizadas, ${result.skipped || 0} ignoradas e ${result.failed || 0} falhas.`,
        'error'
      );
    }
  };

  const handleToggleActive = async (user: UserProfile) => {
    const res = await toggleUserActive(user.id);
    if (res.success) {
      showToast(`Usuário ${user.isActive ? 'desativado' : 'ativado'}.`, 'success');
    } else {
      showToast(res.error || 'Falha ao alterar status.', 'error');
    }
  };

  const handleApprove = async (userId: string, overrideRole?: UserRole) => {
    const roleToGrant = overrideRole || approvalRoleMap[userId] || 'OPERADOR';
    setIsSubmitting(true);
    const res = await approveUser(userId, roleToGrant);
    setIsSubmitting(false);
    if (res.success) {
      showToast(`Cadastro confirmado e concluído com sucesso! Perfil: ${roleToGrant === 'ADMIN' ? 'Administrador' : roleToGrant === 'ADJUNTO' ? 'Adjunto' : roleToGrant === 'MECANICO' ? 'Mecânico' : 'Operador'}.`, 'success');
    } else {
      showToast(res.error || 'Erro ao aprovar policial.', 'error');
    }
  };

  const handleConfirmReject = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!userToReject) return;
    setIsSubmitting(true);
    const res = await rejectUser(userToReject.id, rejectMotivo.trim() || undefined);
    setIsSubmitting(false);
    if (res.success) {
      showToast(`Solicitação de cadastro de ${userToReject.name} recusada.`, 'success');
      setUserToReject(null);
      setRejectMotivo('');
    } else {
      showToast(res.error || 'Erro ao rejeitar cadastro.', 'error');
    }
  };

  const adminCount = users.filter((u) => u.role === 'ADMIN').length;
  const operatorCount = users.filter((u) => u.role === 'OPERADOR').length;
  const pendingCount = users.filter((u) => u.status === 'PENDENTE').length;
  const activeCount = users.filter((u) => u.isActive && u.status === 'ATIVO').length;
  const inactiveCount = users.filter((u) => !u.isActive || u.status === 'INATIVO').length;

  const filteredUsers = users.filter((u) => {
    if (roleFilter === 'ADMIN' && u.role !== 'ADMIN') return false;
    if (roleFilter === 'OPERADOR' && u.role !== 'OPERADOR') return false;
    if (roleFilter === 'ADJUNTO' && u.role !== 'ADJUNTO') return false;
    if (roleFilter === 'MECANICO' && u.role !== 'MECANICO') return false;
    if (roleFilter === 'PENDING' && u.status !== 'PENDENTE') return false;
    if (roleFilter === 'ACTIVE' && (!u.isActive || u.status !== 'ATIVO')) return false;
    if (roleFilter === 'INACTIVE' && (u.isActive && u.status === 'ATIVO')) return false;

    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase().trim();
    return (
      u.name.toLowerCase().includes(term) ||
      u.username.toLowerCase().includes(term) ||
      (u.email && u.email.toLowerCase().includes(term)) ||
      u.re.toLowerCase().includes(term) ||
      u.pelotao.toLowerCase().includes(term) ||
      (u.graduacao && u.graduacao.toLowerCase().includes(term)) ||
      (term === 'admin' && u.role === 'ADMIN') ||
      (term === 'operador' && u.role === 'OPERADOR')
    );
  });

  const effectivePageSize = pageSize === 'ALL' ? Math.max(1, filteredUsers.length) : pageSize;
  const totalPages = pageSize === 'ALL' ? 1 : Math.max(1, Math.ceil(filteredUsers.length / effectivePageSize));
  const validCurrentPage = Math.min(currentPage, totalPages);
  const paginatedUsers = pageSize === 'ALL'
    ? filteredUsers
    : filteredUsers.slice((validCurrentPage - 1) * effectivePageSize, validCurrentPage * effectivePageSize);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="relative bg-zinc-900 border border-zinc-750 w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-zinc-800 flex items-center justify-between bg-zinc-950/70">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                Gestão de Usuários & Controle de Acesso
              </h2>
              <p className="text-xs text-zinc-400">
                Cadastro imediato, níveis de privilégio (Admin vs Operador), alteração de senhas e exclusão segura
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toast Alert */}
        {toast && (
          <div
            className={`px-4 py-2.5 text-xs font-semibold flex items-center justify-between border-b ${
              toast.type === 'success'
                ? 'bg-emerald-950/90 text-emerald-200 border-emerald-800'
                : 'bg-rose-950/90 text-rose-200 border-rose-800'
            }`}
          >
            <div className="flex items-center space-x-2">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400" />
              )}
              <span>{toast.text}</span>
            </div>
            <button onClick={() => setToast(null)} className="cursor-pointer">
              ✕
            </button>
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b border-zinc-800 bg-zinc-950/40 px-5 pt-2 overflow-x-auto no-scrollbar">
          {/* Tab 1: Policiais Cadastrados */}
          <button
            onClick={() => setActiveTab('list')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center space-x-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'list'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Policiais Cadastrados ({users.length})</span>
          </button>

          {/* Tab 2: Solicitações Pendentes de Aprovação */}
          <button
            onClick={() => setActiveTab('pending')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center space-x-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'pending'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>Pendentes de Aprovação</span>
            {pendingApprovalsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-zinc-950 animate-pulse">
                {pendingApprovalsCount}
              </span>
            )}
          </button>

          {/* Tab 3: Novo Usuário */}
          <button
            onClick={() => setActiveTab('create')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center space-x-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'create'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>+ Novo Usuário</span>
          </button>
          <button
            onClick={() => setActiveTab('bulk')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center space-x-2 cursor-pointer whitespace-nowrap ${activeTab === 'bulk' ? 'border-amber-400 text-amber-400' : 'border-transparent text-zinc-400 hover:text-zinc-200'}`}
          >
            <Users className="w-4 h-4" />
            <span>Cadastro em lote</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {/* TAB: POLICIAIS CADASTRADOS */}
          {activeTab === 'list' && (
            <div className="space-y-4">
              {/* Search Bar */}
              <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
                <div className="relative w-full">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-zinc-500" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Buscar por nome, RE ou usuário..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Filter Pills & Contingent Stats */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setRoleFilter('ALL');
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center space-x-1.5 ${
                    roleFilter === 'ALL'
                      ? 'bg-zinc-100 text-zinc-950 font-bold'
                      : 'bg-zinc-800/80 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Todos ({users.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRoleFilter('ADMIN');
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center space-x-1.5 ${
                    roleFilter === 'ADMIN'
                      ? 'bg-amber-500 text-zinc-950 font-bold'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>👑 Admins ({adminCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRoleFilter('OPERADOR');
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center space-x-1.5 ${
                    roleFilter === 'OPERADOR'
                      ? 'bg-emerald-500 text-zinc-950 font-bold'
                      : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                  }`}
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>🛡️ Operadores ({operatorCount})</span>
                </button>

                <button type="button" onClick={() => { setRoleFilter('MECANICO'); setCurrentPage(1); }} className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${roleFilter === 'MECANICO' ? 'bg-orange-500 text-zinc-950 font-bold' : 'bg-orange-500/15 text-orange-300 border border-orange-500/30 hover:bg-orange-500/25'}`}>
                  <Wrench className="w-3.5 h-3.5 inline mr-1" /><span>Mecânicos ({users.filter((u) => u.role === 'MECANICO').length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRoleFilter('PENDING');
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center space-x-1.5 ${
                    roleFilter === 'PENDING'
                      ? 'bg-amber-400 text-zinc-950 font-bold'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Pendentes ({pendingCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRoleFilter('ACTIVE');
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    roleFilter === 'ACTIVE'
                      ? 'bg-zinc-100 text-zinc-950 font-bold'
                      : 'bg-zinc-800/80 text-zinc-400 hover:bg-zinc-700'
                  }`}
                >
                  Ativos ({activeCount})
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRoleFilter('INACTIVE');
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    roleFilter === 'INACTIVE'
                      ? 'bg-rose-500 text-white font-bold'
                      : 'bg-zinc-800/80 text-zinc-400 hover:bg-zinc-700'
                  }`}
                >
                  Inativos ({inactiveCount})
                </button>

                {/* Page Size Selector */}
                <div className="flex items-center space-x-1 text-xs text-zinc-400 sm:ml-auto">
                  <span className="text-[11px] text-zinc-500 font-medium">Exibir:</span>
                  {([25, 50, 100, 'ALL'] as const).map((sz) => (
                    <button
                      key={String(sz)}
                      type="button"
                      onClick={() => {
                        setPageSize(sz);
                        setCurrentPage(1);
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono transition cursor-pointer ${
                        pageSize === sz
                          ? 'bg-amber-500 text-zinc-950 font-bold'
                          : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {sz === 'ALL' ? 'Todos' : sz}
                    </button>
                  ))}
                </div>
              </div>

              {/* Roles explanation card */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
                  <div className="flex items-center space-x-2 text-amber-400 font-bold mb-1">
                    <Shield className="w-4 h-4" />
                    <span>20 Administradores (Acesso Total)</span>
                  </div>
                  <p className="text-zinc-300 text-[11px] leading-relaxed">
                    Autorização total para todas as ações: frota, O.S., manutenções, banco de dados, relatórios e gestão de usuários.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                  <div className="flex items-center space-x-2 text-emerald-400 font-bold mb-1">
                    <ClipboardCheck className="w-4 h-4" />
                    <span>300 Operadores (Acesso Limitado)</span>
                  </div>
                  <p className="text-zinc-300 text-[11px] leading-relaxed">
                    Acesso restrito operacional: cautela e descautela de viaturas, acompanhamento de suas cautelas e registro de avarias.
                  </p>
                </div>
              </div>

              {currentUser?.role === 'ADMIN' && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-amber-500/30 bg-amber-500/5">
                  <div className="text-xs">
                    <div className="font-bold text-amber-300 flex items-center gap-2">
                      <KeyRound className="w-4 h-4" />
                      Redefinir senhas — 3ª CPM ROCAM
                    </div>
                    <p className="text-zinc-300 mt-1">
                      Define a senha de cada militar como sua própria matrícula/RE (somente números). Não altera cadastro, função ou histórico. Cleyton Lopes e Coito ficam de fora.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleBulkReset3CpmPasswords}
                    disabled={isBulkResettingPasswords}
                    className="shrink-0 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    {isBulkResettingPasswords ? 'Redefinindo...' : 'Redefinir senhas da 3ª CPM'}
                  </button>
                </div>
              )}

              {/* Batch Selection Action Bar & Global Exclusion Tools */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-zinc-400 font-semibold mr-1">Seleção:</span>

                  {/* Selecionar Todos os Outros Usuários */}
                  <button
                    type="button"
                    onClick={handleSelectAllUsers}
                    className={`px-2.5 py-1 rounded-lg text-xs transition cursor-pointer flex items-center space-x-1 border ${
                      otherUsers.length > 0 && otherUsers.every((u) => selectedUserIds.includes(u.id))
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-bold'
                        : 'bg-zinc-850 hover:bg-zinc-800 text-zinc-300 border-zinc-750'
                    }`}
                    title="Selecionar todos os outros policiais cadastrados no sistema"
                  >
                    <CheckSquare className="w-3.5 h-3.5 text-amber-400" />
                    <span>Todos os Usuários ({otherUsers.length})</span>
                  </button>

                  {/* Selecionar Apenas Operadores */}
                  <button
                    type="button"
                    onClick={handleSelectAllOperators}
                    className={`px-2.5 py-1 rounded-lg text-xs transition cursor-pointer flex items-center space-x-1 border ${
                      operatorUsers.length > 0 && operatorUsers.every((u) => selectedUserIds.includes(u.id))
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-bold'
                        : 'bg-zinc-850 hover:bg-zinc-800 text-zinc-300 border-zinc-750'
                    }`}
                    title="Selecionar todos os operadores cadastrados"
                  >
                    <span>🛡️ Operadores ({operatorUsers.length})</span>
                  </button>

                  {/* Selecionar Página Atual */}
                  <button
                    type="button"
                    onClick={() => handleSelectAllVisible(paginatedUsers.map((u) => u.id))}
                    className="px-2.5 py-1 rounded-lg bg-zinc-850 hover:bg-zinc-800 text-zinc-300 text-xs transition cursor-pointer border border-zinc-750 flex items-center space-x-1"
                    title="Selecionar policiais visíveis nesta página"
                  >
                    <span>Página Atual</span>
                  </button>

                  {selectedUserIds.length > 0 && (
                    <div className="flex items-center space-x-2 ml-1">
                      <span className="text-amber-400 font-bold font-mono text-[11px] bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                        {selectedUserIds.length} selecionado{selectedUserIds.length > 1 ? 's' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedUserIds([])}
                        className="text-[11px] text-zinc-400 hover:text-zinc-200 underline cursor-pointer"
                      >
                        Limpar
                      </button>
                    </div>
                  )}
                </div>

                {/* Botões de Ação de Exclusão */}
                <div className="flex items-center gap-1.5 self-end sm:self-auto flex-wrap">
                  {selectedUserIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setIsBatchDeleteModalOpen(true)}
                      className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md shadow-rose-600/30 transition flex items-center space-x-1.5 cursor-pointer animate-pulse"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Excluir Selecionados ({selectedUserIds.length})</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {operatorUsers.length > 0 && (
                        <button
                          type="button"
                          onClick={handleQuickDeleteAllOperators}
                          className="px-2.5 py-1 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60 text-xs transition cursor-pointer flex items-center space-x-1"
                          title="Excluir todos os operadores de uma vez"
                        >
                          <Trash2 className="w-3 h-3 text-rose-400" />
                          <span>Excluir Operadores ({operatorUsers.length})</span>
                        </button>
                      )}
                      {otherUsers.length > 0 && (
                        <button
                          type="button"
                          onClick={handleQuickDeleteAllUsers}
                          className="px-2.5 py-1 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60 text-xs transition cursor-pointer flex items-center space-x-1"
                          title="Excluir todos os outros usuários e manter apenas você (Admin atual)"
                        >
                          <Trash2 className="w-3 h-3 text-rose-400" />
                          <span>Excluir Todos ({otherUsers.length})</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Users Table / List */}
              <div className="divide-y divide-zinc-800 border border-zinc-800 rounded-xl overflow-hidden bg-zinc-950/60">
                {paginatedUsers.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-500">
                    Nenhum policial ou usuário localizado no filtro atual.
                  </div>
                ) : (
                  paginatedUsers.map((u) => {
                    const isSelf = currentUser?.id === u.id;
                    return (
                      <div
                        key={u.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-900/50 transition"
                      >
                        <div className="flex items-center space-x-3">
                          {!isSelf ? (
                            <input
                              type="checkbox"
                              checked={selectedUserIds.includes(u.id)}
                              onChange={() => handleToggleSelectUser(u.id)}
                              className="w-4 h-4 rounded border-zinc-700 bg-zinc-900 text-amber-500 focus:ring-amber-500 cursor-pointer"
                              title="Selecionar policial para exclusão"
                            />
                          ) : (
                            <div className="w-4 h-4" />
                          )}
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                              u.role === 'ADMIN'
                                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            }`}
                          >
                            {u.role === 'ADMIN' ? (
                              <Shield className="w-4 h-4" />
                            ) : (
                              <ClipboardCheck className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center space-x-2">
                              <span className="text-sm font-bold text-zinc-100">{u.name}</span>
                              {isSelf && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold">
                                  Você
                                </span>
                              )}
                              {u.status === 'PENDENTE' && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/25 text-amber-300 border border-amber-500/40 font-bold animate-pulse flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  Pendente
                                </span>
                              )}
                              {u.status === 'ATIVO' && !isSelf && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold">
                                  Ativo
                                </span>
                              )}
                              {!u.isActive && u.status !== 'PENDENTE' && u.status !== 'REJEITADO' && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-semibold">
                                  Inativo
                                </span>
                              )}
                              {u.status === 'REJEITADO' && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-rose-950 text-rose-400 border border-rose-800 font-semibold">
                                  Recusado
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                              <span className="font-mono text-zinc-300">@{u.username}</span>
                              {u.email && (
                                <>
                                  <span>•</span>
                                  <span className="text-amber-400/90 font-mono text-[11px] flex items-center gap-1">
                                    <Mail className="w-3 h-3 text-amber-500/80" />
                                    {u.email}
                                  </span>
                                </>
                              )}
                              <span>•</span>
                              <span>RE: {u.re}</span>
                              <span>•</span>
                              <span>{u.pelotao}</span>
                            </div>
                          </div>
                        </div>

                          {/* Badges & Actions */}
                          <div className="flex items-center space-x-2 self-end sm:self-auto">
                            {u.status === 'PENDENTE' && (
                              <button
                                type="button"
                                onClick={() => handleApprove(u.id, u.role)}
                                disabled={isSubmitting}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer disabled:opacity-50 shadow-sm"
                                title="Aprovar e liberar acesso agora"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Aprovar</span>
                              </button>
                            )}

                            <span
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                                u.role === 'ADMIN'
                                  ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                              }`}
                            >
                              {u.role === 'ADMIN' ? '👑 ADMIN' : u.role === 'ADJUNTO' ? '🛡️ ADJUNTO' : u.role === 'MECANICO' ? '🔧 MECÂNICO' : '🛡️ OPERADOR'}
                            </span>

                          <button
                            type="button"
                            onClick={() => setHistoryUser(u)}
                            className="px-2 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-xs font-bold transition cursor-pointer"
                            title={`Consultar histórico de cautelas de ${u.name}`}
                          >
                            <span className="flex items-center gap-1"><History className="w-3.5 h-3.5" /><span className="hidden lg:inline">Histórico</span></span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSendRecoveryEmail(u)}
                            disabled={!u.email || recoveryActionUserId === u.id}
                            className="px-2 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            title={u.email ? `Enviar link de recuperação para ${u.email}` : 'Usuário sem e-mail cadastrado'}
                          >
                            <span className="flex items-center gap-1"><Mail className="w-3.5 h-3.5" /><span className="hidden lg:inline">E-mail</span></span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopyRecoveryLink(u)}
                            disabled={!u.email || recoveryActionUserId === u.id}
                            className="px-2 py-1.5 rounded-lg bg-violet-500/10 hover:bg-violet-500/20 text-violet-300 border border-violet-500/30 text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            title="Gerar e copiar link temporário para enviar pelo WhatsApp"
                          >
                            <span className="flex items-center gap-1"><Copy className="w-3.5 h-3.5" /><span className="hidden lg:inline">Copiar link</span></span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenEditUser(u)}
                            className="px-2 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold transition cursor-pointer"
                            title={`Editar cadastro de ${u.name}`}
                          >
                            Editar
                          </button>

                          {/* Toggle Active Status */}
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            disabled={isSelf}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                              u.isActive
                                ? 'bg-zinc-800 hover:bg-zinc-700 text-emerald-400'
                                : 'bg-rose-950/50 hover:bg-rose-900/60 text-rose-400'
                            } disabled:opacity-40 disabled:cursor-not-allowed`}
                            title={u.isActive ? 'Desativar usuário' : 'Ativar usuário'}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>

                          {/* Opção do Admin Excluir Usuário (Requer Senha do Admin) */}
                          <button
                            type="button"
                            onClick={() => handleOpenDeleteModal(u)}
                            disabled={isSelf}
                            className="p-1.5 rounded-lg bg-zinc-800 hover:bg-rose-900/60 text-zinc-400 hover:text-rose-400 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            title={
                              isSelf
                                ? 'Você não pode excluir sua própria conta através desta listagem'
                                : `Excluir usuário ${u.name}`
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-2 text-xs text-zinc-400">
                  <div className="text-[11px] font-mono">
                    Exibindo {(validCurrentPage - 1) * effectivePageSize + 1} a{' '}
                    {Math.min(validCurrentPage * effectivePageSize, filteredUsers.length)} de {filteredUsers.length} policiais
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={() => setCurrentPage(1)}
                      disabled={validCurrentPage === 1}
                      className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer text-xs"
                    >
                      &laquo; Primeira
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={validCurrentPage === 1}
                      className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer text-xs"
                    >
                      &lsaquo; Anterior
                    </button>
                    <span className="px-2 font-mono text-zinc-200 font-bold text-xs">
                      {validCurrentPage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      disabled={validCurrentPage === totalPages}
                      className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer text-xs"
                    >
                      Próxima &rsaquo;
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentPage(totalPages)}
                      disabled={validCurrentPage === totalPages}
                      className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer text-xs"
                    >
                      Última &raquo;
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB: SOLICITAÇÕES PENDENTES DE APROVAÇÃO */}
          {activeTab === 'pending' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
                <Clock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-bold text-amber-300 uppercase tracking-wide">
                    Homologação de Novos Cadastros ROCAM
                  </div>
                  <div className="text-zinc-300 mt-0.5">
                    O cadastro de um novo usuário é concluído após confirmação de um Administrador.
                    Revise os dados funcionais, selecione o perfil de acesso e clique em "Confirmar Cadastro" para ativar o policial no sistema.
                  </div>
                </div>
              </div>

              {pendingUsers.length === 0 ? (
                <div className="p-12 text-center rounded-2xl border border-zinc-800 bg-zinc-950/40 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-400 mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-bold text-white">Nenhuma Solicitação Pendente</div>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto">
                    Todos os cadastros recebidos já foram avaliados e homologados. Novos policiais que se cadastrarem na tela de login aparecerão automaticamente aqui para sua aprovação.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {pendingUsers.map((u) => {
                    const selectedRole = approvalRoleMap[u.id] || u.role || 'OPERADOR';
                    return (
                      <div
                        key={u.id}
                        className="p-4 rounded-xl border border-amber-500/30 bg-zinc-950/80 hover:border-amber-400/60 transition flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg shadow-black/40"
                      >
                        <div className="flex items-start space-x-3.5">
                          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center font-bold text-sm shrink-0">
                            <Clock className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center space-x-2">
                              <span className="text-sm font-bold text-white">{u.name}</span>
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold uppercase">
                                Pendente
                              </span>
                            </div>
                            <div className="text-xs text-zinc-300 flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1 font-mono">
                              <span className="text-zinc-400">Usuário: <strong className="text-zinc-200">@{u.username}</strong></span>
                              <span>•</span>
                              <span className="text-zinc-400">RE: <strong className="text-zinc-200">{u.re}</strong></span>
                              <span>•</span>
                              <span className="text-zinc-400">Pelotão: <strong className="text-zinc-200">{u.pelotao}</strong></span>
                              {u.email && (
                                <>
                                  <span>•</span>
                                  <span className="text-amber-400 flex items-center gap-1">
                                    <Mail className="w-3 h-3" />
                                    {u.email}
                                  </span>
                                </>
                              )}
                            </div>
                            {u.solicitadoEm && (
                              <div className="text-[11px] text-zinc-500 mt-1 flex items-center gap-1">
                                <Clock className="w-3 h-3 text-zinc-500" />
                                <span>Solicitado em: {new Date(u.solicitadoEm).toLocaleString('pt-BR')}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Ações de Aprovação / Rejeição */}
                        <div className="flex items-center space-x-2.5 self-end md:self-center shrink-0">
                          {/* Seletor de Perfil */}
                          <div className="flex items-center space-x-1.5 bg-zinc-900 border border-zinc-750 px-2 py-1.5 rounded-lg text-xs">
                            <span className="text-zinc-400 text-[11px]">Perfil:</span>
                            <select
                              value={selectedRole}
                              onChange={(e) =>
                                setApprovalRoleMap((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value as UserRole,
                                }))
                              }
                              className="bg-transparent text-white font-semibold focus:outline-none cursor-pointer text-xs"
                            >
                              <option value="OPERADOR" className="bg-zinc-900 text-white">Operador (Padrão)</option>
                              <option value="ADMIN" className="bg-zinc-900 text-amber-400">Administrador</option>
                              <option value="ADJUNTO" className="bg-zinc-900 text-sky-300">Adjunto</option>
                              <option value="MECANICO" className="bg-zinc-900 text-orange-300">Mecânico</option>
                            </select>
                          </div>

                          {/* Botão Aprovar */}
                          <button
                            type="button"
                            onClick={() => handleApprove(u.id, selectedRole)}
                            disabled={isSubmitting}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center space-x-1.5 shadow-md shadow-emerald-900/30 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Confirmar Cadastro</span>
                          </button>

                          {/* Botão Rejeitar */}
                          <button
                            type="button"
                            onClick={() => {
                              setUserToReject(u);
                              setRejectMotivo('');
                            }}
                            disabled={isSubmitting}
                            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-rose-950/60 border border-zinc-700 hover:border-rose-700 text-zinc-300 hover:text-rose-300 text-xs font-semibold transition flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Rejeitar</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB: CADASTRO EM LOTE */}
          {activeTab === 'bulk' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-100 space-y-2">
                <div className="font-bold text-sm">Cadastro em lote — somente novos usuários</div>
                <p>Informe uma pessoa por linha, com os campos separados por ponto e vírgula ou tabulação, nesta ordem:</p>
                <p className="font-mono text-[11px] break-words">Graduação;Nome;RE;E-mail;Login;Senha;Perfil;Pelotão</p>
                <p>Exemplo: SD PM;João Silva;1234567;joao@email.com;joao.silva;senha123;OPERADOR;SEDE ROCAM</p>
                <p className="text-amber-200">Contas que já existam por e-mail ou RE serão ignoradas sem alterar login, senha ou perfil. O resumo não exibe senhas.</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 space-y-3">
                <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-amber-500/50 px-4 py-4 text-sm font-bold text-amber-200 cursor-pointer hover:bg-amber-500/10">
                  <Upload className="w-5 h-5" />
                  {isParsingPdf ? 'Lendo PDF…' : 'Anexar PDF com os dados dos policiais'}
                  <input type="file" accept="application/pdf,.pdf" onChange={handlePdfUpload} disabled={isParsingPdf || isSubmitting} className="sr-only" />
                </label>
                {bulkPdfName && <p className="flex items-center gap-2 text-[11px] text-zinc-300"><FileText className="w-4 h-4 text-emerald-400" />{bulkPdfName}</p>}
                {bulkPdfError && <p className="text-xs text-rose-300">{bulkPdfError}</p>}
                <p className="text-[11px] text-zinc-400">O PDF é lido no navegador. Os dados extraídos são colocados abaixo para conferência; o cadastro só ocorre quando você tocar em “Conferir e cadastrar lote”. Para novos usuários, o login será o e-mail e a senha inicial será a matrícula sem pontuação. Confira tudo antes de confirmar.</p>
              </div>
              <textarea
                value={bulkRowsText}
                onChange={(e) => setBulkRowsText(e.target.value)}
                rows={8}
                placeholder="SD PM;Nome de Guerra;RE;email@exemplo.com;login;senha123;OPERADOR;SEDE ROCAM"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-100 font-mono focus:outline-none focus:border-amber-500"
                spellCheck={false}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-zinc-400">Linhas informadas: {bulkRowsText.split(/\r?\n/).filter(line => line.trim()).length}. Cada linha será verificada individualmente; contas existentes serão preservadas.</p>
                <button
                  type="button"
                  onClick={handleBulkCreate}
                  disabled={isSubmitting || !bulkRowsText.trim()}
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-black disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Processando lote…' : 'Conferir e cadastrar lote'}
                </button>
              </div>
              {bulkResult.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 space-y-1 max-h-64 overflow-y-auto">
                  {bulkResult.map((item, index) => (
                    <p key={index} className={`text-[11px] ${index === 0 ? 'font-bold text-white mb-2' : item.startsWith('Falha:') || item.startsWith('Linha ') ? 'text-rose-300' : item.startsWith('Cadastrado:') ? 'text-emerald-300' : 'text-zinc-300'}`}>{item}</p>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: CADASTRAR NOVO USUÁRIO (DIRETO PELO ADMIN) */}
          {activeTab === 'create' && (
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>
                  Cadastros realizados pelo Administrador nesta tela são <strong>pré-autorizados e ativados imediatamente</strong>.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Posto / Graduação */}
                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1">
                    Posto / Graduação *
                  </label>
                  <select
                    value={formGraduacao}
                    onChange={(e) => setFormGraduacao(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
                  >
                    {MILITARY_RANKS.map((rank) => (
                      <option key={rank} value={rank}>
                        {rank}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Nome de Guerra */}
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-zinc-300 block mb-1">
                    Nome de Guerra *
                  </label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ex: Oliveira, Silva, Costa..."
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Matrícula RE */}
                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1">
                    Matrícula RE *
                  </label>
                  <input
                    type="text"
                    value={formRE}
                    onChange={(e) => setFormRE(e.target.value)}
                    placeholder="Ex: 145.892-0"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 focus:outline-none focus:border-amber-500 font-mono"
                    required
                  />
                </div>

                {/* Pelotão / Seção */}
                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1">
                    Pelotão / Seção
                  </label>
                  <input
                    type="text"
                    value={formPelotao}
                    onChange={(e) => setFormPelotao(e.target.value)}
                    placeholder="Ex: 1º Pelotão ROCAM"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* E-mail do Policial */}
              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1">
                  E-mail do Militar (Institucional ou Pessoal)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-2.5 text-zinc-500" />
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="Ex: policial.nome@policiamilitar.sp.gov.br"
                    className="w-full pl-9 pr-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Login / Usuário */}
                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1">
                    Nome de Usuário (Login) *
                  </label>
                  <input
                    type="text"
                    value={formUsername}
                    onChange={(e) => setFormUsername(e.target.value)}
                    placeholder="Ex: cb.oliveira ou 145892"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 focus:outline-none focus:border-amber-500 font-mono"
                    required
                  />
                </div>

                {/* Senha */}
                <div>
                  <label className="text-xs font-semibold text-zinc-300 block mb-1">
                    Senha de Acesso *
                  </label>
                  <input
                    type="password"
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="Mínimo 4 caracteres"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 focus:outline-none focus:border-amber-500 font-mono"
                    required
                  />
                </div>
              </div>

              {/* Nível de Acesso (RBAC) */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 block">
                  Perfil de Acesso & Autorização *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    className={`p-3 rounded-xl border flex items-start space-x-3 cursor-pointer transition ${
                      formRole === 'OPERADOR'
                        ? 'bg-emerald-500/15 border-emerald-500 text-white'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value="OPERADOR"
                      checked={formRole === 'OPERADOR'}
                      onChange={() => setFormRole('OPERADOR')}
                      className="mt-1"
                    />
                    <div>
                      <div className="font-bold text-xs text-emerald-400 flex items-center gap-1.5">
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>Operador (Acesso Limitado)</span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                        Limitado a cautela de viaturas, acompanhamento de suas cautelas e registro detalhado de avarias.
                      </p>
                    </div>
                  </label>

                  <label
                    className={`p-3 rounded-xl border flex items-start space-x-3 cursor-pointer transition ${
                      formRole === 'ADMIN'
                        ? 'bg-amber-500/15 border-amber-500 text-white'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value="ADMIN"
                      checked={formRole === 'ADMIN'}
                      onChange={() => setFormRole('ADMIN')}
                      className="mt-1"
                    />
                    <div>
                      <div className="font-bold text-xs text-amber-400 flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5" />
                        <span>Administrador (Acesso Total)</span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                        Autorizado a realizar todas as ações: frota, O.S., preventivas, banco de dados e usuários.
                      </p>
                    </div>
                  </label>

                  <label
                    className={`p-3 rounded-xl border flex items-start space-x-3 cursor-pointer transition ${
                      formRole === 'ADJUNTO'
                        ? 'bg-sky-500/15 border-sky-500 text-white'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value="ADJUNTO"
                      checked={formRole === 'ADJUNTO'}
                      onChange={() => setFormRole('ADJUNTO')}
                      className="mt-1"
                    />
                    <div>
                      <div className="font-bold text-xs text-sky-300 flex items-center gap-1.5">
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>Adjunto (Acesso Operacional)</span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
                        Consulta frota, cautelas, devoluções, manutenções, relatórios e históricos; pode cautelar viaturas, sem administrar contas ou configurações restritas.
                      </p>
                    </div>
                  </label>
                  <label className={`p-3 rounded-xl border flex items-start space-x-3 cursor-pointer transition ${formRole === 'MECANICO' ? 'bg-orange-500/15 border-orange-500 text-white' : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'}`}>
                    <input type="radio" name="role" value="MECANICO" checked={formRole === 'MECANICO'} onChange={() => setFormRole('MECANICO')} className="mt-1" />
                    <div>
                      <div className="font-bold text-xs text-orange-300 flex items-center gap-1.5"><Wrench className="w-3.5 h-3.5" /><span>Mecânico (Manutenção)</span></div>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-snug">Registra e finaliza manutenções, encaminha viaturas para descarga e pode registrar a liberação de cautelas conforme as permissões do sistema. Sem administrar usuários.</p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Botões do Formulário */}
              <div className="pt-3 border-t border-zinc-800 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('list')}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-zinc-800 text-zinc-300 hover:bg-zinc-700 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 text-xs font-bold rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 transition cursor-pointer flex items-center space-x-2 shadow-lg shadow-amber-500/20"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{isSubmitting ? 'Salvando...' : 'Cadastrar e Ativar Policial'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Modal de Exclusão de Usuário Individual */}
        {userToDelete && (
          <div className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4">
            <form
              onSubmit={handleConfirmDelete}
              className="bg-zinc-900 border border-rose-800/80 rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-100"
            >
              <div className="flex items-center space-x-3 text-rose-400">
                <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-800 text-rose-400">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Excluir Usuário do Sistema?</h3>
                  <p className="text-xs text-zinc-400">Acesso administrativo ROCAM</p>
                </div>
              </div>

              {deleteError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-700 text-rose-200 text-xs flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{deleteError}</span>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1.5 text-xs font-mono">
                <div className="text-sm font-bold text-white font-sans">{userToDelete.name}</div>
                <div className="text-zinc-400">RE: <span className="text-zinc-200 font-bold">{userToDelete.re}</span> • Login: <span className="text-zinc-200">@{userToDelete.username}</span></div>
                <div className="text-zinc-400">Perfil: <span className={userToDelete.role === 'ADMIN' ? 'text-amber-400 font-bold' : 'text-emerald-400 font-bold'}>{userToDelete.role === 'ADMIN' ? '👑 ADMINISTRADOR' : userToDelete.role === 'ADJUNTO' ? '🛡️ ADJUNTO' : userToDelete.role === 'MECANICO' ? '🔧 MECÂNICO' : '🛡️ OPERADOR'}</span></div>
                <div className="text-zinc-400">Pelotão: <span className="text-zinc-200">{userToDelete.pelotao}</span></div>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                Este policial terá seu acesso e login revogados permanentemente. Cautelas e vistorias históricas vinculadas permanecerão salvas para auditoria.
              </p>

              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setUserToDelete(null);
                    setDeleteError('');
                  }}
                  className="px-3.5 py-2 text-xs text-zinc-400 hover:text-zinc-200 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isDeleting}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-600/20 cursor-pointer disabled:opacity-50 transition flex items-center space-x-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{isDeleting ? 'Excluindo...' : 'Confirmar Exclusão'}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Modal de Exclusão em Massa */}
        {isBatchDeleteModalOpen && (
          <div className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4">
            <div className="bg-zinc-900 border border-rose-800/80 rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-100">
              <div className="flex items-center space-x-3 text-rose-400">
                <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-800 text-rose-400">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Excluir {selectedUserIds.length} Usuários Selecionados?</h3>
                  <p className="text-xs text-zinc-400">Ação administrativa irreversível de exclusão em lote</p>
                </div>
              </div>

              {deleteError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-700 text-rose-200 text-xs flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{deleteError}</span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1 text-xs max-h-44 overflow-y-auto">
                {users
                  .filter((u) => selectedUserIds.includes(u.id))
                  .map((u) => (
                    <div key={u.id} className="flex justify-between items-center text-zinc-300 font-mono text-[11px] py-0.5 border-b border-zinc-900 last:border-0">
                      <span className="truncate pr-2">{u.name} (RE {u.re})</span>
                      <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold shrink-0 ${u.role === 'ADMIN' ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                        {u.role}
                      </span>
                    </div>
                  ))}
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                Todos os {selectedUserIds.length} policiais selecionados serão removidos do sistema. Registros históricos permanecerão arquivados.
              </p>

              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsBatchDeleteModalOpen(false);
                    setDeleteError('');
                  }}
                  className="px-3.5 py-2 text-xs text-zinc-400 hover:text-zinc-200 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBatchDelete}
                  disabled={isDeleting}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-600/20 cursor-pointer disabled:opacity-50 transition flex items-center space-x-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{isDeleting ? 'Excluindo...' : `Excluir ${selectedUserIds.length} Usuários`}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal de Rejeição de Solicitação de Acesso */}
        {userToReject && (
          <div className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4">
            <div className="bg-zinc-900 border border-rose-800 rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-100">
              <div className="flex items-center space-x-3 text-rose-400">
                <div className="p-2 rounded-xl bg-rose-950 border border-rose-800">
                  <AlertTriangle className="w-5 h-5 text-rose-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Rejeitar Solicitação de Cadastro</h3>
                  <p className="text-xs text-zinc-400">Comando & Logística ROCAM</p>
                </div>
              </div>

              <p className="text-xs text-zinc-300">
                Deseja recusar a solicitação de acesso de <strong className="text-white">{userToReject.name}</strong> (RE: {userToReject.re})?
              </p>

              <div>
                <label className="text-xs font-semibold text-zinc-400 block mb-1">
                  Motivo da Recusa (opcional):
                </label>
                <input
                  type="text"
                  value={rejectMotivo}
                  onChange={(e) => setRejectMotivo(e.target.value)}
                  placeholder="Ex: Policial não localizado no efetivo..."
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setUserToReject(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 hover:bg-zinc-700 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReject}
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Processando...' : 'Confirmar Recusa'}
                </button>
              </div>
            </div>
          </div>
        )}

      {historyUser && (
        <div className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <section className="w-full max-w-3xl max-h-[90vh] overflow-hidden rounded-2xl border border-cyan-500/30 bg-zinc-900 shadow-2xl flex flex-col">
            <header className="p-4 border-b border-zinc-800 flex items-center justify-between gap-3 bg-zinc-950/70">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-300"><History className="w-5 h-5" /></div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white">Histórico individual de cautelas</h3>
                  <p className="text-xs text-zinc-400 truncate">{historyUser.name} · RE {historyUser.re}</p>
                </div>
              </div>
              <button type="button" onClick={() => setHistoryUser(null)} className="p-2 rounded-lg text-zinc-400 hover:bg-zinc-800" aria-label="Fechar histórico"><X className="w-4 h-4" /></button>
            </header>
            <div className="p-4 overflow-y-auto space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>{individualCautelas.length} registro(s) encontrado(s)</span>
                <span>Ativas e concluídas</span>
              </div>
              {individualCautelas.length === 0 ? (
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-8 text-center">
                  <History className="w-8 h-8 mx-auto mb-2 text-zinc-600" />
                  <p className="text-sm font-semibold text-zinc-300">Nenhuma cautela encontrada</p>
                  <p className="text-xs text-zinc-500 mt-1">Não há cautelas vinculadas à RE deste militar.</p>
                </div>
              ) : individualCautelas.map((c) => (
                <article key={c.id} className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-white">{c.prefixoViatura} <span className="text-xs font-normal text-zinc-400">· {c.modeloViatura}</span></h4>
                      <p className="text-[11px] text-zinc-500 font-mono">Termo: {c.numeroTermo}</p>
                    </div>
                    <span className={`self-start px-2 py-1 rounded-full text-[10px] font-bold border ${c.status === 'EM_PATRULHAMENTO' ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' : 'bg-zinc-800 text-zinc-300 border-zinc-700'}`}>
                      {c.status === 'EM_PATRULHAMENTO' ? 'EM SERVIÇO' : 'CONCLUÍDA'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-zinc-300">
                    <div><span className="text-zinc-500">Saída: </span>{c.dataHoraSaida ? new Date(c.dataHoraSaida).toLocaleString('pt-BR') : '—'}</div>
                    <div><span className="text-zinc-500">Retorno: </span>{c.dataHoraRetorno ? new Date(c.dataHoraRetorno).toLocaleString('pt-BR') : 'Ainda não devolvida'}</div>
                    <div><span className="text-zinc-500">KM saída: </span>{Number(c.kmSaida || 0).toLocaleString('pt-BR')}</div>
                    <div><span className="text-zinc-500">KM retorno: </span>{c.kmRetorno != null ? Number(c.kmRetorno).toLocaleString('pt-BR') : '—'}</div>
                  </div>
                  {(c.observacoesSaida || c.observacoesRetorno || c.descricaoAvaria) && (
                    <div className="border-t border-zinc-800 pt-2 text-xs text-zinc-400 space-y-1">
                      {c.observacoesSaida && <p><span className="text-zinc-500">Observação saída: </span>{c.observacoesSaida}</p>}
                      {c.observacoesRetorno && <p><span className="text-zinc-500">Observação retorno: </span>{c.observacoesRetorno}</p>}
                      {c.descricaoAvaria && <p className="text-amber-300"><span className="text-zinc-500">Avaria: </span>{c.descricaoAvaria}</p>}
                    </div>
                  )}
                </article>
              ))}
            </div>
            <footer className="p-3 border-t border-zinc-800 flex justify-end">
              <button type="button" onClick={() => setHistoryUser(null)} className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold">Fechar</button>
            </footer>
          </section>
        </div>
      )}

      {userToEdit && (
        <div className="absolute inset-0 z-[70] overflow-y-auto bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveEditedUser} className="w-full max-w-xl max-h-[90vh] overflow-y-auto overscroll-contain rounded-2xl border border-zinc-700 bg-zinc-900 shadow-2xl">
            <div className="flex items-center justify-between gap-3 p-4 border-b border-zinc-800">
              <div>
                <h3 className="text-base font-bold text-white">Editar usuário</h3>
                <p className="text-xs text-zinc-400">Atualize os dados e o nível de acesso sem excluir o cadastro.</p>
              </div>
              <button type="button" onClick={() => setUserToEdit(null)} className="p-2 rounded-lg text-zinc-400 hover:bg-zinc-800" aria-label="Fechar edição"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {([
                ['name', 'Nome completo', 'text'],
                ['graduacao', 'Graduação', 'text'],
                ['re', 'RE / matrícula', 'text'],
                ['email', 'E-mail', 'email'],
                ['username', 'Usuário de acesso', 'text'],
                ['pelotao', 'Pelotão / unidade', 'text'],
              ] as const).map(([field, label, type]) => (
                <label key={field} className="text-xs text-zinc-300 space-y-1">
                  <span>{label}</span>
                  <input type={type} value={editForm[field]} onChange={(e) => setEditForm(prev => ({ ...prev, [field]: e.target.value }))} className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white outline-none focus:border-amber-500" />
                </label>
              ))}
              <label className="text-xs text-zinc-300 space-y-1 sm:col-span-2">
                <span>Perfil de acesso</span>
                <select value={editForm.role} onChange={(e) => setEditForm(prev => ({ ...prev, role: e.target.value as UserRole }))} className="w-full rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white">
                  <option value="ADMIN">Administrador</option>
                  <option value="OPERADOR">Operador</option>
                  <option value="ADJUNTO">Adjunto</option>
                  <option value="MECANICO">Mecânico</option>
                </select>
              </label>
            </div>
            <div className="px-4 pb-4">
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-300"><KeyRound className="w-4 h-4" /> Alterar senha deste usuário</div>
                <p className="text-xs text-zinc-400">Somente administradores podem definir uma nova senha. A senha atual não será exibida.</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input type="password" autoComplete="new-password" value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} minLength={6} placeholder="Digite a nova senha (mínimo 6 caracteres)" className="min-w-0 flex-1 rounded-lg bg-zinc-950 border border-zinc-700 px-3 py-2 text-sm text-white outline-none focus:border-amber-500" />
                  <button type="button" onClick={handleChangeUserPassword} disabled={isChangingPassword || newUserPassword.length < 6} className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold disabled:opacity-50">{isChangingPassword ? 'Alterando...' : 'Alterar senha'}</button>
                </div>
              </div>
            </div>
            <div className="p-4 border-t border-zinc-800 flex justify-end gap-2">
              <button type="button" onClick={() => setUserToEdit(null)} className="px-4 py-2 rounded-lg bg-zinc-800 text-zinc-200 text-xs font-bold">Cancelar</button>
              <button type="submit" disabled={isSubmitting} className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 text-xs font-bold disabled:opacity-50">{isSubmitting ? 'Salvando...' : 'Salvar alterações'}</button>
            </div>
          </form>
        </div>
      )}


      </div>
    </div>
  );
};
