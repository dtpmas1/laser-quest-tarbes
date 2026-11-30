import React, { useState } from 'react';
import { Layers, Copy, Check, Terminal, ExternalLink, Cpu } from 'lucide-react';
import { laserStore } from '../services/store';
import { generateAstroCssSnippet } from '../services/themePresets';

export const AstroIntegrationGuide: React.FC = () => {
  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const themeVars = laserStore.getThemeVars();

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(id);
    setTimeout(() => setCopiedSection(null), 2500);
  };

  const astroIslandSnippet = `---
// src/pages/reserver.astro (Votre site Astro sur Netlify)
import BaseLayout from '../layouts/BaseLayout.astro';
import BookingModule from '../components/BookingModule.tsx';
---

<BaseLayout title="Réserver votre session Laser Quest">
  <main class="min-h-screen py-12 px-4 max-w-7xl mx-auto">
    <!-- Le module React est monté en Astro Island réactif côté client -->
    <BookingModule client:load />
  </main>
</BaseLayout>`;

  const iframeSnippet = `<!-- À insérer dans n'importe quel bloc HTML de Keystatic ou Astro -->
<div class="laser-booking-container w-full max-w-5xl mx-auto">
  <iframe
    src="https://votre-domaine-booking.netlify.app/widget"
    class="w-full min-h-[750px] border-0 rounded-2xl shadow-2xl"
    allow="payment"
    loading="lazy"
  ></iframe>
</div>`;

  const keystaticSnippet = `// keystatic.config.ts (Pour permettre à vos collaborateurs d'ajouter le bloc)
import { config, fields, block } from '@keystatic/core';

export const bookingBlock = block({
  label: 'Module de Réservation Laser Quest',
  schema: fields.object({
    title: fields.text({ label: 'Titre du bloc', defaultValue: 'Réserver en Ligne' }),
    highlightFormula: fields.select({
      label: 'Formule mise en avant',
      options: [
        { label: 'Toutes les formules', value: 'all' },
        { label: 'Packs Anniversaires', value: 'birthday' },
        { label: 'Sessions Simples', value: 'session' },
      ],
      defaultValue: 'all',
    }),
  }),
});`;

  const cssSnippet = generateAstroCssSnippet(themeVars);

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Layers className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Intégration Astro, Keystatic & Netlify
            </h2>
          </div>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Guide pas-à-pas et snippets de code pour intégrer ce module de réservation interne au sein de votre plateforme Astro.
          </p>
        </div>
      </div>

      {/* Grid 2 colonnes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Méthode 1 : Astro Island React */}
        <div className="p-5 rounded-xl border flex flex-col justify-between space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Option Recommandée : Astro Island React
                </h3>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded font-mono font-semibold" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent-primary)' }}>
                client:load
              </span>
            </div>
            <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
              Offre la meilleure performance, une vitesse instantanée et hérite directement des variables CSS de votre thème Astro.
            </p>

            <pre className="p-3 rounded-lg border text-[11px] font-mono overflow-x-auto leading-relaxed" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
              {astroIslandSnippet}
            </pre>
          </div>

          <button
            onClick={() => handleCopy(astroIslandSnippet, 'island')}
            className="w-full py-2 text-xs font-semibold rounded-lg border flex items-center justify-center gap-2 cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {copiedSection === 'island' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedSection === 'island' ? 'Code Astro Copié !' : 'Copier le code Astro'}
          </button>
        </div>

        {/* Méthode 2 : Variables CSS à injecter dans Astro */}
        <div className="p-5 rounded-xl border flex flex-col justify-between space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Feuille de Styles CSS (Thème Actif)
                </h3>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded font-mono font-semibold" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>
                theme.css
              </span>
            </div>
            <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
              Collez ces variables dans votre feuille globale Astro (`src/styles/theme.css`). Le module s'accordera parfaitement aux couleurs de votre site.
            </p>

            <pre className="p-3 rounded-lg border text-[11px] font-mono overflow-x-auto leading-relaxed max-h-48" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
              {cssSnippet}
            </pre>
          </div>

          <button
            onClick={() => handleCopy(cssSnippet, 'css')}
            className="w-full py-2 text-xs font-semibold rounded-lg border flex items-center justify-center gap-2 cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {copiedSection === 'css' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedSection === 'css' ? 'Variables CSS Copiées !' : 'Copier les Variables CSS'}
          </button>
        </div>
      </div>

      {/* Intégration Keystatic & Netlify */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl border space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            Déploiement Continu Netlify
          </h3>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            À chaque sauvegarde dans GitHub ou Keystatic, Netlify recompile votre site Astro en quelques secondes. Le module de réservation réactif Stripe fonctionne sans backend complexe à maintenir.
          </p>
          <div className="p-3 rounded-lg border text-xs font-mono space-y-1" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)' }}># Commande de build Netlify :</div>
            <div className="text-emerald-400">npm run build</div>
            <div style={{ color: 'var(--text-muted)' }}># Dossier de publication :</div>
            <div className="text-emerald-400">dist</div>
          </div>
        </div>

        <div className="p-5 rounded-xl border space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            Bloc de Contenu Keystatic CMS
          </h3>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Permet à votre équipe d'ajouter ou déplacer le module de réservation dans n'importe quel article ou page de votre site sans toucher au code.
          </p>
          <pre className="p-3 rounded-lg border text-[11px] font-mono overflow-x-auto leading-relaxed max-h-36" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
            {keystaticSnippet}
          </pre>
        </div>
      </div>
    </div>
  );
};
