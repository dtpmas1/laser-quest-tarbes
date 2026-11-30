import type { ThemePreset, ThemeVariables } from '../types';

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'laser-signature',
    name: 'Laser Quest Signature',
    description: 'Arène sombre originale avec faisceaux rouge laser néon',
    variables: {
      bgMain: '#09090b',
      bgSurface: '#121217',
      bgElevated: '#1a1a23',
      borderSubtle: '#272732',
      borderFocus: '#ef4444',
      textPrimary: '#f4f4f5',
      textMuted: '#a1a1aa',
      accentPrimary: '#ef4444',
      accentHover: '#dc2626',
      accentGlow: 'rgba(239, 68, 68, 0.4)',
      accentContrast: '#ffffff',
    },
  },
  {
    id: 'halloween',
    name: 'Halloween Horror Night',
    description: 'Nuit sépulcrale et orange citrouille sanguine',
    variables: {
      bgMain: '#0c0704',
      bgSurface: '#190e09',
      bgElevated: '#26160e',
      borderSubtle: '#3b2216',
      borderFocus: '#f97316',
      textPrimary: '#fff7ed',
      textMuted: '#fdba74',
      accentPrimary: '#f97316',
      accentHover: '#ea580c',
      accentGlow: 'rgba(249, 115, 22, 0.4)',
      accentContrast: '#ffffff',
    },
  },
  {
    id: 'cyberpunk-fluo',
    name: 'Cyberpunk & Soirée Fluo',
    description: 'Nuit électrique et vert toxique néon haute visibilité',
    variables: {
      bgMain: '#050a06',
      bgSurface: '#0b160e',
      bgElevated: '#122416',
      borderSubtle: '#1b3b24',
      borderFocus: '#22c55e',
      textPrimary: '#f0fdf4',
      textMuted: '#86efac',
      accentPrimary: '#22c55e',
      accentHover: '#16a34a',
      accentGlow: 'rgba(34, 197, 94, 0.45)',
      accentContrast: '#050a06',
    },
  },
  {
    id: 'winter-ice',
    name: 'Hiver & Nuit Glaciaire',
    description: 'Bleu cobalt profond et cyan polaire givré',
    variables: {
      bgMain: '#040810',
      bgSurface: '#0b1424',
      bgElevated: '#12223c',
      borderSubtle: '#1d355d',
      borderFocus: '#06b6d4',
      textPrimary: '#ecfeff',
      textMuted: '#67e8f9',
      accentPrimary: '#06b6d4',
      accentHover: '#0891b2',
      accentGlow: 'rgba(6, 182, 212, 0.4)',
      accentContrast: '#040810',
    },
  },
  {
    id: 'ultraviolet',
    name: 'Nocturne Ultraviolet',
    description: 'Lumière noire UV et néon violet phosphorescent',
    variables: {
      bgMain: '#0b0412',
      bgSurface: '#160824',
      bgElevated: '#230d3b',
      borderSubtle: '#38155e',
      borderFocus: '#a855f7',
      textPrimary: '#faf5ff',
      textMuted: '#d8b4fe',
      accentPrimary: '#a855f7',
      accentHover: '#9333ea',
      accentGlow: 'rgba(168, 85, 247, 0.45)',
      accentContrast: '#ffffff',
    },
  },
];

export function applyThemeVariables(vars: ThemeVariables) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--bg-main', vars.bgMain);
  root.style.setProperty('--bg-surface', vars.bgSurface);
  root.style.setProperty('--bg-elevated', vars.bgElevated);
  root.style.setProperty('--border-subtle', vars.borderSubtle);
  root.style.setProperty('--border-focus', vars.borderFocus);
  root.style.setProperty('--text-primary', vars.textPrimary);
  root.style.setProperty('--text-muted', vars.textMuted);
  root.style.setProperty('--accent-primary', vars.accentPrimary);
  root.style.setProperty('--accent-hover', vars.accentHover);
  root.style.setProperty('--accent-glow', vars.accentGlow);
  root.style.setProperty('--accent-contrast', vars.accentContrast);
}

export function generateAstroCssSnippet(vars: ThemeVariables): string {
  return `/* À coller dans src/styles/theme.css ou dans <style is:global> de votre layout Astro */
:root {
  --bg-main: ${vars.bgMain};
  --bg-surface: ${vars.bgSurface};
  --bg-elevated: ${vars.bgElevated};
  --border-subtle: ${vars.borderSubtle};
  --border-focus: ${vars.borderFocus};
  --text-primary: ${vars.textPrimary};
  --text-muted: ${vars.textMuted};
  --accent-primary: ${vars.accentPrimary};
  --accent-hover: ${vars.accentHover};
  --accent-glow: ${vars.accentGlow};
  --accent-contrast: ${vars.accentContrast};
}`;
}
