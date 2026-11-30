import React from 'react';
import { Save, X } from 'lucide-react';
import type { BookingOption, OptionPricingMode, OptionVatRate } from '../types';

interface OptionEditorFormProps {
  option: Partial<BookingOption>;
  isExisting: boolean;
  onChange: (next: Partial<BookingOption>) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}

export const OptionEditorForm: React.FC<OptionEditorFormProps> = ({
  option,
  isExisting,
  onChange,
  onSubmit,
  onCancel,
}) => {
  const inputStyle = {
    backgroundColor: 'var(--bg-elevated)',
    borderColor: 'var(--border-subtle)',
    color: 'var(--text-primary)',
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {isExisting ? "Modifier l'option" : 'Nouvelle option'}
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Option réutilisable (payante ou incluse à 0 €) à associer librement formule par formule.
          </p>
        </div>
        <button type="button" onClick={onCancel} className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-400 cursor-pointer">
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={onSubmit} className="space-y-5">
        <div className="p-4 rounded-xl border flex items-center justify-between" style={{ backgroundColor: 'rgba(255,255,255,0.02)', borderColor: 'var(--border-subtle)' }}>
          <div>
            <label className="block text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Option active</label>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Désactivée, elle est masquée côté client et téléphone.</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input type="checkbox" className="sr-only peer" checked={option.active !== false} onChange={(e) => onChange({ ...option, active: e.target.checked })} />
            <div className="w-11 h-6 bg-zinc-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Nom de l'option *</label>
            <input type="text" required placeholder="Ex: 1 boisson offerte, Pack Boissons, Gâteau d'anniversaire" value={option.name || ''} onChange={(e) => onChange({ ...option, name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border" style={inputStyle} />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Description (optionnelle)</label>
            <textarea rows={2} value={option.description || ''} onChange={(e) => onChange({ ...option, description: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border resize-none" style={inputStyle} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Prix TTC (€) * (0 = Inclus)</label>
            <input type="number" min="0" step="0.5" required value={option.priceTtc ?? 0} onChange={(e) => onChange({ ...option, priceTtc: Math.max(0, Number(e.target.value)) })} className="w-full px-3 py-2 text-sm rounded-lg border font-mono" style={inputStyle} />
            {Number(option.priceTtc ?? 0) === 0 && <p className="text-[11px] text-emerald-400 mt-1 font-semibold">Affiché « Inclus » côté client.</p>}
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Mode de tarification *</label>
            <select value={option.pricingMode || 'flat'} onChange={(e) => onChange({ ...option, pricingMode: e.target.value as OptionPricingMode })} className="w-full px-3 py-2 text-sm rounded-lg border" style={inputStyle}>
              <option value="flat">Forfait global</option>
              <option value="per_player">Par joueur (× nb joueurs)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Taux de TVA (Hiboutik NF525) *</label>
            <select value={option.vatRate ?? 20} onChange={(e) => onChange({ ...option, vatRate: Number(e.target.value) as OptionVatRate })} className="w-full px-3 py-2 text-sm rounded-lg border font-mono" style={inputStyle}>
              <option value={20}>20 % (Prestation / Boutique)</option>
              <option value={10}>10 % (Boissons / Restauration)</option>
              <option value={5.5}>5.5 % (Alimentation / Gâteau)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>ID Produit Hiboutik (optionnel)</label>
            <input type="text" placeholder="Ex: 142" value={option.hiboutikProductId || ''} onChange={(e) => onChange({ ...option, hiboutikProductId: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border font-mono" style={inputStyle} />
          </div>
          <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input type="checkbox" checked={Boolean(option.defaultSelected)} onChange={(e) => onChange({ ...option, defaultSelected: e.target.checked })} className="mt-0.5 w-4 h-4 rounded accent-red-600" />
              <div>
                <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>Coché par défaut</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Pré-sélectionné dès l'ouverture de la formule.</div>
              </div>
            </label>
            <div className="space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input type="checkbox" checked={Boolean(option.allowQuantity)} onChange={(e) => onChange({ ...option, allowQuantity: e.target.checked, maxQuantity: e.target.checked ? Math.max(2, option.maxQuantity || 5) : 1 })} className="mt-0.5 w-4 h-4 rounded accent-red-600" />
                <div>
                  <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>Quantité multiple</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Sélecteur - / + côté client et téléphone.</div>
                </div>
              </label>
              {option.allowQuantity && (
                <div className="flex items-center gap-2 pl-6">
                  <label className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>Quantité max :</label>
                  <input type="number" min={1} max={50} value={option.maxQuantity ?? 5} onChange={(e) => onChange({ ...option, maxQuantity: Math.max(1, Number(e.target.value) || 5) })} className="w-20 px-2.5 py-1 text-xs font-mono rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <button type="button" onClick={onCancel} className="px-4 py-2.5 text-xs font-semibold rounded-xl border cursor-pointer" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>Annuler</button>
          <button type="submit" className="flex items-center gap-2 px-6 py-2.5 text-xs font-bold rounded-xl cursor-pointer uppercase tracking-wider" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}>
            <Save className="w-4 h-4" /> Enregistrer
          </button>
        </div>
      </form>
    </div>
  );
};
