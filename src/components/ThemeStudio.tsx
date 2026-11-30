import React, { useState } from 'react';
import { Palette, Check, Copy, RotateCcw, Sparkles } from 'lucide-react';
import { THEME_PRESETS, generateAstroCssSnippet } from '../services/themePresets';
import { laserStore } from '../services/store';
import type { ThemeVariables } from '../types';

export const ThemeStudio: React.FC = () => {
  const [themeVars, setThemeVars] = useState<ThemeVariables>(laserStore.getThemeVars());
  const [activePresetId, setActivePresetId] = useState<string>('laser-signature');
  const [copied, setCopied] = useState(false);

  const handlePresetSelect = (presetId: string) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(presetId);
    setThemeVars(preset.variables);
    laserStore.updateThemeVars(preset.variables);
  };

  const handleColorChange = (key: keyof ThemeVariables, value: string) => {
    const updated = { ...themeVars, [key]: value };
    // Mettre à jour l'effet de glow si l'accent change
    if (key === 'accentPrimary') {
      updated.accentHover = value;
      updated.accentGlow = `${value}59`; // ~35% opacity
    }
    setThemeVars(updated);
    setActivePresetId('custom');
    laserStore.updateThemeVars(updated);
  };

  const handleCopyAstroSnippet = () => {
    const snippet = generateAstroCssSnippet(themeVars);
    navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleReset = () => {
    handlePresetSelect('laser-signature');
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Palette className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Studio de Thème & Design System CSS
            </h2>
          </div>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Personnalisez les variables CSS du module de réservation. L'interface hérite directement de ces variables ou de celles définies dans votre site Astro parent.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleReset}
            className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-muted)',
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Réinitialiser
          </button>
          <button
            onClick={handleCopyAstroSnippet}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer shadow-sm"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-contrast)',
              boxShadow: `0 0 15px var(--accent-glow)`,
            }}
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Code CSS Copié !' : 'Copier le CSS pour Astro'}
          </button>
        </div>
      </div>

      {/* Presets saisonniers */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-xs" style={{ color: 'var(--text-muted)' }}>
            Presets d'Événements Saisonniers
          </h3>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Basculement en 1 clic pour Halloween, Noël, Soirées Fluo
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {THEME_PRESETS.map((preset) => {
            const isSelected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                onClick={() => handlePresetSelect(preset.id)}
                className="text-left p-4 rounded-xl border transition-all cursor-pointer relative group"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: isSelected ? 'var(--border-focus)' : 'var(--border-subtle)',
                  boxShadow: isSelected ? `0 0 12px ${preset.variables.accentGlow}` : 'none',
                }}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
                    {preset.name}
                  </span>
                  {isSelected && (
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: preset.variables.accentPrimary }}
                    />
                  )}
                </div>
                <p className="text-xs line-clamp-1 mb-3" style={{ color: 'var(--text-muted)' }}>
                  {preset.description}
                </p>

                {/* Color swatches preview */}
                <div className="flex items-center gap-1.5 pt-1">
                  <span className="w-5 h-5 rounded-md border border-white/10" style={{ backgroundColor: preset.variables.bgMain }} title="Fond" />
                  <span className="w-5 h-5 rounded-md border border-white/10" style={{ backgroundColor: preset.variables.bgSurface }} title="Surface" />
                  <span className="w-5 h-5 rounded-md border border-white/10" style={{ backgroundColor: preset.variables.borderSubtle }} title="Bordure" />
                  <span className="w-5 h-5 rounded-md border border-white/10 ml-auto" style={{ backgroundColor: preset.variables.accentPrimary }} title="Accent" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Visualiseur interactif en temps réel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sélecteurs de couleur fins */}
        <div className="lg:col-span-2 p-5 rounded-xl border space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Variables CSS Sémantiques
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Fond Principal */}
            <div className="flex items-center justify-between p-3 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="text-xs font-medium font-mono" style={{ color: 'var(--text-primary)' }}>--bg-main</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Fond de page général</div>
              </div>
              <input
                type="color"
                value={themeVars.bgMain}
                onChange={(e) => handleColorChange('bgMain', e.target.value)}
                className="w-9 h-9 rounded cursor-pointer border-0 bg-transparent"
              />
            </div>

            {/* Fond Surface */}
            <div className="flex items-center justify-between p-3 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="text-xs font-medium font-mono" style={{ color: 'var(--text-primary)' }}>--bg-surface</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Cartes & modules</div>
              </div>
              <input
                type="color"
                value={themeVars.bgSurface}
                onChange={(e) => handleColorChange('bgSurface', e.target.value)}
                className="w-9 h-9 rounded cursor-pointer border-0 bg-transparent"
              />
            </div>

            {/* Couleur Accent Primaire */}
            <div className="flex items-center justify-between p-3 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="text-xs font-medium font-mono" style={{ color: 'var(--text-primary)' }}>--accent-primary</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Boutons & laser néon</div>
              </div>
              <input
                type="color"
                value={themeVars.accentPrimary}
                onChange={(e) => handleColorChange('accentPrimary', e.target.value)}
                className="w-9 h-9 rounded cursor-pointer border-0 bg-transparent"
              />
            </div>

            {/* Bordure Active */}
            <div className="flex items-center justify-between p-3 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="text-xs font-medium font-mono" style={{ color: 'var(--text-primary)' }}>--border-focus</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Contour sélectionné</div>
              </div>
              <input
                type="color"
                value={themeVars.borderFocus}
                onChange={(e) => handleColorChange('borderFocus', e.target.value)}
                className="w-9 h-9 rounded cursor-pointer border-0 bg-transparent"
              />
            </div>

            {/* Bordure Fine */}
            <div className="flex items-center justify-between p-3 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="text-xs font-medium font-mono" style={{ color: 'var(--text-primary)' }}>--border-subtle</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Lignes séparatrices</div>
              </div>
              <input
                type="color"
                value={themeVars.borderSubtle}
                onChange={(e) => handleColorChange('borderSubtle', e.target.value)}
                className="w-9 h-9 rounded cursor-pointer border-0 bg-transparent"
              />
            </div>

            {/* Texte Principal */}
            <div className="flex items-center justify-between p-3 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="text-xs font-medium font-mono" style={{ color: 'var(--text-primary)' }}>--text-primary</div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Titres & textes vifs</div>
              </div>
              <input
                type="color"
                value={themeVars.textPrimary}
                onChange={(e) => handleColorChange('textPrimary', e.target.value)}
                className="w-9 h-9 rounded cursor-pointer border-0 bg-transparent"
              />
            </div>
          </div>
        </div>

        {/* Échantillon de prévisualisation live */}
        <div className="p-5 rounded-xl border flex flex-col justify-between" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Aperçu Direct du Rendu
              </h3>
            </div>
            <p className="text-xs mb-4" style={{ color: 'var(--text-muted)' }}>
              Voici comment les créneaux et boutons s'affichent instantanément aux visiteurs :
            </p>

            <div className="p-4 rounded-xl border space-y-3 mb-4" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-focus)', boxShadow: `0 0 15px var(--accent-glow)` }}>
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider font-semibold" style={{ color: 'var(--accent-primary)' }}>
                  Créneau Sélectionné
                </span>
                <span className="text-xs font-mono font-bold" style={{ color: 'var(--text-primary)' }}>
                  15:30
                </span>
              </div>
              <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Partie Double Impact (40 min)
              </div>
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                16 vestes restantes dans le labyrinthe
              </div>
            </div>

            <button
              className="w-full py-2.5 px-4 text-xs font-bold rounded-lg transition-all cursor-pointer uppercase tracking-wider text-center"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
                boxShadow: `0 0 18px var(--accent-glow)`,
              }}
            >
              Bouton d'Action Primaire
            </button>
          </div>

          <div className="mt-4 pt-3 border-t text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
            Code CSS généré : <span className="font-mono">{themeVars.accentPrimary}</span> pour l'accent principal.
          </div>
        </div>
      </div>
    </div>
  );
};
