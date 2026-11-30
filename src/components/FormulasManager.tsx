/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  Plus, Edit2, Trash2, Save, X, Users, Clock, Cake, ArrowUp, ArrowDown,
  EyeOff, Sparkles, Check, PackagePlus
} from 'lucide-react';
import type { BookingOption, LaserFormula, OptionPricingMode, OptionVatRate, PricingType } from '../types';
import { laserStore, formatEuro, formatTableDuration, WEEKDAYS_CONFIG, formatFormulaRestrictionSummary } from '../services/store';
import { OptionEditorForm } from './OptionEditorForm';

const TABLE_DURATION_OPTIONS = [
  { value: 30, label: '30 min' },
  { value: 60, label: '1h00' },
  { value: 90, label: '1h30' },
  { value: 120, label: '2h00' },
  { value: 150, label: '2h30' },
  { value: 180, label: '3h00' },
];

export const FormulasManager: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'formulas' | 'options'>('formulas');
  const [formulas, setFormulas] = useState<LaserFormula[]>(laserStore.getFormulas());
  const [options, setOptions] = useState<BookingOption[]>(laserStore.getOptions());
  const [editingFormula, setEditingFormula] = useState<Partial<LaserFormula> | null>(null);
  const [editingOption, setEditingOption] = useState<Partial<BookingOption> | null>(null);

  useEffect(() => {
    const unsub = laserStore.subscribe(() => {
      setFormulas(laserStore.getFormulas());
      setOptions(laserStore.getOptions());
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
      availableOptionIds: formula.availableOptionIds ? [...formula.availableOptionIds] : [],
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
      availableOptionIds: [],
      isActive: true, // Publié par défaut
      hasTimeRestriction: false,
      allowedDaysOfWeek: [],
      allowedStartTime: '18:00',
      allowedEndTime: '22:00',
      validFromDate: '',
      validUntilDate: '',
    });
  };

  const toggleFormulaOption = (optionId: string) => {
    if (!editingFormula) return;
    const current = editingFormula.availableOptionIds || [];
    const next = current.includes(optionId)
      ? current.filter((id) => id !== optionId)
      : [...current, optionId];
    setEditingFormula({ ...editingFormula, availableOptionIds: next });
  };

  const handleCreateOption = () => {
    setEditingOption({
      id: `opt-${Date.now()}`,
      name: '',
      description: '',
      priceTtc: 0,
      pricingMode: 'flat',
      vatRate: 20,
      hiboutikProductId: '',
      defaultSelected: false,
      allowQuantity: false,
      maxQuantity: 5,
      active: true,
    });
  };

  const handleEditOption = (option: BookingOption) => {
    setEditingOption({
      ...option,
      description: option.description || '',
      hiboutikProductId: option.hiboutikProductId || '',
      maxQuantity: option.maxQuantity ?? 5,
    });
  };

  const handleSaveOption = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOption || !editingOption.name?.trim()) return;
    laserStore.saveOption({
      id: editingOption.id || `opt-${Date.now()}`,
      name: editingOption.name.trim(),
      description: editingOption.description?.trim() || undefined,
      priceTtc: Math.max(0, Number(editingOption.priceTtc) || 0),
      pricingMode: (editingOption.pricingMode || 'flat') as OptionPricingMode,
      vatRate: (editingOption.vatRate ?? 20) as OptionVatRate,
      hiboutikProductId: editingOption.hiboutikProductId?.trim() || undefined,
      defaultSelected: Boolean(editingOption.defaultSelected),
      allowQuantity: Boolean(editingOption.allowQuantity),
      maxQuantity: editingOption.allowQuantity ? Math.max(1, Number(editingOption.maxQuantity) || 5) : 1,
      active: editingOption.active !== false,
    });
    setEditingOption(null);
  };

  const handleToggleOptionActive = (option: BookingOption) => {
    laserStore.saveOption({ ...option, active: !option.active });
  };

  const handleDeleteOption = (id: string) => {
    if (window.confirm('Supprimer cette option ? Elle sera aussi retirée des formules associées.')) {
      laserStore.deleteOption(id);
    }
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

            {/* Bloc : Options disponibles sur cette formule */}
            <div className="md:col-span-2 p-4 rounded-xl border space-y-3" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                  <div>
                    <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                      Options disponibles sur cette formule
                    </div>
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Cliquez pour ajouter ou retirer en un clic les options du catalogue autorisées sur cette formule.
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full" style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--accent-primary)' }}>
                  {(editingFormula.availableOptionIds || []).length} sélectionnée{(editingFormula.availableOptionIds || []).length > 1 ? 's' : ''}
                </span>
              </div>

              {options.length === 0 ? (
                <div className="text-xs p-3 rounded-lg border border-dashed text-center" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                  Aucune option dans le catalogue. Créez-en dans l'onglet « Créateur d'options ».
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {options.map((opt) => {
                    const isSelected = (editingFormula.availableOptionIds || []).includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleFormulaOption(opt.id)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start justify-between gap-2 ${!opt.active ? 'opacity-60' : ''}`}
                        style={{
                          backgroundColor: isSelected ? 'rgba(239, 68, 68, 0.10)' : 'var(--bg-surface)',
                          borderColor: isSelected ? 'var(--accent-primary)' : 'var(--border-subtle)',
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                              {opt.name}
                            </span>
                            {opt.priceTtc === 0 ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400">
                                Inclus
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent-primary)' }}>
                                +{formatEuro(opt.priceTtc)}{opt.pricingMode === 'per_player' ? '/j.' : ''}
                              </span>
                            )}
                            {!opt.active && (
                              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-zinc-700/60 text-zinc-300">
                                Inactive
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] mt-1 flex flex-wrap gap-1.5" style={{ color: 'var(--text-muted)' }}>
                            <span>{opt.pricingMode === 'per_player' ? 'Par joueur' : 'Forfait'}</span>
                            <span>·</span>
                            <span>TVA {opt.vatRate}%</span>
                            {opt.defaultSelected && <span>· Par défaut</span>}
                            {opt.allowQuantity && <span>· Qté max {opt.maxQuantity ?? 5}</span>}
                          </div>
                        </div>
                        <div
                          className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5"
                          style={{
                            backgroundColor: isSelected ? 'var(--accent-primary)' : 'transparent',
                            borderColor: isSelected ? 'var(--accent-primary)' : 'var(--border-subtle)',
                            color: 'var(--accent-contrast)',
                          }}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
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

  if (editingOption) {
    return (
      <OptionEditorForm
        option={editingOption}
        isExisting={options.some((o) => o.id === editingOption.id)}
        onChange={setEditingOption}
        onSubmit={handleSaveOption}
        onCancel={() => setEditingOption(null)}
      />
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {activeTab === 'formulas' ? 'Gestion des Formules' : "Créateur d'options"}
          </h2>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            {activeTab === 'formulas'
              ? 'Créez ou modifiez les offres proposées à vos clients et associez leurs options.'
              : 'Créez des options réutilisables (payantes ou incluses à 0 €) à activer formule par formule.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <button type="button" onClick={() => setActiveTab('formulas')} className="px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer" style={{ backgroundColor: activeTab === 'formulas' ? 'var(--accent-primary)' : 'transparent', color: activeTab === 'formulas' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>
              Formules ({formulas.length})
            </button>
            <button type="button" onClick={() => setActiveTab('options')} className="px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5" style={{ backgroundColor: activeTab === 'options' ? 'var(--accent-primary)' : 'transparent', color: activeTab === 'options' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>
              <Sparkles className="w-3.5 h-3.5" /> Créateur d'options ({options.length})
            </button>
          </div>
          {activeTab === 'formulas' ? (
            <button onClick={handleCreate} className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer uppercase tracking-wider" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: '0 0 16px var(--accent-glow)' }}>
              <Plus className="w-4 h-4" /> Nouvelle Formule
            </button>
          ) : (
            <button onClick={handleCreateOption} className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer uppercase tracking-wider" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: '0 0 16px var(--accent-glow)' }}>
              <PackagePlus className="w-4 h-4" /> Nouvelle Option
            </button>
          )}
        </div>
      </div>

      {activeTab === 'options' ? (
        options.length === 0 ? (
          <div className="p-10 rounded-2xl border border-dashed text-center space-y-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}>
            <Sparkles className="w-8 h-8 mx-auto opacity-60" style={{ color: 'var(--accent-primary)' }} />
            <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Aucune option configurée</div>
            <button onClick={handleCreateOption} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg cursor-pointer" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}>
              <Plus className="w-4 h-4" /> Créer une option
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {options.map((option) => (
              <div key={option.id} className={`p-4 rounded-xl border flex flex-col justify-between transition-opacity ${option.active ? 'opacity-100' : 'opacity-60'}`} style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
                <div>
                  <div className="flex justify-between items-start gap-2 mb-2">
                    <h3 className="font-bold text-base" style={{ color: 'var(--text-primary)' }}>{option.name}</h3>
                    <div className="text-right shrink-0">
                      {option.priceTtc === 0 ? (
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-500/20 text-emerald-400">Inclus</span>
                      ) : (
                        <>
                          <div className="text-lg font-black font-mono tracking-tight" style={{ color: 'var(--text-primary)' }}>{formatEuro(option.priceTtc)}</div>
                          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>{option.pricingMode === 'per_player' ? 'par joueur' : 'forfait'}</div>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[10px] uppercase font-semibold mb-3">
                    {!option.active && <span className="px-2 py-0.5 rounded flex items-center gap-1 bg-amber-500/20 text-amber-400"><EyeOff className="w-3 h-3" /> Inactive</span>}
                    <span className="px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>{option.pricingMode === 'per_player' ? 'Par joueur' : 'Forfait'}</span>
                    <span className="px-2 py-0.5 rounded font-mono" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>TVA {option.vatRate}%</span>
                    {option.defaultSelected && <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-400">Par défaut</span>}
                    {option.allowQuantity && <span className="px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}>Qté max {option.maxQuantity ?? 5}</span>}
                    {option.hiboutikProductId && <span className="px-2 py-0.5 rounded font-mono" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>Hiboutik #{option.hiboutikProductId}</span>}
                  </div>
                  {option.description && <p className="text-xs line-clamp-2" style={{ color: 'var(--text-muted)' }}>{option.description}</p>}
                </div>
                <div className="flex items-center justify-between gap-2 pt-4 mt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                    <input type="checkbox" checked={option.active} onChange={() => handleToggleOptionActive(option)} className="w-4 h-4 rounded accent-emerald-500 cursor-pointer" />
                    <span>{option.active ? 'Active' : 'Désactivée'}</span>
                  </label>
                  <div className="flex gap-1">
                    <button onClick={() => handleEditOption(option)} className="p-2 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer" title="Modifier"><Edit2 className="w-4 h-4" /></button>
                    <button onClick={() => handleDeleteOption(option.id)} className="p-2 rounded text-red-400 hover:text-red-300 hover:bg-red-950/30 cursor-pointer" title="Supprimer"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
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
                {(formula.availableOptionIds?.length ?? 0) > 0 && (
                  <span className="px-2 py-0.5 rounded flex items-center gap-1 bg-sky-500/15 text-sky-400">
                    <Sparkles className="w-3 h-3" /> {formula.availableOptionIds!.length} option{formula.availableOptionIds!.length > 1 ? 's' : ''}
                  </span>
                )}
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
      )}
    </div>
  );
};