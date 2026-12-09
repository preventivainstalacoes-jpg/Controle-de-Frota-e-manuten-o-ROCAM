import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { UserProfile, UserRole, UserAccountStatus } from '../types';
import {
  loadUsersFromStorage,
  saveUsersToStorage,
  getSavedSession,
  saveSavedSession,
  clearSavedSession,
  createSessionForUser,
  authenticateCredentials,
  hashPassword,
  verifyPassword,
  generateSalt,
  MAX_ADMINS,
  MAX_OPERATORS,
  INITIAL_USERS,
} from '../utils/security';

interface AuthContextType {
  currentUser: UserProfile | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isOperator: boolean;
  users: UserProfile[];
  pendingUsers: UserProfile[];
  pendingApprovalsCount: number;
  isLoading: boolean;
  login: (identifier: string, pass: string) => Promise<{ success: boolean; error?: string }>;
  quickLoginAs: (role: 'ADMIN' | 'OPERADOR', specificUserId?: string) => Promise<boolean>;
  logout: () => void;
  registerUserRequest: (data: {
    username: string;
    email?: string;
    name: string;
    graduacao: string;
    re: string;
    role: UserRole;
    pelotao: string;
    password: string;
  }) => Promise<{ success: boolean; isFirstAdmin?: boolean; error?: string }>;
  createUser: (data: {
    username: string;
    email?: string;
    name: string;
    graduacao: string;
    re: string;
    role: UserRole;
    pelotao: string;
    password: string;
  }) => Promise<{ success: boolean; error?: string }>;
  approveUser: (userId: string, targetRole?: UserRole) => Promise<{ success: boolean; error?: string }>;
  rejectUser: (userId: string, motivo?: string) => Promise<{ success: boolean; error?: string }>;
  updateUser: (userId: string, data: Partial<UserProfile>) => Promise<{ success: boolean; error?: string }>;
  deleteUser: (userId: string, adminPassword?: string) => Promise<{ success: boolean; error?: string }>;
  deleteMultipleUsers: (userIds: string[]) => Promise<{ success: boolean; deletedCount: number; error?: string }>;
  deleteOwnAccount: (password: string) => Promise<{ success: boolean; error?: string }>;
  changePassword: (userId: string, newPass: string) => Promise<{ success: boolean; error?: string }>;
  reset3CpmPasswords: () => Promise<{ success: boolean; updated?: number; skipped?: number; failed?: number; total?: number; error?: string }>;
  sendPasswordRecoveryEmail: (userId: string) => Promise<{ success: boolean; error?: string }>;
  generatePasswordRecoveryLink: (userId: string) => Promise<{ success: boolean; link?: string; error?: string }>;
  resetPasswordByRecovery: (
    identifier: string,
    emailOrRe: string,
    newPass: string
  ) => Promise<{ success: boolean; error?: string }>;
  toggleUserActive: (userId: string) => Promise<{ success: boolean; error?: string }>;
  resetUsersToDefault: (adminPassword?: string) => Promise<{ success: boolean; error?: string }>;
  resetToFirstAdmin: (customAdminData?: {
    username: string;
    name: string;
    graduacao: string;
    re: string;
    pelotao: string;
    password: string;
  }) => Promise<{ success: boolean; error?: string }>;
  firstAdminQuickAccessUsed: boolean;
  markFirstAdminQuickAccessUsed: () => void;
  liberarPrimeiroAcesso: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const normalizeProfileRole = (value: unknown): UserRole => {
  const role = String(value ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (role === 'ADMIN' || role === 'ADMINISTRADOR') return 'ADMIN';
  if (role === 'ADJUNTO') return 'ADJUNTO';
  if (role === 'MECANICO' || role === 'MECÂNICO') return 'MECANICO';
  return 'OPERADOR';
};


export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const STORAGE_FIRST_ADMIN_USED_KEY = 'rocam_first_admin_quick_used_v1';

  const [firstAdminQuickAccessUsed, setFirstAdminQuickAccessUsed] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_FIRST_ADMIN_USED_KEY);
      if (stored === 'true') return true;
      if (localStorage.getItem('rocam_first_admin_quick_used') === 'true') return true;
      return false;
    } catch {
      return false;
    }
  });

  const markFirstAdminQuickAccessUsed = () => {
    try {
      localStorage.setItem(STORAGE_FIRST_ADMIN_USED_KEY, 'true');
      localStorage.setItem('rocam_first_admin_quick_used', 'true');
    } catch (e) {
      console.warn('Could not persist first admin quick access flag', e);
    }
    setFirstAdminQuickAccessUsed(true);
  };

  // Supabase Auth is the source of truth for sessions across devices.
  // Local storage session fallback ensures uninterrupted offline and 1st admin access.
  useEffect(() => {
    let isMounted = true;

    const hydrateFromSupabaseUser = async (authUser: any) => {
      if (!authUser?.id || !isMounted) {
        if (isMounted) {
          // Sessão local não comprova identidade nem é compartilhada entre celulares.
          clearSavedSession();
          setCurrentUser(null);
        }
        return;
      }

      const { data: profile, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      if (error || !profile || profile.active === false) {
        if (isMounted) setCurrentUser(null);
        return;
      }

      const mappedUser: UserProfile = {
        id: profile.id,
        username: profile.username || profile.email?.split('@')[0] || authUser.email || '',
        email: profile.email || authUser.email || '',
        name: profile.full_name || profile.username || authUser.email || '',
        graduacao: profile.graduacao || '',
        re: profile.re || '',
        role: normalizeProfileRole(profile.role),
        pelotao: profile.pelotao || 'ROCAM',
        passwordHash: '',
        salt: '',
        createdAt: profile.created_at || new Date().toISOString(),
        isActive: profile.active !== false,
        status: profile.approval_status === 'PENDENTE' ? 'PENDENTE' : profile.approval_status === 'REJEITADO' ? 'REJEITADO' : profile.active === false ? 'INATIVO' : 'ATIVO',
        lastLogin: new Date().toISOString(),
      };

      if (isMounted) {
        setCurrentUser(mappedUser);
        setUsers((prev) => [mappedUser, ...prev.filter((u) => u.id !== mappedUser.id)]);
      }
    };

    const initAuth = async () => {
      try {
        const loadedUsers = await loadUsersFromStorage();
        if (isMounted) setUsers(loadedUsers);

        const { data } = await supabase.auth.getSession();
        if (data.session?.user) {
          await hydrateFromSupabaseUser(data.session.user);
        } else if (isMounted) {
          // Exigir sessão do Supabase para autenticação compartilhada.
          clearSavedSession();
          setCurrentUser(null);
        }
      } catch (err) {
        console.error('Failed to initialize Auth', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    initAuth();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        clearSavedSession();
        if (isMounted) setCurrentUser(null);
        return;
      }
      if (session?.user) {
        void hydrateFromSupabaseUser(session.user);
      }
    });

    return () => {
      isMounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Sincroniza a lista de usuários com o banco compartilhado do Supabase.
  // A lista local continua preservada para cadastros pendentes/compatibilidade.
  useEffect(() => {
    if (!currentUser || currentUser.role !== 'ADMIN') return;
    let cancelled = false;

    const syncUsersFromSupabase = async () => {
      try {
        const { data: profiles, error } = await supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: false });

        if (error) {
          console.error('Não foi possível carregar todos os usuários do Supabase:', error.message);
          return;
        }
        if (cancelled || !profiles) return;

        const cloudUsers: UserProfile[] = profiles.filter((profile: any) => profile.approval_status !== 'EXCLUIDO').map((profile: any) => ({
          id: profile.id,
          username: profile.username || profile.email?.split('@')[0] || '',
          email: profile.email || '',
          name: profile.full_name || profile.username || profile.email || 'Usuário sem nome',
          graduacao: profile.graduacao || '',
          re: profile.re || '',
          role: normalizeProfileRole(profile.role),
          pelotao: profile.pelotao || 'ROCAM',
          passwordHash: '',
          salt: '',
          createdAt: profile.created_at || new Date().toISOString(),
          isActive: profile.active !== false,
          status: profile.approval_status === 'PENDENTE' ? 'PENDENTE' : profile.approval_status === 'REJEITADO' ? 'REJEITADO' : profile.active === false ? 'INATIVO' : 'ATIVO',
        }));

        setUsers(() => {
          // A lista compartilhada vem exclusivamente do Supabase. Usuários locais
          // não sincronizados não devem aparecer como se estivessem cadastrados para todos.
          saveUsersToStorage(cloudUsers);
          return cloudUsers;
        });
      } catch (error) {
        console.error('Falha ao sincronizar usuários do Supabase:', error);
      }
    };

    void syncUsersFromSupabase();

    // Atualiza a lista de usuários em outros aparelhos sem depender de recarregar a página.
    const channel = supabase
      .channel('rocam-profiles-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
        void syncUsersFromSupabase();
      })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Canal de sincronização de usuários indisponível; será feita atualização periódica.');
        }
      });
    const refreshTimer = window.setInterval(() => void syncUsersFromSupabase(), 15000);

    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [currentUser?.id, currentUser?.role]);

  const login = async (identifier: string, pass: string): Promise<{ success: boolean; error?: string }> => {
    const cleanId = identifier.trim().toLowerCase();
    // O cadastro remove espaços nas extremidades da senha; aplicar a mesma regra no login.
    const cleanPass = pass; // Não alterar a senha informada; espaços podem fazer parte da senha.

    // Fonte compartilhada para autenticação: Supabase Auth + public.profiles.
    // Isso permite o mesmo usuário entrar em celulares diferentes.
    try {
      // Primeiro tenta e-mail diretamente no Supabase Auth. Isso garante o login
      // em qualquer celular mesmo quando o perfil ainda não possui username/RE.
      if (cleanId.includes('@')) {
        const { data: directAuth, error: directError } = await supabase.auth.signInWithPassword({
          email: cleanId,
          password: cleanPass,
        });
        if (!directError && directAuth.user) {
          const { data: directProfile } = await supabase
            .from('profiles').select('*').eq('id', directAuth.user.id).maybeSingle();
          if (directProfile && directProfile.active !== false && (!directProfile.approval_status || directProfile.approval_status === 'ATIVO')) {
            const mappedUser: UserProfile = {
              id: directProfile.id,
              username: directProfile.username || cleanId.split('@')[0],
              email: directProfile.email || cleanId,
              name: directProfile.full_name || cleanId.split('@')[0],
              graduacao: directProfile.graduacao || '', re: directProfile.re || '',
              role: normalizeProfileRole(directProfile.role),
              pelotao: directProfile.pelotao || 'ROCAM', passwordHash: '', salt: '',
              createdAt: directProfile.created_at || new Date().toISOString(),
              isActive: true, status: 'ATIVO', lastLogin: new Date().toISOString(),
            };
            setCurrentUser(mappedUser);
            setUsers(prev => [mappedUser, ...prev.filter(u => u.id !== mappedUser.id)]);
            saveSavedSession(createSessionForUser(mappedUser));
            if (mappedUser.role === 'ADMIN') markFirstAdminQuickAccessUsed();
            return { success: true };
          }
          await supabase.auth.signOut();
          if (directProfile?.active === false || ['PENDENTE', 'REJEITADO', 'INATIVO', 'EXCLUIDO'].includes(directProfile?.approval_status)) {
            return { success: false, error: directProfile?.approval_status === 'PENDENTE' ? 'Cadastro aguardando aprovação do Administrador.' : 'Acesso bloqueado: este usuário não está ativo.' };
          }
          if (!directProfile) return { success: false, error: 'Conta autenticada, mas perfil não encontrado no banco compartilhado. Solicite a regularização ao Administrador.' };
        } else if (directError && /email not confirmed/i.test(directError.message)) {
          return { success: false, error: 'E-mail ainda não confirmado. Confirme o e-mail cadastrado no Supabase antes de entrar.' };
        }
      }

      // Para usuário/RE, a função pública retorna somente o e-mail necessário para autenticação.
      const { data: lookup, error: lookupError } = await supabase
        .rpc('find_login_email', { p_identifier: cleanId })
        .maybeSingle();

      const lookupData = lookup as { email?: string } | null;
      if (!lookupError && lookupData?.email) {
        const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
          email: lookupData.email,
          password: cleanPass,
        });

        if (authError || !authData.user) {
          return { success: false, error: authError?.message || 'Credenciais inválidas.' };
        }

        // Os dados de perfil são consultados somente após autenticação, pelo ID da própria sessão.
        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', authData.user.id)
          .maybeSingle();

        if (profileError || !profileData) {
          await supabase.auth.signOut();
          return { success: false, error: 'Conta autenticada, mas perfil não encontrado no banco compartilhado. Solicite a regularização ao Administrador.' };
        }

        if (profileData.active === false || ['PENDENTE', 'REJEITADO', 'INATIVO', 'EXCLUIDO'].includes(profileData.approval_status)) {
          await supabase.auth.signOut();
          return { success: false, error: profileData.approval_status === 'PENDENTE' ? 'Cadastro aguardando aprovação do Administrador.' : 'Acesso bloqueado: este usuário não está ativo.' };
        }

        const mappedUser: UserProfile = {
          id: profileData.id,
          username: profileData.username || profileData.email?.split('@')[0] || lookupData.email.split('@')[0],
          email: profileData.email || lookupData.email,
          name: profileData.full_name || profileData.username || profileData.email || lookupData.email,
          graduacao: profileData.graduacao || '',
          re: profileData.re || '',
          role: normalizeProfileRole(profileData.role),
          pelotao: profileData.pelotao || 'ROCAM',
          passwordHash: '',
          salt: '',
          createdAt: profileData.created_at || new Date().toISOString(),
          isActive: profileData.active !== false,
          status: profileData.approval_status === 'PENDENTE' ? 'PENDENTE' : profileData.approval_status === 'REJEITADO' ? 'REJEITADO' : profileData.active === false ? 'INATIVO' : 'ATIVO',
          lastLogin: new Date().toISOString(),
        };

        setUsers((prev) => {
          const without = prev.filter((u) => u.id !== mappedUser.id);
          const next = [mappedUser, ...without];
          saveUsersToStorage(next);
          return next;
        });
        saveSavedSession(createSessionForUser(mappedUser));
        setCurrentUser(mappedUser);
        if (mappedUser.role === 'ADMIN') markFirstAdminQuickAccessUsed();
        return { success: true };
      }
    } catch (error: any) {
      console.error('Falha na autenticação compartilhada do Supabase:', error);
      return { success: false, error: error?.message || 'Não foi possível validar o acesso no servidor. Verifique a conexão e tente novamente.' };
    }

    return {
      success: false,
      error: 'Credenciais inválidas ou conta não cadastrada/ativa no banco compartilhado. Confira e-mail/usuário/RE e senha.',
    };
  };

  // O acesso rápido local foi desativado: sessão local não comprova identidade.
  // Todo acesso precisa passar por Supabase Auth com credenciais válidas.
  const quickLoginAs = async (_role: 'ADMIN' | 'OPERADOR', _specificUserId?: string): Promise<boolean> => {
    return false;
  };

  const logout = () => {
    void supabase.auth.signOut();
    clearSavedSession();
    setCurrentUser(null);
  };

  /**
   * Self-registration requested by user (requires Admin approval, except 1st admin)
   */
  const registerUserRequest = async (data: {
    username: string; email?: string; name: string; graduacao: string; re: string;
    role: UserRole; pelotao: string; password: string;
  }): Promise<{ success: boolean; isFirstAdmin?: boolean; error?: string }> => {
    const cleanUser = data.username.trim().toLowerCase();
    const cleanEmail = data.email?.trim().toLowerCase() || '';
    const cleanRe = data.re.trim();
    if (!cleanUser || !data.name.trim() || !cleanRe) return { success: false, error: 'Preencha nome, usuário e RE.' };
    if (!cleanEmail || !cleanEmail.includes('@')) return { success: false, error: 'O e-mail é obrigatório para criar o acesso em todos os celulares.' };
    if (!data.password || data.password.length < 6) return { success: false, error: 'A senha deve ter no mínimo 6 caracteres.' };

    try {
      const { data: existing } = await supabase.from('profiles').select('id,email,username,re')
        .or(`email.eq.${cleanEmail},username.eq.${cleanUser},re.eq.${cleanRe}`).limit(1).maybeSingle();
      if (existing) return { success: false, error: 'Já existe um usuário com este e-mail, usuário ou RE.' };

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail, password: data.password,
        options: { data: { full_name: data.name.trim(), username: cleanUser, re: cleanRe, graduacao: data.graduacao, pelotao: data.pelotao.trim() || 'ROCAM' } }
      });
      let registeredAuthUser = signUpData?.user || null;
      let recoveredExistingAuth = false;
      if (signUpError) {
        if (/already registered|already exists/i.test(signUpError.message)) {
          // Pode existir uma conta Auth sem perfil. Recuperamos apenas com a senha correta.
          const { data: existingLogin, error: existingLoginError } = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password: data.password,
          });
          if (existingLoginError || !existingLogin.user) {
            return { success: false, error: 'Este e-mail já existe na autenticação, mas a senha não pôde ser confirmada. Entre com a conta existente ou recupere a senha.' };
          }
          registeredAuthUser = existingLogin.user;
          recoveredExistingAuth = true;
        } else {
          return { success: false, error: signUpError.message };
        }
      }
      if (!registeredAuthUser) return { success: false, error: 'O Supabase não retornou o usuário criado.' };

      // A primeira conta administrativa nunca é ativada por decisão do navegador.
      // Solicitações de perfil ADMIN ficam pendentes até aprovação de um administrador autenticado.
      const isFirstAdmin = false;

      const { error: profileError } = await supabase.from('profiles').upsert({
        id: registeredAuthUser.id,
        full_name: data.name.trim(),
        role: isFirstAdmin || (!recoveredExistingAuth && data.role === 'ADMIN') ? 'admin' : 'operador',
        active: isFirstAdmin,
        approval_status: isFirstAdmin ? 'ATIVO' : 'PENDENTE',
        email: cleanEmail,
        username: cleanUser,
        re: cleanRe,
        graduacao: data.graduacao,
        pelotao: data.pelotao.trim() || 'ROCAM',
      }, { onConflict: 'id' });

      if (profileError) {
        console.error('Falha ao salvar perfil no Supabase:', profileError);
        await supabase.auth.signOut();
        return {
          success: false,
          error: 'A conta de autenticação foi criada, mas o perfil não pôde ser salvo. Não tente cadastrar novamente com outro e-mail. Solicite a recuperação do cadastro ao Administrador. Detalhe: ' + profileError.message,
        };
      }

      const salt = generateSalt();
      const passwordHash = await hashPassword(data.password, salt);

      const mapped: UserProfile = {
        id: registeredAuthUser.id,
        username: cleanUser,
        email: cleanEmail,
        name: data.name.trim(),
        graduacao: data.graduacao,
        re: cleanRe,
        role: isFirstAdmin || (!recoveredExistingAuth && data.role === 'ADMIN') ? 'ADMIN' : 'OPERADOR',
        pelotao: data.pelotao.trim() || 'ROCAM',
        passwordHash,
        salt,
        createdAt: new Date().toISOString(),
        isActive: isFirstAdmin,
        status: isFirstAdmin ? 'ATIVO' : 'PENDENTE',
        lastLogin: isFirstAdmin ? new Date().toISOString() : undefined,
      };

      setUsers((prev) => {
        const next = [mapped, ...prev.filter((u) => u.id !== mapped.id && u.username !== cleanUser && u.re !== cleanRe)];
        saveUsersToStorage(next);
        return next;
      });

      if (isFirstAdmin) {
        setCurrentUser(mapped);
        saveSavedSession(createSessionForUser(mapped));
        markFirstAdminQuickAccessUsed();
      } else {
        await supabase.auth.signOut();
      }
      return { success: true, isFirstAdmin };
    } catch (e: any) {
      console.error('Falha no cadastro compartilhado do Supabase:', e);
      return {
        success: false,
        error: e?.message || 'Não foi possível salvar o cadastro no banco compartilhado. Verifique a conexão e tente novamente.'
      };
    }
  };

  /**
   * Admin-created user (pre-authorized by Admin)
   */
  const createUser = async (data: {
    username: string; email?: string; name: string; graduacao: string; re: string;
    role: UserRole; pelotao: string; password: string;
  }): Promise<{ success: boolean; error?: string }> => {
    const cleanUser = data.username.trim().toLowerCase();
    const cleanEmail = data.email?.trim().toLowerCase() || '';
    if (!cleanUser || !cleanEmail || !data.name.trim() || !data.re.trim()) {
      return { success: false, error: 'Nome, usuário, e-mail e RE são obrigatórios.' };
    }
    if (!data.password || data.password.length < 6) {
      return { success: false, error: 'A senha deve ter no mínimo 6 caracteres.' };
    }
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return { success: false, error: 'Somente Administrador pode cadastrar usuários.' };
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) return { success: false, error: 'Sessão do administrador expirada. Entre novamente.' };

      const { data: result, error } = await supabase.functions.invoke('admin-user-management', {
        body: {
          action: 'create_user',
          email: cleanEmail,
          password: data.password,
          username: cleanUser,
          name: data.name.trim(),
          graduacao: data.graduacao,
          re: data.re.trim(),
          pelotao: data.pelotao.trim() || 'ROCAM',
          role: data.role
        },
        headers: { Authorization: `Bearer ${accessToken}` }
      });

      if (error || !result?.success) {
        // Supabase FunctionsHttpError guarda a resposta original em error.context.
        // Ler o JSON permite exibir a causa real devolvida pela Edge Function,
        // em vez da mensagem genérica "Edge Function returned a non-2xx status code".
        let functionError = '';
        if (error && typeof error === 'object' && 'context' in error) {
          try {
            const response = (error as { context?: Response }).context;
            if (response && typeof response.json === 'function') {
              const payload = await response.json();
              functionError = payload?.error || payload?.message || '';
            }
          } catch {
            // Mantém a mensagem padrão se a resposta não contiver JSON legível.
          }
        }
        return {
          success: false,
          error: result?.error || functionError || error?.message || 'Não foi possível criar o usuário no Supabase.'
        };
      }

      const mappedUser: UserProfile = {
        id: result.userId,
        username: cleanUser,
        email: cleanEmail,
        name: data.name.trim(),
        graduacao: data.graduacao,
        re: data.re.trim(),
        role: data.role,
        pelotao: data.pelotao.trim() || 'ROCAM',
        passwordHash: '',
        salt: '',
        createdAt: new Date().toISOString(),
        isActive: true,
        status: 'ATIVO',
        aprovadoPor: currentUser.name || 'Administrador',
        aprovadoEm: new Date().toISOString()
      };

      setUsers(prev => [mappedUser, ...prev.filter(u => u.id !== mappedUser.id)]);
      return { success: true };
    } catch (e: any) {
      console.error('Erro ao criar usuário no Supabase:', e);
      return { success: false, error: e?.message || 'Não foi possível concluir o cadastro.' };
    }
  };

  /**
   * Admin authorizes / approves a pending user registration
   */
  const approveUser = async (
    userId: string,
    targetRole?: UserRole
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || currentUser.role !== 'ADMIN') return { success: false, error: 'Somente Administrador pode aprovar usuários.' };
    const { data: target, error: readError } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (readError || !target) return { success: false, error: readError?.message || 'Usuário não localizado no banco compartilhado.' };
    const finalRole = targetRole || (target.role === 'admin' ? 'ADMIN' : target.role === 'adjunto' ? 'ADJUNTO' : 'OPERADOR');
    const { data: saved, error } = await supabase.from('profiles').update({
      role: finalRole === 'ADMIN' ? 'admin' : finalRole === 'ADJUNTO' ? 'adjunto' : 'operador', active: true, approval_status: 'ATIVO', updated_at: new Date().toISOString()
    }).eq('id', userId).select('*').maybeSingle();
    if (error || !saved) return { success: false, error: error?.message || 'Não foi possível salvar a aprovação no Supabase.' };
    const updated: UserProfile = {
      id: saved.id, username: saved.username || saved.email?.split('@')[0] || '', email: saved.email || '',
      name: saved.full_name || saved.username || '', graduacao: saved.graduacao || '', re: saved.re || '',
      role: finalRole, pelotao: saved.pelotao || 'ROCAM', passwordHash: '', salt: '',
      createdAt: saved.created_at || new Date().toISOString(), isActive: true, status: 'ATIVO',
      aprovadoPor: currentUser.name || 'Administrador', aprovadoEm: new Date().toISOString()
    };
    setUsers(prev => [updated, ...prev.filter(u => u.id !== userId)]);
    return { success: true };
  };

  /**
   * Admin rejects a pending user registration
   */
  const rejectUser = async (
    userId: string,
    motivo?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || currentUser.role !== 'ADMIN') return { success: false, error: 'Somente Administrador pode rejeitar usuários.' };
    const { data: saved, error } = await supabase.from('profiles').update({
      active: false, approval_status: 'REJEITADO', updated_at: new Date().toISOString()
    }).eq('id', userId).select('*').maybeSingle();
    if (error || !saved) return { success: false, error: error?.message || 'Não foi possível registrar a rejeição no Supabase.' };
    const updated: UserProfile = {
      id: saved.id, username: saved.username || saved.email?.split('@')[0] || '', email: saved.email || '',
      name: saved.full_name || saved.username || '', graduacao: saved.graduacao || '', re: saved.re || '',
      role: normalizeProfileRole(saved.role), pelotao: saved.pelotao || 'ROCAM',
      passwordHash: '', salt: '', createdAt: saved.created_at || new Date().toISOString(),
      isActive: false, status: 'REJEITADO', motivoRejeicao: motivo || 'Cadastro não homologado pelo Administrador.'
    };
    setUsers(prev => [updated, ...prev.filter(u => u.id !== userId)]);
    return { success: true };
  };

  const updateUser = async (
    userId: string,
    data: Partial<UserProfile>
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || currentUser.role !== 'ADMIN') return { success: false, error: 'Somente Administrador pode alterar usuários.' };
    const dbUpdate: Record<string, unknown> = {};
    if (data.username !== undefined) dbUpdate.username = data.username.trim().toLowerCase();
    if (data.email !== undefined) dbUpdate.email = data.email.trim().toLowerCase();
    if (data.name !== undefined) dbUpdate.full_name = data.name.trim();
    if (data.graduacao !== undefined) dbUpdate.graduacao = data.graduacao;
    if (data.re !== undefined) dbUpdate.re = data.re.trim();
    if (data.pelotao !== undefined) dbUpdate.pelotao = data.pelotao.trim() || 'ROCAM';
    if (data.role !== undefined) dbUpdate.role = data.role.toLowerCase();
    if (data.isActive !== undefined) dbUpdate.active = data.isActive;
    if (data.status !== undefined) dbUpdate.approval_status = data.status;
    dbUpdate.updated_at = new Date().toISOString();
    const { data: saved, error } = await supabase.from('profiles').update(dbUpdate).eq('id', userId).select('*').maybeSingle();
    if (error || !saved) return { success: false, error: error?.message || 'Não foi possível salvar a alteração no Supabase.' };
    const updated: UserProfile = {
      id: saved.id, username: saved.username || saved.email?.split('@')[0] || '', email: saved.email || '',
      name: saved.full_name || saved.username || '', graduacao: saved.graduacao || '', re: saved.re || '',
      role: normalizeProfileRole(saved.role), pelotao: saved.pelotao || 'ROCAM',
      passwordHash: '', salt: '', createdAt: saved.created_at || new Date().toISOString(),
      isActive: saved.active !== false,
      status: saved.approval_status === 'PENDENTE' ? 'PENDENTE' : saved.approval_status === 'REJEITADO' ? 'REJEITADO' : saved.active === false ? 'INATIVO' : 'ATIVO'
    };
    setUsers(prev => [updated, ...prev.filter(u => u.id !== userId)]);
    if (currentUser.id === userId) setCurrentUser(updated);
    return { success: true };
  };

  /**
   * Admin deletes a user - requires Admin password confirmation
   */
  const deleteUser = async (
    userId: string,
    adminPassword?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || currentUser.role !== 'ADMIN') return { success: false, error: 'Acesso negado: somente administradores podem excluir usuários.' };
    if (currentUser.id === userId) return { success: false, error: 'Você não pode excluir sua própria conta de administrador por aqui.' };
    if (adminPassword?.trim()) {
      const valid = await verifyPassword(adminPassword, currentUser.passwordHash, currentUser.salt);
      if (!valid) return { success: false, error: 'Senha de administrador incorreta. Exclusão cancelada.' };
    }
    const target = users.find(u => u.id === userId);
    if (target?.role === 'ADMIN' && target.status === 'ATIVO' &&
        users.filter(u => u.id !== userId && u.role === 'ADMIN' && u.isActive && u.status === 'ATIVO').length === 0) {
      return { success: false, error: 'Não é possível excluir o único administrador ativo do sistema.' };
    }
    const { error } = await supabase.from('profiles').update({
      active: false, approval_status: 'EXCLUIDO', updated_at: new Date().toISOString()
    }).eq('id', userId);
    if (error) return { success: false, error: error.message || 'Não foi possível registrar a exclusão no banco compartilhado.' };
    const next = users.filter(u => u.id !== userId);
    setUsers(next);
    await saveUsersToStorage(next);
    return { success: true };
  };

  /**
   * Batch delete multiple users (Admin only)
   */
  const deleteMultipleUsers = async (
    userIds: string[]
  ): Promise<{ success: boolean; deletedCount: number; error?: string }> => {
    if (!currentUser || currentUser.role !== 'ADMIN') return { success: false, deletedCount: 0, error: 'Somente administradores podem excluir usuários.' };
    const ids = [...new Set(userIds)].filter(id => id !== currentUser.id);
    if (!ids.length) return { success: false, deletedCount: 0, error: 'Nenhum outro usuário selecionado para exclusão.' };
    const remainingAdmins = users.filter(u => !ids.includes(u.id) && u.role === 'ADMIN' && u.isActive && u.status === 'ATIVO');
    if (!remainingAdmins.length) return { success: false, deletedCount: 0, error: 'O sistema deve manter pelo menos 1 Administrador ativo.' };
    const { error } = await supabase.from('profiles').update({
      active: false, approval_status: 'EXCLUIDO', updated_at: new Date().toISOString()
    }).in('id', ids);
    if (error) return { success: false, deletedCount: 0, error: error.message || 'Não foi possível excluir os usuários no banco compartilhado.' };
    const next = users.filter(u => !ids.includes(u.id));
    setUsers(next);
    await saveUsersToStorage(next);
    return { success: true, deletedCount: ids.length };
  };

  /**
   * User deletes their own account
   */
  const deleteOwnAccount = async (password: string): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser) {
      return { success: false, error: 'Nenhum usuário conectado.' };
    }

    // Verify password
    const isPassValid = await verifyPassword(password, currentUser.passwordHash, currentUser.salt);
    if (!isPassValid) {
      return { success: false, error: 'Senha incorreta. Não foi possível confirmar a exclusão da conta.' };
    }

    // If current user is Admin, verify that another active Admin exists
    if (currentUser.role === 'ADMIN') {
      const otherActiveAdmins = users.filter(
        (u) => u.role === 'ADMIN' && u.id !== currentUser.id && u.isActive && u.status === 'ATIVO'
      );
      if (otherActiveAdmins.length === 0) {
        return {
          success: false,
          error:
            'Você é o único Administrador ativo no sistema. Antes de excluir sua conta, promova outro militar ao perfil de Administrador.',
        };
      }
    }

    const nextUsers = users.filter((u) => u.id !== currentUser.id);
    setUsers(nextUsers);
    saveUsersToStorage(nextUsers);

    logout();
    return { success: true };
  };

  const changePassword = async (
    userId: string,
    newPass: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!newPass || newPass.trim().length < 6) {
      return { success: false, error: 'A nova senha deve ter no mínimo 6 caracteres.' };
    }
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return { success: false, error: 'Somente Administrador pode alterar senhas.' };
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) return { success: false, error: 'Sessão do administrador expirada. Entre novamente.' };

      const { data: result, error } = await supabase.functions.invoke('admin-user-management', {
        body: { action: 'change_password', userId, newPassword: newPass.trim() },
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (error || !result?.success) {
        return { success: false, error: result?.error || error?.message || 'Não foi possível alterar a senha.' };
      }
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Não foi possível alterar a senha.' };
    }
  };

  const reset3CpmPasswords = async (): Promise<{ success: boolean; updated?: number; skipped?: number; failed?: number; total?: number; error?: string }> => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return { success: false, error: 'Somente Administrador pode redefinir as senhas.' };
    }
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) return { success: false, error: 'Sessão do administrador expirada. Entre novamente.' };
      const { data, error } = await supabase.functions.invoke('admin-user-management', {
        body: { action: 'bulk_reset_3cpm_passwords' },
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (error || !data?.success) {
        return {
          success: false,
          total: data?.total,
          updated: data?.updated,
          skipped: data?.skipped,
          failed: data?.failed,
          error: data?.error || error?.message || 'Não foi possível redefinir as senhas.'
        };
      }
      return { success: true, total: data.total, updated: data.updated, skipped: data.skipped, failed: data.failed };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Não foi possível redefinir as senhas.' };
    }
  };

  const sendPasswordRecoveryEmail = async (userId: string): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return { success: false, error: 'Somente Administrador pode enviar links de recuperação.' };
    }
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) return { success: false, error: 'Sessão do administrador expirada. Entre novamente.' };
      const { data, error } = await supabase.functions.invoke('admin-user-management', {
        body: { action: 'send_password_recovery_email', userId },
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (error || !data?.success) return { success: false, error: data?.error || error?.message || 'Não foi possível enviar o e-mail de recuperação.' };
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Não foi possível enviar o e-mail de recuperação.' };
    }
  };

  const generatePasswordRecoveryLink = async (userId: string): Promise<{ success: boolean; link?: string; error?: string }> => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return { success: false, error: 'Somente Administrador pode gerar links de recuperação.' };
    }
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) return { success: false, error: 'Sessão do administrador expirada. Entre novamente.' };
      const { data, error } = await supabase.functions.invoke('admin-user-management', {
        body: { action: 'generate_password_recovery_link', userId },
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (error || !data?.success || !data?.link) {
        return { success: false, error: data?.error || error?.message || 'Não foi possível gerar o link de recuperação.' };
      }
      return { success: true, link: data.link };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Não foi possível gerar o link de recuperação.' };
    }
  };

  /**
   * Reset password via security verification (RE or Email matching user record)
   */
  const resetPasswordByRecovery = async (
    identifier: string,
    emailOrRe: string,
    newPass: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!identifier.trim()) {
      return { success: false, error: 'Informe seu Usuário ou RE funcional.' };
    }
    if (!emailOrRe.trim()) {
      return { success: false, error: 'Informe o E-mail cadastrado ou confirme seu RE funcional.' };
    }
    if (!newPass || newPass.trim().length < 4) {
      return { success: false, error: 'A nova senha deve possuir pelo menos 4 caracteres.' };
    }

    const cleanId = identifier.trim().toLowerCase();
    const cleanIdDigits = cleanId.replace(/[^0-9]/g, '');
    const cleanConfirm = emailOrRe.trim().toLowerCase();
    const cleanConfirmDigits = cleanConfirm.replace(/[^0-9]/g, '');

    const currentList = users.length > 0 ? users : await loadUsersFromStorage();

    const checkCandidate = (u: UserProfile) => {
      const uName = u.username.toLowerCase();
      const uRe = u.re.replace(/[^0-9]/g, '');
      const uEmail = (u.email || '').toLowerCase();

      const idMatches =
        uName === cleanId ||
        (cleanIdDigits.length >= 4 && uRe.includes(cleanIdDigits)) ||
        u.id === cleanId;

      if (!idMatches) return false;

      // Email match or RE confirmation
      const emailMatches = Boolean(uEmail && uEmail === cleanConfirm);
      const reMatches = Boolean(cleanConfirmDigits.length >= 4 && uRe.includes(cleanConfirmDigits));
      const userMatches = Boolean(uName === cleanConfirm);

      return emailMatches || reMatches || userMatches;
    };

    let candidate = currentList.find(checkCandidate);

    if (!candidate) {
      const freshList = await loadUsersFromStorage();
      candidate = freshList.find(checkCandidate);
    }

    if (!candidate) {
      return {
        success: false,
        error:
          'Dados de validação não conferem com o militar cadastrado. Verifique o RE/E-mail ou solicite a redefinição ao Oficial da Seção de Logística / P-4.',
      };
    }

    return changePassword(candidate.id, newPass);
  };

  const toggleUserActive = async (userId: string): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      return { success: false, error: 'Somente Administrador pode alterar o acesso.' };
    }
    if (currentUser.id === userId) {
      return { success: false, error: 'Você não pode desativar seu próprio acesso.' };
    }

    const target = users.find(u => u.id === userId);
    if (!target) return { success: false, error: 'Usuário não localizado.' };

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) return { success: false, error: 'Sessão do administrador expirada. Entre novamente.' };

      const { data: result, error } = await supabase.functions.invoke('admin-user-management', {
        body: { action: 'set_active', userId, active: !target.isActive },
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (error || !result?.success) {
        return { success: false, error: result?.error || error?.message || 'Não foi possível alterar o acesso.' };
      }

      const updated: UserProfile = {
        ...target,
        isActive: !target.isActive,
        status: (!target.isActive ? 'ATIVO' : 'INATIVO') as UserAccountStatus,
      };
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Não foi possível alterar o acesso.' };
    }
  };

  /**
   * Admin restores default users - requires Admin password confirmation
   */
  const resetUsersToDefault = async (
    adminPassword?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser) {
      return { success: false, error: 'Administrador não autenticado.' };
    }

    // Security check: Must confirm admin password
    if (!adminPassword || !adminPassword.trim()) {
      return { success: false, error: 'Digite sua senha de administrador para autorizar a restauração padrão.' };
    }

    const isPassValid = await verifyPassword(adminPassword, currentUser.passwordHash, currentUser.salt);
    if (!isPassValid) {
      return { success: false, error: 'Senha de administrador incorreta. Restauração cancelada.' };
    }

    // INITIAL_USERS already contains the full set of 20 Admins and 300 Operators with pre-computed hashes
    const seededUsers: UserProfile[] = INITIAL_USERS.map((user) => ({
      ...user,
      status: 'ATIVO',
      isActive: true,
    }));

    setUsers(seededUsers);
    saveUsersToStorage(seededUsers);

    // If current user is not in seeded, log out
    if (currentUser && !seededUsers.some((u) => u.id === currentUser.id)) {
      logout();
    }

    return { success: true };
  };

  /**
   * Resetar para um administrador local não é permitido.
   * Essa operação deve ser feita por procedimento seguro no servidor.
   */
  const resetToFirstAdmin = async (_customAdminData?: {
    username: string;
    name: string;
    graduacao: string;
    re: string;
    pelotao: string;
    password: string;
  }): Promise<{ success: boolean; error?: string }> => {
    return { success: false, error: 'A criação ou restauração do administrador deve ser feita por procedimento seguro no servidor. Nenhuma conta foi alterada.' };
  };

  /**
   * O bootstrap de administrador não pode criar uma sessão local.
   * O primeiro administrador deve ser provisionado por um fluxo seguro no servidor.
   */
  const liberarPrimeiroAcesso = async (): Promise<boolean> => {
    return false;
  };

  const pendingUsers = users.filter((u) => u.status === 'PENDENTE');
  const pendingApprovalsCount = pendingUsers.length;

  const isAuthenticated = !!currentUser && currentUser.isActive && currentUser.status === 'ATIVO';
  const isAdmin = currentUser?.role === 'ADMIN';
  const isOperator = currentUser?.role === 'OPERADOR';

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAuthenticated,
        isAdmin,
        isOperator,
        users,
        pendingUsers,
        pendingApprovalsCount,
        isLoading,
        login,
        quickLoginAs,
        logout,
        registerUserRequest,
        createUser,
        approveUser,
        rejectUser,
        updateUser,
        deleteUser,
        deleteMultipleUsers,
        deleteOwnAccount,
        changePassword,
        reset3CpmPasswords,
        sendPasswordRecoveryEmail,
        generatePasswordRecoveryLink,
        resetPasswordByRecovery,
        toggleUserActive,
        resetUsersToDefault,
        resetToFirstAdmin,
        firstAdminQuickAccessUsed,
        markFirstAdminQuickAccessUsed,
        liberarPrimeiroAcesso,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
