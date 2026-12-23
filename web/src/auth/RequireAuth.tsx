import { Navigate, Outlet, useLocation, useOutletContext } from 'react-router';
import type { Role } from '@/api/auth';
import { useAuth } from './AuthContext';
import { homeFor } from './roles';

// Hides pages from the wrong role for a better experience only; the API checks every request (NFR-05).
export function RequireAuth({ roles }: { roles?: Role[] }) {
  const { user, loading } = useAuth();
  const context = useOutletContext();
  const location = useLocation();

  if (loading) return <p className="p-6 text-sm text-muted-foreground">Đang tải…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet context={context} />;
}

export function RoleHomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user ? homeFor(user.role) : '/login'} replace />;
}
