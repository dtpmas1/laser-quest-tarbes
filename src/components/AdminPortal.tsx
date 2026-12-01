import React, { useEffect, useState } from 'react';
import ReservationApp from './Reservationapp';
import { AdminLoginForm } from './AdminLoginForm';
import { onAdminAuthStateChange, verifyCurrentAdminSession } from '../services/auth';
import type { AdminUserProfile } from '../types';

export function AdminPortal() {
  const [checking, setChecking] = useState(true);
  const [adminUser, setAdminUser] = useState<AdminUserProfile | null>(null);

  useEffect(() => {
    let active = true;

    const checkSession = async () => {
      const result = await verifyCurrentAdminSession();
      if (!active) return;
      setAdminUser(result.authenticated && result.isAdmin && result.user ? result.user : null);
      setChecking(false);
    };

    void checkSession();

    const unsubscribe = onAdminAuthStateChange((event, session) => {
      if (!active) return;
      if (!session || event === 'SIGNED_OUT') {
        setAdminUser(null);
        setChecking(false);
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void checkSession();
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-300 px-4">
        <div className="flex items-center gap-3 text-sm font-medium">
          <span
            className="inline-block h-4 w-4 rounded-full border-2 border-red-500 border-t-transparent animate-spin"
            aria-hidden="true"
          />
          <span>Vérification de la session administrateur...</span>
        </div>
      </div>
    );
  }

  if (!adminUser) {
    return <AdminLoginForm onSuccess={(user) => setAdminUser(user)} />;
  }

  return <ReservationApp initialAdminTab="planning" initialAdminUser={adminUser} />;
}
