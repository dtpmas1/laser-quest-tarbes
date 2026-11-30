/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, Save, X, Tag, Users, Clock, Cake, ArrowUp, ArrowDown, EyeOff, Calendar } from 'lucide-react';
import type { LaserFormula, PricingType } from '../types';
import { laserStore, formatEuro, formatTableDuration, WEEKDAYS_CONFIG, formatFormulaRestrictionSummary } from '../services/store';

const TABLE_DURATION_OPTIONS = [
  { value: 30, label: '30 min' },
  { value: 60, label: '1h00' },
  { value: 90, label: '1h30' },
  { value: 120, label: '2h00' },
  { value: 150, label: '2h30' },
  { value: 180, label: '3h00' },
];

export const FormulasManager: React.FC = () => {
  const [formulas, setFormulas] = useState<LaserFormula[]>(laserStore.getFormulas());
  const [editingFormula, setEditingFormula] = useState<Partial<LaserFormula> | null>(null);

  useEffect(() => {
    const unsub = laserStore.subscribe(() => {
      setFormulas(laserStore.getFormulas());
    });
    
    // Déclenche l'appel vers l'API Stripe au montage du composant
    laserStore.refreshFormulasFromStripe();
    
    return unsub;
  }, []);

  const handleEdit = (formula: LaserFormula) => {
    setEditingFormula({
      ...formula,
      pricingType: formula.pricingType || (formula.type === 'birthday' ? 'flat_pack' : 'per_player'),
      includedPlayers: formula.includedPlayers ?? formula.minPlayers,
      extraPlayerPrice: formula.extraPlayerPrice ?? 0,
      hasTimeRestriction: formula.hasTimeRestriction || false,
      allowedDaysOfWeek: formula.allowedDaysOfWeek || [],
      allowedStartTime: formula.allowedStartTime || '',
      allowedEndTime: formula.allowedEndTime || '',
      validFromDate: formula.validFromDate || '',
      validUntilDate: formula.validUntilDate || '',
    });
  };

  const handleCreate = () => {
    setEditingFormula({
      id: `form-custom-${Date.now()}`,
      name: '',
      tagline: '',
      type: 'session',
      pricingType: 'per_player',
      gamesCount: 1,
      pricePerPlayer: 10,
      includedPlayers: 6,
      extraPlayerPrice: 15,
      minPlayers: 1,
      includesTable: false,
      tableDurationMinutes: 0,
      description: '',
      perks: [],
      isActive: true, // Publié par défaut
      hasTimeRestriction: false,
      allowedDaysOfWeek: [],
      allowedStartTime: '18:00',
      allowedEndTime: '22:00',
      validFromDate: '',
      validUntilDate: '',
    });
  };

  const toggleAllowedDay = (day: number) => {
    if (!editingFormula) return;
    const current = editingFormula.allowedDaysOfWeek || [];
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
    setEditingFormula({ ...editingFormula, allowedDaysOfWeek: next });
  };

  const handleDelete = (id: string) => {
    if (window.confirm('Es-tu sûr de vouloir supprimer cette formule ?')) {
      laserStore.deleteFormula(id);
    }
  };

  const handleMoveUp = (id: string) => { laserStore.moveFormulaUp(id); };
  const handleMoveDown = (id: string) => { laserStore.moveFormulaDown(id); };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFormula || !editingFormula.id) return;

    const exists = formulas.some((f) => f.id === editingFormula.id);
    if (exists) {
      laserStore.updateFormula(editingFormula.id, editingFormula as LaserFormula);
    } else {
      laserStore.addFormula(editingFormula as LaserFormula);
    }
    setEditingFormula(null);
  };

  const handlePerksChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const lines = e.target.value.split('\n').filter((line) => line.trim() !== '');
    setEditingFormula({ ...editingFormula, perks: lines });
  };

  if (editingFormula) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
          <div>
            <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              {formulas.some(f => f.id === editingFormula.id) ? 'Modifier la formule' : 'Nouvelle formule'}
            </h2>
          </div>
          <button onClick={() => setEditingFormula(null)} className="p-2 rounded-lg hover:bg-zinc-800 transition-colors text-zinc-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-6">
          <div className="md:col-span-2 p-4 rounded-xl border flex items-center justify-between" style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderColor: 'var(--border-subtle)' }}>
            <div>
              <label className="block text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Statut de publication</label>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Une formule non publiée (Brouillon) est cachée aux clients.</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" className="sr-only peer" checked={editingFormula.isActive !== false} onChange={(e) => setEditingFormula({ ...editingFormula, isActive: e.target.checked })} />
              <div className="w-11 h-6 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Nom de la formule *</label>
              <input type="text" required value={editingFormula.name || ''} onChange={(e) => setEditingFormula({ ...editingFormula, name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Type *</label>
              <select value={editingFormula.type} onChange={(e) => setEditingFormula({ ...editingFormula, type: e.target.value as 'session' | 'birthday' })} className="w-full px-3 py-2 text-sm rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
                <option value="session">Session Simple</option>
                <option value="birthday">Pack</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Accroche (Tagline) *</label>
              <input type="text" required value={editingFormula.tagline || ''} onChange={(e) => setEditingFormula({ ...editingFormula, tagline: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
            </div>
            
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Mode de tarification *</label>
              <select
                value={editingFormula.pricingType || 'per_player'}
                onChange={(e) => {
                  const nextPricing = e.target.value as PricingType;
                  setEditingFormula({
                    ...editingFormula,
                    pricingType: nextPricing,
                    includedPlayers: editingFormula.includedPlayers || Math.max(6, editingFormula.minPlayers || 1),
                    extraPlayerPrice: editingFormula.extraPlayerPrice ?? 15,
                  });
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                <option value="per_player">Prix par joueur (€ / pers.)</option>
                <option value="flat_pack">Prix forfaitaire (Pack)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Joueurs minimum *</label>
              <input type="number" min="1" required value={editingFormula.minPlayers || 1} onChange={(e) => setEditingFormula({ ...editingFormula, minPlayers: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border font-mono" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
            </div>

            {editingFormula.pricingType === 'flat_pack' ? (
              <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl border" style={{ backgroundColor: 'rgba(239, 68, 68, 0.05)', borderColor: 'var(--border-subtle)' }}>
                <div>
                  <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Prix du Pack (€) *</label>
                  <input type="number" min="0" step="0.5" required value={editingFormula.pricePerPlayer ?? 0} onChange={(e) => setEditingFormula({ ...editingFormula, pricePerPlayer: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border font-mono" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Joueurs inclus *</label>
                  <input type="number" min="1" max="30" required value={editingFormula.includedPlayers ?? editingFormula.minPlayers ?? 6} onChange={(e) => setEditingFormula({ ...editingFormula, includedPlayers: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border font-mono" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Prix / joueur supp. (€) *</label>
                  <input type="number" min="0" step="0.5" required value={editingFormula.extraPlayerPrice ?? 0} onChange={(e) => setEditingFormula({ ...editingFormula, extraPlayerPrice: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border font-mono" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
                </div>
              </div>
            ) : (
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Prix par joueur (€) *</label>
                <input type="number" min="0" step="0.5" required value={editingFormula.pricePerPlayer ?? 0} onChange={(e) => setEditingFormula({ ...editingFormula, pricePerPlayer: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border font-mono" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Nombre de parties en arène *</label>
              <input type="number" min="1" required value={editingFormula.gamesCount || 1} onChange={(e) => setEditingFormula({ ...editingFormula, gamesCount: Number(e.target.value) })} className="w-full px-3 py-2 text-sm rounded-lg border font-mono" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
            </div>
            
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Table Privatisée ?</label>
                <div className="flex items-center gap-2 mt-2">
                  <input
                    type="checkbox"
                    checked={editingFormula.includesTable || false}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setEditingFormula({
                        ...editingFormula,
                        includesTable: checked,
                        tableDurationMinutes: checked ? (editingFormula.tableDurationMinutes || 90) : 0,
                      });
                    }}
                    className="w-4 h-4 rounded"
                  />
                  <span className="text-sm" style={{ color: 'var(--text-primary)' }}>Oui</span>
                </div>
              </div>
              {editingFormula.includesTable && (
                <div className="flex-1">
                  <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Durée de la table</label>
                  <select
                    value={editingFormula.tableDurationMinutes || 90}
                    onChange={(e) => setEditingFormula({ ...editingFormula, tableDurationMinutes: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm rounded-lg border font-semibold"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  >
                    {TABLE_DURATION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Section : Conditions de disponibilité (Happy Hour / Offres spéciales) */}
            <div className="md:col-span-2 p-4 rounded-xl border space-y-4" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                  <div>
                    <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                      Conditions de disponibilité (Happy Hour / Offres spéciales)
                    </div>
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Restreindre la disponibilité à certains créneaux, jours ou périodes.
                    </div>
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={editingFormula.hasTimeRestriction || false}
                    onChange={(e) =>
                      setEditingFormula({
                        ...editingFormula,
                        hasTimeRestriction: e.target.checked,
                        allowedStartTime: editingFormula.allowedStartTime || '18:00',
                        allowedEndTime: editingFormula.allowedEndTime || '22:00',
                      })
                    }
                    className="w-4 h-4 rounded accent-red-600"
                  />
                  <span style={{ color: 'var(--text-primary)' }}>Restreindre la disponibilité à certains créneaux/jours</span>
                </label>
              </div>
              {editingFormula.hasTimeRestriction && (
                <div className="space-y-4 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div>
                    <label className="block text-xs font-semibold mb-2" style={{ color: 'var(--text-muted)' }}>
                      Jours de la semaine autorisés (sélection multiple · vide = tous les jours) :
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {WEEKDAYS_CONFIG.map((w) => {
                        const selected = (editingFormula.allowedDaysOfWeek || []).includes(w.day);
                        return (
                          <button
                            key={w.day}
                            type="button"
                            onClick={() => toggleAllowedDay(w.day)}
                            className="px-3 py-1.5 text-xs font-bold rounded-lg border transition-all cursor-pointer"
                            style={{
                              backgroundColor: selected ? 'var(--accent-primary)' : 'var(--bg-surface)',
                              borderColor: selected ? 'var(--accent-primary)' : 'var(--border-subtle)',
                              color: selected ? 'var(--accent-contrast)' : 'var(--text-muted)',
                            }}
                          >
                            {w.short}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
                        Plage horaire autorisée
                      </label>
                      <div className="flex items-center gap-2 text-xs">
                        <span style={{ color: 'var(--text-muted)' }}>De</span>
                        <input
                          type="time"
                          value={editingFormula.allowedStartTime || ''}
                          onChange={(e) => setEditingFormula({ ...editingFormula, allowedStartTime: e.target.value })}
                          className="flex-1 px-3 py-1.5 font-mono rounded-lg border"
                          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                        />
                        <span style={{ color: 'var(--text-muted)' }}>à</span>
                        <input
                          type="time"
                          value={editingFormula.allowedEndTime || ''}
                          onChange={(e) => setEditingFormula({ ...editingFormula, allowedEndTime: e.target.value })}
                          className="flex-1 px-3 py-1.5 font-mono rounded-lg border"
                          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
                        Période de validité (optionnel)
                      </label>
                      <div className="flex items-center gap-2 text-xs">
                        <span style={{ color: 'var(--text-muted)' }}>Du</span>
                        <input
                          type="date"
                          value={editingFormula.validFromDate || ''}
                          onChange={(e) => setEditingFormula({ ...editingFormula, validFromDate: e.target.value })}
                          className="flex-1 px-2.5 py-1.5 font-mono rounded-lg border"
                          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                        />
                        <span style={{ color: 'var(--text-muted)' }}>au</span>
                        <input
                          type="date"
                          value={editingFormula.validUntilDate || ''}
                          onChange={(e) => setEditingFormula({ ...editingFormula, validUntilDate: e.target.value })}
                          className="flex-1 px-2.5 py-1.5 font-mono rounded-lg border"
                          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Description longue *</label>
              <textarea required rows={3} value={editingFormula.description || ''} onChange={(e) => setEditingFormula({ ...editingFormula, description: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border resize-none" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Avantages (Perks) - 1 par ligne</label>
              <textarea rows={4} value={(editingFormula.perks || []).join('\n')} onChange={handlePerksChange} placeholder="Ex: 2 sessions de Laser Game&#10;Table privatisée dédiée..." className="w-full px-3 py-2 text-sm rounded-lg border resize-none" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <button type="submit" className="flex items-center gap-2 px-6 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer uppercase tracking-wider" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}>
              <Save className="w-4 h-4" /> Sauvegarder
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>Gestion des Formules</h2>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Créez ou modifiez les offres proposées à vos clients.</p>
        </div>
        <button onClick={handleCreate} className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer uppercase tracking-wider" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: '0 0 16px var(--accent-glow)' }}>
          <Plus className="w-4 h-4" /> Nouvelle Formule
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {formulas.map((formula, index) => (
          <div key={formula.id} className={`p-4 rounded-xl border flex flex-col justify-between transition-opacity ${formula.isActive === false ? 'opacity-60' : 'opacity-100'}`} style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <div>
              <div className="flex justify-between items-start mb-2">
                <h3 className="font-bold text-base" style={{ color: 'var(--text-primary)' }}>{formula.name}</h3>
                <div className="text-right">
                  <div className="text-lg font-black font-mono tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    {formula.pricingType === 'flat_pack' ? `Forfait ${formatEuro(formula.pricePerPlayer)}` : formatEuro(formula.pricePerPlayer)}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {formula.pricingType === 'flat_pack'
                      ? `jusqu'à ${formula.includedPlayers ?? formula.minPlayers} j. (+${formatEuro(formula.extraPlayerPrice ?? 0)}/j.)`
                      : 'par joueur'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-[10px] uppercase font-semibold mb-4">
                {formula.isActive === false && (
                  <span className="px-2 py-0.5 rounded flex items-center gap-1 bg-amber-500/20 text-amber-400">
                    <EyeOff className="w-3 h-3" /> Brouillon
                  </span>
                )}
                <span className="px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>
                  {formula.pricingType === 'flat_pack' ? 'Forfait Pack' : 'Par joueur'}
                </span>
                <span className="px-2 py-0.5 rounded flex items-center gap-1" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}><Users className="w-3 h-3" /> Min {formula.minPlayers}</span>
                {formula.includesTable && <span className="px-2 py-0.5 rounded flex items-center gap-1" style={{ backgroundColor: 'rgba(239, 68, 68, 0.15)', color: 'var(--accent-primary)' }}><Cake className="w-3 h-3" /> Table {formatTableDuration(formula.tableDurationMinutes)}</span>}
                {formatFormulaRestrictionSummary(formula, false) && (
                  <span className="px-2 py-0.5 rounded flex items-center gap-1 bg-amber-500/15 text-amber-400">
                    <Clock className="w-3 h-3" /> {formatFormulaRestrictionSummary(formula, false)}
                  </span>
                )}
              </div>
              <p className="text-xs line-clamp-2" style={{ color: 'var(--text-muted)' }}>{formula.description}</p>
            </div>
            
            <div className="flex items-center justify-between gap-2 pt-4 mt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex gap-1">
                <button onClick={() => handleMoveUp(formula.id)} disabled={index === 0} className={`p-2 rounded transition-colors ${index === 0 ? 'text-zinc-600 cursor-not-allowed' : 'text-zinc-400 hover:text-white hover:bg-zinc-800'}`} title="Monter">
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button onClick={() => handleMoveDown(formula.id)} disabled={index === formulas.length - 1} className={`p-2 rounded transition-colors ${index === formulas.length - 1 ? 'text-zinc-600 cursor-not-allowed' : 'text-zinc-400 hover:text-white hover:bg-zinc-800'}`} title="Descendre">
                  <ArrowDown className="w-4 h-4" />
                </button>
              </div>
              <div className="flex gap-1">
                <button onClick={() => handleEdit(formula)} className="p-2 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors" title="Modifier">
                  <Edit2 className="w-4 h-4" />
                </button>
                <button onClick={() => handleDelete(formula.id)} className="p-2 rounded text-red-400 hover:text-red-300 hover:bg-red-950/30 transition-colors" title="Supprimer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};