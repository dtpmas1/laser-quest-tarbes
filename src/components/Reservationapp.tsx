/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { BookingFlow } from './BookingFlow';
import { PlanningManager } from './PlanningManager';
import { ArenaConfigPanel } from './ArenaConfigPanel';
import { ThemeStudio } from './ThemeStudio';
import { AstroIntegrationGuide } from './AstroIntegrationGuide';
import { FormulasManager } from './FormulasManager';
import { VouchersManager } from './VouchersManager';
import { CharterManager } from './CharterManager';
import { CharterOptInCard } from './CharterOptInCard';
import {
  onAdminAuthStateChange,
  signOutAdmin,
  verifyCurrentAdminSession,
} from '../services/auth';
import type { AdminUserProfile } from '../types';

export type ActiveTab =
  | 'booking'
  | 'planning'
  | 'arena'
  | 'theme'
  | 'astro'
  | 'formulas'
  | 'vouchers'
  | 'charter';

export interface ReservationAppProps {
  initialAdminTab?: ActiveTab;
  initialAdminUser?: AdminUserProfile | null;
}

export default function App({
  initialAdminTab,
  initialAdminUser = null,
}: ReservationAppProps = {}) {
  const [adminUser, setAdminUser] = useState<AdminUserProfile | null>(initialAdminUser);
  const [activeTab, setActiveTab] = useState<ActiveTab>(
    initialAdminUser && initialAdminTab ? initialAdminTab : 'booking'
  );
  const [signingOut, setSigningOut] = useState(false);

  const isAdmin = Boolean(adminUser);

  useEffect(() => {
    let active = true;

    const syncAdminSession = async (applyInitialTab: boolean) => {
      const result = await verifyCurrentAdminSession();
      if (!active) return;

      if (result.authenticated && result.isAdmin && result.user) {
        setAdminUser(result.user);
        if (applyInitialTab && initialAdminTab && initialAdminTab !== 'booking') {
          setActiveTab(initialAdminTab);
        }
      } else {
        setAdminUser(null);
        setActiveTab('booking');
      }
    };

    void syncAdminSession(true);

    const unsubscribe = onAdminAuthStateChange((event, session) => {
      if (!active) return;
      if (!session || event === 'SIGNED_OUT') {
        setAdminUser(null);
        setActiveTab('booking');
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void syncAdminSession(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [initialAdminTab]);

  useEffect(() => {
    if (!isAdmin && activeTab !== 'booking') {
      setActiveTab('booking');
    }
  }, [isAdmin, activeTab]);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOutAdmin();
    } finally {
      setAdminUser(null);
      setActiveTab('booking');
      setSigningOut(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col transition-colors duration-200"
      style={{ backgroundColor: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      {/* Top Bar Contract */}
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md px-6 py-4 flex flex-wrap items-center justify-between gap-4 sm:gap-8"
        style={{
          backgroundColor: 'rgba(9, 9, 11, 0.85)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {/* Zone 2 : Navigation Bureau */}
        <nav className="hidden lg:flex items-center gap-6 text-xs font-semibold whitespace-nowrap flex-1 justify-center overflow-x-auto">
          
          
          {/* Boutons d'administration cachés */}
          {isAdmin && (
            <>
              <button onClick={() => setActiveTab('planning')} className="transition-colors cursor-pointer py-1 hover:text-white" style={{ color: activeTab === 'planning' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'planning' ? '2px solid var(--accent-primary)' : '2px solid transparent' }}>
                Planning du Jour
              </button>
              <button onClick={() => setActiveTab('formulas')} className="transition-colors cursor-pointer py-1 hover:text-white" style={{ color: activeTab === 'formulas' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'formulas' ? '2px solid var(--accent-primary)' : '2px solid transparent' }}>
              Formules
              </button>
              <button onClick={() => setActiveTab('vouchers')} className="transition-colors cursor-pointer py-1 hover:text-white" style={{ color: activeTab === 'vouchers' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'vouchers' ? '2px solid var(--accent-primary)' : '2px solid transparent' }}>
                Bons & Promos
              </button>
              <button onClick={() => setActiveTab('charter')} className="transition-colors cursor-pointer py-1 hover:text-white" style={{ color: activeTab === 'charter' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'charter' ? '2px solid var(--accent-primary)' : '2px solid transparent' }}>
                Mode Charter
              </button>
              <button onClick={() => setActiveTab('arena')} className="transition-colors cursor-pointer py-1 hover:text-white" style={{ color: activeTab === 'arena' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'arena' ? '2px solid var(--accent-primary)' : '2px solid transparent' }}>
                Cadence & Arène
              </button>
              <button onClick={() => setActiveTab('theme')} className="transition-colors cursor-pointer py-1 hover:text-white" style={{ color: activeTab === 'theme' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'theme' ? '2px solid var(--accent-primary)' : '2px solid transparent' }}>
                Studio Thème CSS
              </button>
              <button onClick={() => setActiveTab('astro')} className="transition-colors cursor-pointer py-1 hover:text-white" style={{ color: activeTab === 'astro' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'astro' ? '2px solid var(--accent-primary)' : '2px solid transparent' }}>
                Intégration Astro
              </button>
              
            </>
          )}
        </nav>

        {/* Zone 3 : Bouton d'action & session admin */}
        <div className="flex items-center gap-3 shrink-0 ml-auto">
          {isAdmin && adminUser && (
            <div className="flex items-center gap-2.5 pl-2 border-l" style={{ borderColor: 'var(--border-subtle)' }}>
              <span
                className="hidden sm:inline text-xs font-medium truncate max-w-[200px]"
                style={{ color: 'var(--text-muted)' }}
                title={adminUser.email}
              >
                {adminUser.email}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer hover:text-white disabled:opacity-50"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                {signingOut ? 'Déconnexion...' : 'Déconnexion'}
              </button>
            </div>
          )}

          <button
            onClick={() => setActiveTab('booking')}
            className="px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap uppercase tracking-wider"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
              boxShadow: '0 0 16px var(--accent-glow)',
            }}
          >
            {isAdmin ? '☎️ Créer une réservation' : 'Réserver une Session'}
          </button>
        </div>
      </header>

      {/* Navigation Mobile */}
      <div
        className="lg:hidden flex items-center overflow-x-auto gap-2 px-4 py-2.5 border-b"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <button onClick={() => setActiveTab('booking')} className="px-3 py-1 text-xs font-semibold rounded-lg shrink-0" style={{ backgroundColor: activeTab === 'booking' ? 'var(--accent-primary)' : 'transparent', color: activeTab === 'booking' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>
          Réserver
        </button>
        
        {isAdmin && (
          <>
            <button onClick={() => setActiveTab('planning')} className="px-3 py-1 text-xs font-semibold rounded-lg shrink-0" style={{ backgroundColor: activeTab === 'planning' ? 'var(--accent-primary)' : 'transparent', color: activeTab === 'planning' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Planning</button>
            <button onClick={() => setActiveTab('formulas')} className="px-3 py-1 text-xs font-semibold rounded-lg shrink-0" style={{ backgroundColor: activeTab === 'formulas' ? 'var(--accent-primary)' : 'transparent', color: activeTab === 'formulas' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Formules</button>
            <button onClick={() => setActiveTab('vouchers')} className="px-3 py-1 text-xs font-semibold rounded-lg shrink-0" style={{ backgroundColor: activeTab === 'vouchers' ? 'var(--accent-primary)' : 'transparent', color: activeTab === 'vouchers' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Bons & Promos</button>
            <button onClick={() => setActiveTab('charter')} className="px-3 py-1 text-xs font-semibold rounded-lg shrink-0" style={{ backgroundColor: activeTab === 'charter' ? 'var(--accent-primary)' : 'transparent', color: activeTab === 'charter' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Mode Charter</button>
            <button onClick={() => setActiveTab('arena')} className="px-3 py-1 text-xs font-semibold rounded-lg shrink-0" style={{ backgroundColor: activeTab === 'arena' ? 'var(--accent-primary)' : 'transparent', color: activeTab === 'arena' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Cadence</button>
            <button onClick={() => setActiveTab('theme')} className="px-3 py-1 text-xs font-semibold rounded-lg shrink-0" style={{ backgroundColor: activeTab === 'theme' ? 'var(--accent-primary)' : 'transparent', color: activeTab === 'theme' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Thème</button>
            <button onClick={() => setActiveTab('astro')} className="px-3 py-1 text-xs font-semibold rounded-lg shrink-0" style={{ backgroundColor: activeTab === 'astro' ? 'var(--accent-primary)' : 'transparent', color: activeTab === 'astro' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Astro</button>
          </>
        )}
      </div>

      {/* Contenu Principal */}
      <main className="flex-1 py-5 sm:py-8 px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        {activeTab === 'booking' && (
          <>
            <BookingFlow isAdmin={isAdmin} />
            {!isAdmin && <CharterOptInCard />}
          </>
        )}
        {isAdmin && activeTab === 'planning' && <PlanningManager />}
        {isAdmin && activeTab === 'arena' && <ArenaConfigPanel />}
        {isAdmin && activeTab === 'theme' && <ThemeStudio />}
        {isAdmin && activeTab === 'astro' && <AstroIntegrationGuide />}
        {isAdmin && activeTab === 'formulas' && <FormulasManager />}
        {isAdmin && activeTab === 'vouchers' && <VouchersManager />}
        {isAdmin && activeTab === 'charter' && <CharterManager />}
      </main>

      {/* Footer */}
      <footer
        className="py-6 px-6 border-t text-xs flex flex-col sm:flex-row items-center justify-between gap-4 mt-auto"
        style={{
          backgroundColor: 'var(--bg-main)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <div className="flex items-center gap-2">
          <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
            Laser Quest Arena Engine
          </span>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-4">
            <button onClick={() => setActiveTab('theme')} className="hover:underline cursor-pointer">Changer le Thème</button>
            <span>·</span>
            <button onClick={() => setActiveTab('astro')} className="hover:underline cursor-pointer">Code Astro</button>
          </div>
        )}
      </footer>
    </div>
  );
}