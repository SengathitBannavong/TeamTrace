import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { authApi, type User } from '@/api/auth';
import { onSessionEnded } from '@/api/client';
import { userApi } from '@/api/users';

type AuthState = {
  user: User | null;
  loading: boolean;
  /** Why the app signed the user out by itself; the login page shows it. */
  endedMessage: string | null;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  updateProfile: (name: string, studentCode?: string) => Promise<User>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [endedMessage, setEndedMessage] = useState<string | null>(null);

  // RequireAuth then sends the user to /login, whatever page the refused request came from.
  useEffect(() => {
    onSessionEnded((message) => {
      setEndedMessage(message);
      setUser(null);
    });
  }, []);

  useEffect(() => {
    authApi
      .me()
      .then(({ user }) => setUser(user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const { user } = await authApi.login(email, password);
    setEndedMessage(null);
    setUser(user);
    return user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  }, []);

  // Every screen reads the name from here, so one update shows the new name everywhere.
  const updateProfile = useCallback(async (name: string, studentCode?: string) => {
    const { user } = await userApi.updateProfile(name, studentCode);
    setUser(user);
    return user;
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, endedMessage, login, logout, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
