import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Mail, Shield, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { AppLayout } from '../components/AppLayout.jsx';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <AppLayout
      title="Account Profile"
      subtitle="Authenticated session identity verified by PostgreSQL"
    >
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 px-6 py-8 text-white">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 backdrop-blur-xs">
                <User className="h-7 w-7 text-blue-300" />
              </div>
              <div>
                <h2 className="text-xl font-bold">{user?.fullName}</h2>
                <p className="text-sm text-blue-200">{user?.email}</p>
              </div>
            </div>
          </div>

          <div className="space-y-4 p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                  <Mail className="h-3.5 w-3.5" />
                  Email Address
                </div>
                <p className="mt-1.5 text-sm font-semibold text-slate-900">
                  {user?.email}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                  <Shield className="h-3.5 w-3.5" />
                  Role
                </div>
                <p className="mt-1.5 text-sm font-semibold text-slate-900 uppercase">
                  {user?.role}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold text-slate-500 uppercase">
                Account UUID
              </p>
              <p className="mt-1 font-mono text-xs text-slate-800">{user?.id}</p>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">
                Signing out destroys your PostgreSQL session and clears cookies.
              </p>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
              >
                <LogOut className="h-4 w-4" />
                {loggingOut ? 'Signing Out...' : 'Sign Out'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
