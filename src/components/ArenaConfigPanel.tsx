import React, { useState, useEffect } from 'react';
import { Settings, Shield, Users, Check, RefreshCw } from 'lucide-react';
import type { ArenaConfig } from '../types';
import { laserStore } from '../services/store';

export const ArenaConfigPanel: React.FC = () => {
  const [config, setConfig] = useState<ArenaConfig>(laserStore.getArenaConfig());
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    const unsub = laserStore.subscribe(() => {
      setConfig(laserStore.getArenaConfig());
    });
    return unsub;
  }, []);

  const handleSave = () => {
    laserStore.updateArenaConfig({
      maxVests: config.maxVests,
      totalBirthdayTables: config.totalBirthdayTables,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Settings className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Capacité & Matériel de l'Arène
            </h2>
          </div>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Configurez les paramètres fondamentaux du matériel de l'arène (nombre de gilets actifs et tables d'anniversaire). Les horaires et le cycle de rotation se gèrent directement dans l'onglet Planning.
          </p>
        </div>

        <button
          onClick={handleSave}
          className="flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer uppercase tracking-wider shrink-0"
          style={{
            backgroundColor: 'var(--accent-primary)',
            color: 'var(--accent-contrast)',
            boxShadow: '0 0 16px var(--accent-glow)',
          }}
        >
          {savedSuccess ? <Check className="w-4 h-4" /> : <RefreshCw className="w-4 h-4" />}
          {savedSuccess ? 'Capacités Enregistrées !' : 'Enregistrer'}
        </button>
      </div>

      {/* Cartes de réglages matériels */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Capacité en vestes / joueurs */}
        <div className="p-4 rounded-xl border flex flex-col justify-between" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Jauge Vestes Max
              </span>
              <Shield className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums mb-1" style={{ color: 'var(--text-primary)' }}>
              {config.maxVests} vestes
            </div>
            <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
              Capacité maximale de l'arène
            </p>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <input
              type="range"
              min="16"
              max="40"
              step="2"
              value={config.maxVests}
              onChange={(e) => setConfig({ ...config, maxVests: Number(e.target.value) })}
              className="w-full accent-[var(--accent-primary)] cursor-pointer"
            />
          </div>
        </div>

        {/* Tables d'anniversaire */}
        <div className="p-4 rounded-xl border flex flex-col justify-between" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Tables Anniversaire
              </span>
              <Users className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums mb-1" style={{ color: 'var(--text-primary)' }}>
              {config.totalBirthdayTables} tables
            </div>
            <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
              Espaces privatisés pour goûters
            </p>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <input
              type="range"
              min="2"
              max="8"
              step="1"
              value={config.totalBirthdayTables}
              onChange={(e) => setConfig({ ...config, totalBirthdayTables: Number(e.target.value) })}
              className="w-full accent-[var(--accent-primary)] cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
