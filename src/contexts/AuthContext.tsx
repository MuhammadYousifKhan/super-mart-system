import React, { useState, useEffect, useMemo, useRef, ReactNode, useCallback } from 'react';
import type { Role, StaffUser } from '@/types/showroom';
import { permissionsFor, type Permissions } from '@/lib/showroom/permissions';
import { createClient, type User as SupabaseAuthUser } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { AuthContext } from './AuthContextValue';

type User = StaffUser;
type UserRole = Role;

export interface UserCredentials {
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
  branchId?: string;
}

export interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => void;
  isAdmin: boolean;
  /** What the signed-in user may do (see lib/showroom/permissions.ts). */
  can: Permissions;
  /** Changes the signed-in user's own name, email (local mode only) or password. */
  updateCredentials: (
    oldEmail: string,
    newCredentials: Partial<UserCredentials>,
    currentPassword?: string
  ) => Promise<boolean>;
  getUsers: () => ManagedUser[];
  createUser: (credentials: Omit<UserCredentials, 'role'> & { role?: UserRole }) => Promise<boolean>;
  deleteUser: (email: string) => Promise<boolean>;
  setUserRole: (email: string, role: UserRole) => Promise<boolean>;
  setUserPassword: (email: string, password: string) => Promise<boolean>;
  setUserBranch: (email: string, branchId: string) => Promise<boolean>;
  /** Email addresses can only be changed in local mode (in Supabase a change needs email confirmation). */
  canChangeEmail: boolean;
  resetPassword: (email: string) => Promise<boolean>;
}

export interface ManagedUser extends UserCredentials {
  /** Supabase auth user id (not set in local mode). */
  id?: string;
}

// Staff accounts are created, deleted and changed by the "manage-users" Edge Function, which holds
// the service-role key on the server and only acts for admins.
async function callManageUsers(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.functions.invoke('manage-users', { body });
  if (!error) return { ok: true };

  let message = error.message;
  const response = (error as { context?: Response }).context;
  if (response && typeof response.json === 'function') {
    if (response.status === 404) {
      return { ok: false, error: 'User management is not set up yet: deploy the "manage-users" Edge Function in Supabase.' };
    }
    try {
      const detail = await response.json();
      message = detail?.error || detail?.message || message;
    } catch {
      /* not JSON */
    }
  } else if (/failed to send|fetch|network|timed out|abort/i.test(message)) {
    message = 'No connection to the server. Adding or changing users needs internet.';
  }
  return { ok: false, error: message };
}

// ============================================================
// Local / Demo Mode
// Activated automatically when VITE_SUPABASE_URL is not set.
// ============================================================
const IS_LOCAL_MODE = !import.meta.env.VITE_SUPABASE_URL;
const LOCAL_SESSION_KEY = 'showroom_local_session';

const DEFAULT_LOCAL_USERS: UserCredentials[] = [
  { email: 'admin@pos.com', password: 'password', fullName: 'Owner (Admin)', role: 'admin' },
  { email: 'manager@pos.com', password: 'password', fullName: 'Showroom Manager', role: 'manager' },
  { email: 'sales@pos.com', password: 'password', fullName: 'Salesperson', role: 'salesperson' },
];

const LOCAL_USERS_KEY = 'showroom_local_users';

function getLocalUsers(): UserCredentials[] {
  try {
    const stored = localStorage.getItem(LOCAL_USERS_KEY);
    if (stored) {
      const users = JSON.parse(stored) as UserCredentials[];
      return users.map((u) => ({ ...u, role: normalizeUserRole(u.role) }));
    }
  } catch { /* ignore */ }
  return DEFAULT_LOCAL_USERS;
}

function saveLocalUsers(users: UserCredentials[]) {
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
}

// ============================================================
// Saved profile
// The signed-in user is remembered on this PC until they sign out, so the app can
// reopen (even without internet) without asking the server who they are.
// ============================================================
const CACHED_PROFILE_KEY = 'showroom_cached_profile_v1';

function readCachedProfile(): User | null {
  try {
    const raw = localStorage.getItem(CACHED_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.id && parsed.email && parsed.role ? (parsed as User) : null;
  } catch {
    return null;
  }
}

function writeCachedProfile(user: User) {
  try {
    localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(user));
  } catch { /* storage full or blocked: the app still works for this run */ }
}

function clearCachedProfile() {
  try {
    localStorage.removeItem(CACHED_PROFILE_KEY);
  } catch { /* ignore */ }
}

function cachedRoleFor(userId: string): UserRole | null {
  const cached = readCachedProfile();
  return cached && cached.id === userId ? cached.role : null;
}

/** Removes the Supabase session from this PC (signOut cannot do it while offline). */
function clearStoredSupabaseSession() {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith('sb-') && key.endsWith('-auth-token'))
      .forEach((key) => localStorage.removeItem(key));
  } catch { /* ignore */ }
}

function isNetworkLikeError(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name ?? '';
  const status = (err as { status?: number } | null)?.status;
  const message = (err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err ?? '')).toLowerCase();
  return (
    name === 'AuthRetryableFetchError' ||
    status === 0 ||
    message.includes('failed to fetch') ||
    message.includes('networkerror') ||
    message.includes('network request failed') ||
    message.includes('load failed') ||
    message.includes('timed out') ||
    message.includes('name_not_resolved') ||
    message.includes('err_internet_disconnected')
  );
}

// ============================================================
// Supabase helpers (used only when Supabase is configured)
// ============================================================

function withTimeout<T>(promise: PromiseLike<T>, timeoutMs: number, timeoutMessage: string): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => {
      window.setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
    }),
  ]);
}

const SESSION_REQUEST_TIMEOUT_MS = 8000;
const PROFILE_REQUEST_TIMEOUT_MS = 10000;

type UserRoleRow = {
  role?: string | null;
  branch_id?: string | null;
  full_name?: string | null;
  fullName?: string | null;
  name?: string | null;
  email?: string | null;
  user_id?: string | null;
  userId?: string | null;
};

function normalizeUserRole(role: string | null | undefined): UserRole {
  const normalized = (role || '').trim().toLowerCase();
  if (normalized === 'admin') return 'admin';
  if (normalized === 'manager') return 'manager';
  return 'salesperson';
}

function resolveDisplayName(row: UserRoleRow | null, fallbackEmail: string): string {
  return row?.full_name || row?.fullName || row?.name || fallbackEmail.split('@')[0];
}

function resolveDisplayNameFromAuthUser(authUser: SupabaseAuthUser | null, fallbackEmail: string): string {
  const metadata = authUser?.user_metadata || {};
  return (
    metadata.full_name ||
    metadata.fullName ||
    metadata.name ||
    metadata.display_name ||
    fallbackEmail.split('@')[0]
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [dbUsers, setDbUsers] = useState<ManagedUser[]>([]);
  const hasLoggedProfileTimeout = useRef(false);
  const currentUserRef = useRef<User | null>(null);

  // ----------------------------------------------------------
  // LOCAL MODE: simple credential check against localStorage
  // ----------------------------------------------------------
  useEffect(() => {
    currentUserRef.current = user;
  }, [user]);

  const fetchAllUsers = useCallback(async () => {
    if (IS_LOCAL_MODE) return;
    try {
      const { data } = await supabase.from('user_roles').select('user_id, email, role, full_name, branch_id');
      if (data) {
        const next: ManagedUser[] = data.map((d) => ({
          id: d.user_id,
          email: d.email,
          password: '***',
          fullName: d.full_name,
          role: normalizeUserRole(d.role),
          branchId: d.branch_id || undefined,
        }));
        // The list is re-read on every token refresh: keep the same one when nothing changed, so the app is not re-drawn.
        setDbUsers((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      }
    } catch (err) {
      console.error('Failed to fetch all users:', err);
    }
  }, []);

  const applyUser = useCallback((next: User) => {
    // The profile is re-read on every token refresh and tab focus. When nothing changed the same
    // object is kept, so the app is not re-drawn and cloud sync is not restarted.
    setUser((prev) =>
      prev &&
      prev.id === next.id &&
      prev.email === next.email &&
      prev.fullName === next.fullName &&
      prev.role === next.role &&
      prev.branchId === next.branchId
        ? prev
        : next
    );
    writeCachedProfile(next);
  }, []);

  /** Loads the role of a signed-in login. Returns false when the login is not showroom staff. */
  const loadUserProfile = useCallback(async (userId: string, email: string, authUser: SupabaseAuthUser | null = null): Promise<boolean> => {
    let isStaff = true;
    try {
      // Falls back to the role saved at the last successful sign-in, so an admin who is offline
      // is not demoted to salesperson just because the role lookup could not reach the server.
      const lastKnownRoleForThisUser: UserRole | null =
        currentUserRef.current?.id === userId ? currentUserRef.current.role : cachedRoleFor(userId);

      // Primary lookup by authenticated user id
      const { data: roleByUserId, error: byUserIdError } = await withTimeout(
        supabase.from('user_roles').select('*').eq('user_id', userId).maybeSingle(),
        PROFILE_REQUEST_TIMEOUT_MS,
        'User role query by user_id timed out'
      );

      if (byUserIdError) {
        const message = (byUserIdError.message || '').toLowerCase();
        const isSchemaOrServerIssue =
          message.includes('schema cache') ||
          message.includes('could not find the table') ||
          message.includes('relation') ||
          !!byUserIdError.code?.startsWith('5');

        if (isSchemaOrServerIssue) {
          console.warn('User roles table is unavailable. Falling back to salesperson role.');
          toast.warning('User roles table not found. Defaulting to Salesperson. Run SHOWROOM_SETUP.sql in Supabase.');
        } else {
          console.error('Failed to fetch user role by user_id:', byUserIdError);
          toast.warning('Could not load your role. Defaulting to Salesperson. Check the user_roles row for this login.');
        }

        applyUser({
          id: userId,
          email,
          fullName: resolveDisplayNameFromAuthUser(authUser, email),
          role: lastKnownRoleForThisUser ?? 'salesperson',
        });
        return;
      }

      let resolvedRoleRow: UserRoleRow | null = (roleByUserId as UserRoleRow | null) || null;

      if (!resolvedRoleRow) {
        const { data: roleByEmail, error: byEmailError } = await withTimeout(
          supabase.from('user_roles').select('*').eq('email', email).maybeSingle(),
          PROFILE_REQUEST_TIMEOUT_MS,
          'User role query by email timed out'
        );

        if (byEmailError) {
          const message = (byEmailError.message || '').toLowerCase();
          const isSchemaOrServerIssue =
            message.includes('schema cache') ||
            message.includes('could not find the table') ||
            message.includes('relation') ||
            !!byEmailError.code?.startsWith('5');

          if (isSchemaOrServerIssue) {
            console.warn('User roles table is unavailable. Falling back to salesperson role.');
            toast.warning('User roles table not found. Defaulting to Salesperson. Run SHOWROOM_SETUP.sql in Supabase.');
          } else {
            console.error('Failed to fetch user role by email fallback:', byEmailError);
            toast.warning('Could not load your role. Defaulting to Salesperson. Check the user_roles row for this login.');
          }

          applyUser({
            id: userId,
            email,
            fullName: resolveDisplayNameFromAuthUser(authUser, email),
            role: lastKnownRoleForThisUser ?? 'salesperson',
          });
          return;
        }

        resolvedRoleRow = (roleByEmail as UserRoleRow | null) || null;
      }


      if (resolvedRoleRow) {
        const resolvedRole = normalizeUserRole(resolvedRoleRow.role);
        applyUser({
          id: userId,
          email,
          fullName: resolveDisplayName(resolvedRoleRow, email),
          role: resolvedRole,
          branchId: resolvedRoleRow.branch_id || undefined,
        });
        // Every role needs the staff list (salesperson names on sales and reports).
        void fetchAllUsers();
      } else {
        // A login without a role is not showroom staff (e.g. someone who signed up on their own).
        // The database would show them nothing anyway; keep them out of the app with a clear message.
        console.warn('No role row found in user_roles for this login.');
        isStaff = false;
        toast.error(`${email} has no role in this showroom. Ask the Admin to add you in Settings > Users.`, { duration: 8000 });
        clearCachedProfile();
        clearStoredSupabaseSession();
        setUser(null);
        void supabase.auth.signOut();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      if (message.includes('timed out')) {
        if (!hasLoggedProfileTimeout.current) {
          console.warn('User profile fetch timed out. Using fallback role.');
          hasLoggedProfileTimeout.current = true;
        }
      } else {
        console.error("Failed to load user profile:", err);
      }
      // Fallback if request fails (e.g., DNS error after successfully caching session)
      applyUser({
        id: userId,
        email: email,
        fullName: resolveDisplayNameFromAuthUser(authUser, email),
        role: (currentUserRef.current?.id === userId ? currentUserRef.current.role : cachedRoleFor(userId)) ?? 'salesperson',
      });
    } finally {
      setIsLoading(false);
    }
    return isStaff;
  }, [fetchAllUsers, applyUser]);

  useEffect(() => {
    if (IS_LOCAL_MODE) {
      console.info(
        '%c[LOCAL MODE] Supabase is not configured. Using demo accounts.\n' +
        'Login with: admin@pos.com / password  (or manager@pos.com / sales@pos.com)',
        'color: #f59e0b; font-weight: bold;'
      );

      const savedSession = localStorage.getItem(LOCAL_SESSION_KEY);
      if (savedSession) {
        try {
          const saved = JSON.parse(savedSession) as User;
          setUser({ ...saved, role: normalizeUserRole(saved.role) });
        } catch { /* ignore bad data */ }
      }
      setDbUsers(getLocalUsers());

      setIsLoading(false);
      return;
    }

    // Open straight from the saved profile (works offline); the checks below confirm it.
    const cached = readCachedProfile();
    if (cached) {
      setUser(cached);
      setIsLoading(false);
    }

    const endSession = () => {
      clearCachedProfile();
      clearStoredSupabaseSession();
      setUser(null);
      setIsLoading(false);
    };

    const checkSession = async () => {
      if (!cached) setIsLoading(true);
      try {
        const { data: { session }, error } = await withTimeout(
          supabase.auth.getSession(),
          SESSION_REQUEST_TIMEOUT_MS,
          'Auth session request timed out'
        );

        if (error) {
          if (isNetworkLikeError(error) || !navigator.onLine) {
            // Can't reach the server: stay signed in from the saved profile.
            setIsLoading(false);
            return;
          }
          // The server rejected the stored session (e.g. revoked): sign out for real.
          console.error('Auth session error:', error);
          endSession();
          return;
        }

        if (session?.user) {
          await loadUserProfile(session.user.id, session.user.email!, session.user);
        } else if (cached && !navigator.onLine) {
          setIsLoading(false);
        } else {
          endSession();
        }
      } catch (err) {
        // Timeout or no connection: keep working from the saved profile.
        const message = err instanceof Error ? err.message : String(err);
        console.warn('Could not verify the session (offline?):', message);
        setIsLoading(false);
      }
    };

    void checkSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'INITIAL_SESSION') return;

      if (session?.user) {
        const existingUser = currentUserRef.current;

        // Only trigger global loading if we don't have a user yet, or if the user changed.
        // This prevents the "blank screen" blink on tab focus/background refresh.
        const isNewUserOrLogin = !existingUser || existingUser.id !== session.user.id;

        if (isNewUserOrLogin) {
          setIsLoading(true);
        }

        await loadUserProfile(session.user.id, session.user.email!, session.user);
      } else {
        clearCachedProfile();
        setUser(null);
        setIsLoading(false);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [loadUserProfile]);

  // ----------------------------------------------------------
  // Login
  // ----------------------------------------------------------
  const login = async (email: string, password: string): Promise<boolean> => {
    setIsLoading(true);

    // LOCAL MODE
    if (IS_LOCAL_MODE) {
      const users = getLocalUsers();
      const match = users.find(
        u => u.email.toLowerCase() === email.toLowerCase() && u.password === password
      );

      if (match) {
        const localUser: User = {
          id: `local-${match.email}`,
          email: match.email,
          fullName: match.fullName,
          role: match.role,
          branchId: match.branchId,
        };
        setUser(localUser);
        localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(localUser));
        setIsLoading(false);
        return true;
      } else {
        toast.error('Invalid email or password');
        setIsLoading(false);
        return false;
      }
    }

    // SUPABASE MODE
    try {
      // Sign-in is the one step that needs internet. (Auto refresh is stopped after an offline sign-out.)
      void supabase.auth.startAutoRefresh();
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) {
        toast.error(error.message);
        return false;
      }

      if (data?.user) {
        const isStaff = await loadUserProfile(data.user.id, data.user.email || email, data.user);
        if (!isStaff) return false;
      } else {
        toast.error('Login succeeded but no user session was returned.');
        return false;
      }

      return true;
    } catch (err) {
      const rawMessage =
        err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err);
      const message = rawMessage.toLowerCase();
      const isNetworkError =
        message.includes('failed to fetch') ||
        message.includes('networkerror') ||
        message.includes('err_name_not_resolved') ||
        message.includes('name_not_resolved');

      if (isNetworkError) {
        // Signing in is the one step that needs internet; say which problem it is.
        toast.error(
          typeof navigator !== 'undefined' && !navigator.onLine
            ? 'No internet connection. You need to be online to sign in.'
            : 'Cannot reach the server. Check the internet connection and that the Supabase project is running.'
        );
      } else {
        toast.error('Login failed. Please try again.');
      }
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // ----------------------------------------------------------
  // Logout
  // ----------------------------------------------------------
  const logout = async () => {
    // Clear any on-screen messages (e.g. a sync in progress) so none are left over on the login screen.
    toast.dismiss();
    // Forget the saved profile first so the app can never reopen as this user after sign-out.
    clearCachedProfile();
    setUser(null);

    if (IS_LOCAL_MODE) {
      localStorage.removeItem(LOCAL_SESSION_KEY);
      return;
    }

    let revokedOnServer = true;
    try {
      const { error } = await supabase.auth.signOut();
      revokedOnServer = !error;
    } catch {
      revokedOnServer = false;
    }

    if (!revokedOnServer) {
      // Offline: signOut leaves the session on this PC, so remove it ourselves and stop the
      // client from refreshing (and re-saving) it if the connection comes back.
      await supabase.auth.stopAutoRefresh();
      clearStoredSupabaseSession();
    }
  };

  // ----------------------------------------------------------
  // Reset Password
  // ----------------------------------------------------------
  const resetPassword = async (email: string): Promise<boolean> => {
    setIsLoading(true);

    if (IS_LOCAL_MODE) {
      const users = getLocalUsers();
      const userExists = users.find(u => u.email.toLowerCase() === email.toLowerCase());
      
      if (userExists) {
        toast.info(`Local Mode: Password for ${email} is "${userExists.password}"`);
        setIsLoading(false);
        return true;
      } else {
        toast.error('Email not found in system.');
        setIsLoading(false);
        return false;
      }
    }

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + '/login',
      });
      if (error) {
        toast.error(error.message);
        return false;
      }
      toast.success('Password reset link sent to your email.');
      return true;
    } catch (err) {
      toast.error('Failed to send reset email. Please try again.');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // ----------------------------------------------------------
  // User management
  // ----------------------------------------------------------
  const findDbUser = (email: string) => dbUsers.find((u) => u.email.toLowerCase() === email.toLowerCase());

  const updateCredentials = async (
    oldEmail: string,
    newCredentials: Partial<UserCredentials>,
    currentPassword?: string
  ): Promise<boolean> => {
    if (IS_LOCAL_MODE) {
      const users = getLocalUsers();
      const idx = users.findIndex(u => u.email.toLowerCase() === oldEmail.toLowerCase());
      if (idx === -1) { toast.error('User not found'); return false; }
      if (newCredentials.password && users[idx].password !== currentPassword) {
        toast.error('Current password is incorrect');
        return false;
      }
      users[idx] = { ...users[idx], ...newCredentials };
      saveLocalUsers(users);
      setDbUsers([...users]);
      // Changing your own name (or email) shows straight away, without signing in again.
      if (user && user.email.toLowerCase() === oldEmail.toLowerCase()) {
        const next: User = {
          ...user,
          fullName: users[idx].fullName,
          email: users[idx].email,
          id: `local-${users[idx].email}`,
        };
        setUser(next);
        localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(next));
      }
      return true;
    }

    if (newCredentials.email && newCredentials.email.toLowerCase() !== oldEmail.toLowerCase()) {
      toast.error('Email addresses cannot be changed here. Create a new user instead.');
      return false;
    }

    if (newCredentials.password) {
      // Check the current password with a separate client, so this session is left untouched.
      const checker = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { error: checkError } = await checker.auth.signInWithPassword({ email: oldEmail, password: currentPassword || '' });
      if (checkError) {
        toast.error(/invalid/i.test(checkError.message) ? 'Current password is incorrect' : checkError.message);
        return false;
      }
      void checker.auth.signOut({ scope: 'local' });
      const { error } = await supabase.auth.updateUser({ password: newCredentials.password });
      if (error) {
        toast.error(error.message);
        return false;
      }
    }

    if (newCredentials.fullName !== undefined) {
      const result = await callManageUsers({ action: 'update_own_name', fullName: newCredentials.fullName });
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      if (user) applyUser({ ...user, fullName: newCredentials.fullName });
      await fetchAllUsers();
    }
    return true;
  };

  const getUsers = (): ManagedUser[] => {
    if (IS_LOCAL_MODE) return getLocalUsers();
    return dbUsers;
  };

  const createUser = async (credentials: Omit<UserCredentials, 'role'> & { role?: UserRole }): Promise<boolean> => {
    if (IS_LOCAL_MODE) {
      const users = getLocalUsers();
      if (users.find(u => u.email.toLowerCase() === credentials.email.toLowerCase())) {
        toast.error('A user with this email already exists');
        return false;
      }
      const newUser: UserCredentials = {
        email: credentials.email,
        password: credentials.password,
        fullName: credentials.fullName,
        role: credentials.role || 'salesperson',
        branchId: credentials.branchId,
      };
      users.push(newUser);
      saveLocalUsers(users);
      setDbUsers([...users]);
      return true;
    }
    const result = await callManageUsers({
      action: 'create',
      email: credentials.email,
      password: credentials.password,
      fullName: credentials.fullName,
      role: credentials.role || 'salesperson',
      branchId: credentials.branchId,
    });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    await fetchAllUsers();
    return true;
  };

  const deleteUser = async (email: string): Promise<boolean> => {
    if (IS_LOCAL_MODE) {
      let users = getLocalUsers();
      users = users.filter(u => u.email.toLowerCase() !== email.toLowerCase());
      saveLocalUsers(users);
      setDbUsers([...users]);
      return true;
    }
    const target = findDbUser(email);
    if (!target?.id) {
      toast.error('User not found');
      return false;
    }
    const result = await callManageUsers({ action: 'delete', userId: target.id });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    await fetchAllUsers();
    return true;
  };

  const setUserRole = async (email: string, role: UserRole): Promise<boolean> => {
    if (IS_LOCAL_MODE) {
      const users = getLocalUsers().map(u => (u.email.toLowerCase() === email.toLowerCase() ? { ...u, role } : u));
      saveLocalUsers(users);
      setDbUsers([...users]);
      return true;
    }
    const target = findDbUser(email);
    if (!target?.id) {
      toast.error('User not found');
      return false;
    }
    const result = await callManageUsers({ action: 'set_role', userId: target.id, role });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    await fetchAllUsers();
    return true;
  };

  const setUserPassword = async (email: string, password: string): Promise<boolean> => {
    if (IS_LOCAL_MODE) {
      const users = getLocalUsers().map(u => (u.email.toLowerCase() === email.toLowerCase() ? { ...u, password } : u));
      saveLocalUsers(users);
      setDbUsers([...users]);
      return true;
    }
    const target = findDbUser(email);
    if (!target?.id) {
      toast.error('User not found');
      return false;
    }
    const result = await callManageUsers({ action: 'set_password', userId: target.id, password });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    return true;
  };

  const setUserBranch = async (email: string, branchId: string): Promise<boolean> => {
    if (IS_LOCAL_MODE) {
      const users = getLocalUsers().map(u => (u.email.toLowerCase() === email.toLowerCase() ? { ...u, branchId } : u));
      saveLocalUsers(users);
      setDbUsers([...users]);
      if (user && user.email.toLowerCase() === email.toLowerCase()) {
        const next = { ...user, branchId };
        setUser(next);
        localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(next));
      }
      return true;
    }
    const target = findDbUser(email);
    if (!target?.id) {
      toast.error('User not found');
      return false;
    }
    const result = await callManageUsers({ action: 'set_branch', userId: target.id, branchId });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    await fetchAllUsers();
    if (user && user.id === target.id) applyUser({ ...user, branchId });
    return true;
  };

  // The functions above are re-made on every render; readers get stable wrappers that call the
  // latest ones, so the context value only changes when the user, loading state or staff list does.
  const fns = { login, logout, updateCredentials, getUsers, createUser, deleteUser, setUserRole, setUserPassword, setUserBranch, resetPassword };
  const fnsRef = useRef(fns);
  fnsRef.current = fns;
  const role = user?.role;
  const value = useMemo<AuthContextType>(
    () => ({
      user,
      isLoading,
      isAdmin: role === 'admin',
      can: permissionsFor(role),
      canChangeEmail: IS_LOCAL_MODE,
      login: (...a) => fnsRef.current.login(...a),
      logout: () => fnsRef.current.logout(),
      updateCredentials: (...a) => fnsRef.current.updateCredentials(...a),
      getUsers: () => fnsRef.current.getUsers(),
      createUser: (...a) => fnsRef.current.createUser(...a),
      deleteUser: (...a) => fnsRef.current.deleteUser(...a),
      setUserRole: (...a) => fnsRef.current.setUserRole(...a),
      setUserPassword: (...a) => fnsRef.current.setUserPassword(...a),
      setUserBranch: (...a) => fnsRef.current.setUserBranch(...a),
      resetPassword: (...a) => fnsRef.current.resetPassword(...a),
    }),
    // dbUsers: screens that list staff (getUsers) re-draw when the list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, isLoading, role, dbUsers]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}


