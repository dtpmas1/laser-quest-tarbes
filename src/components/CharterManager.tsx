/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Info,
  Mail,
  Megaphone,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Tag,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { getCurrentAccessToken } from '../services/auth';
import type {
  CharterCampaignRecord,
  CharterCampaignStatus,
  CharterChannel,
  CharterLowOccupancySlot,
  CharterSubscriberRecord,
  CreateCharterCampaignPayload,
  VoucherRecord,
} from '../types';

interface CharterStats {
  totalSubscribers: number;
  activeSubscribers: number;
  emailOptInCount: number;
  smsOptInCount: number;
  totalCampaigns: number;
  sentCampaigns: number;
  lowOccupancySlotsCount: number;
  rangeFrom: string;
  rangeTo: string;
}

interface CharterApiResponse {
  subscribers?: CharterSubscriberRecord[];
  campaigns?: CharterCampaignRecord[];
  lowOccupancySlots?: CharterLowOccupancySlot[];
  stats?: CharterStats;
  error?: string;
}

interface CampaignFormState {
  title: string;
  targetDate: string;
  targetStartTime: string;
  availableSpots: string;
  channel: CharterChannel;
  promoCode: string;
  offerPriceTtc: string;
}

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function createInitialCampaignForm(): CampaignFormState {
  return {
    title: '',
    targetDate: getTodayIso(),
    targetStartTime: '14:00',
    availableSpots: '20',
    channel: 'email',
    promoCode: '',
    offerPriceTtc: '',
  };
}

function formatDateFr(dateStr?: string | null): string {
  if (!dateStr) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('fr-FR', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
    });
  }
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatDateTimeFr(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatEur(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return `${safe.toFixed(2).replace('.', ',')} €`;
}

function getCampaignStatusMeta(status: CharterCampaignStatus): { label: string; className: string } {
  switch (status) {
    case 'draft':
      return { label: 'Brouillon', className: 'bg-zinc-700/60 text-zinc-200 border-zinc-600/50' };
    case 'ready':
      return { label: 'Prête', className: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
    case 'sent':
      return { label: 'Envoyée', className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    case 'cancelled':
      return { label: 'Annulée', className: 'bg-red-500/15 text-red-300 border-red-500/30' };
  }
}

function getChannelLabel(channel: CharterChannel): string {
  switch (channel) {
    case 'email':
      return 'Email';
    case 'sms':
      return 'SMS';
    case 'both':
      return 'Email + SMS';
  }
}

function getSourceLabel(source: CharterSubscriberRecord['optInSource']): string {
  switch (source) {
    case 'web_form':
      return 'Formulaire web';
    case 'booking_checkout':
      return 'Réservation';
    case 'admin_manual':
      return 'Manuel admin';
  }
}

export const CharterManager: React.FC = () => {
  const campaignFormRef = useRef<HTMLFormElement | null>(null);

  const [subscribers, setSubscribers] = useState<CharterSubscriberRecord[]>([]);
  const [campaigns, setCampaigns] = useState<CharterCampaignRecord[]>([]);
  const [lowOccupancySlots, setLowOccupancySlots] = useState<CharterLowOccupancySlot[]>([]);
  const [stats, setStats] = useState<CharterStats | null>(null);
  const [activeVouchers, setActiveVouchers] = useState<VoucherRecord[]>([]);

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedSlotDateFilter, setSelectedSlotDateFilter] = useState<string>('all');
  const [showAllSlots, setShowAllSlots] = useState<boolean>(false);

  const [form, setForm] = useState<CampaignFormState>(createInitialCampaignForm);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [updatingCampaignId, setUpdatingCampaignId] = useState<string | null>(null);
  const [togglingSubscriberId, setTogglingSubscriberId] = useState<string | null>(null);

  const [subscriberSearch, setSubscriberSearch] = useState<string>('');
  const [subscriberStatusFilter, setSubscriberStatusFilter] = useState<'all' | 'active' | 'unsubscribed'>('all');

  const fetchCharterData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setLoadError(null);

    try {
      const token = await getCurrentAccessToken();
      if (!token) {
        setLoadError('Session administrateur expirée ou absente. Veuillez vous reconnecter.');
        setSubscribers([]);
        setCampaigns([]);
        setLowOccupancySlots([]);
        setStats(null);
        return;
      }

      const [charterRes, vouchersRes] = await Promise.all([
        fetch('/api/admin/charter?days=14', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }),
        fetch('/api/admin/vouchers', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }).catch(() => null),
      ]);

      const charterData = (await charterRes.json().catch(() => null)) as CharterApiResponse | null;

      if (!charterRes.ok) {
        if (charterRes.status === 401 || charterRes.status === 403) {
          setLoadError(
            charterData?.error || 'Accès refusé (HTTP 401/403). Vérifiez vos droits administrateur.'
          );
        } else {
          setLoadError(
            charterData?.error || `Impossible de charger le Mode Charter (HTTP ${charterRes.status}).`
          );
        }
        return;
      }

      setSubscribers(Array.isArray(charterData?.subscribers) ? charterData.subscribers : []);
      setCampaigns(Array.isArray(charterData?.campaigns) ? charterData.campaigns : []);
      setLowOccupancySlots(
        Array.isArray(charterData?.lowOccupancySlots) ? charterData.lowOccupancySlots : []
      );
      setStats(charterData?.stats ?? null);

      if (vouchersRes && vouchersRes.ok) {
        const vouchersData = (await vouchersRes.json().catch(() => null)) as {
          vouchers?: VoucherRecord[];
        } | null;
        const nowMs = Date.now();
        const usableVouchers = (Array.isArray(vouchersData?.vouchers) ? vouchersData.vouchers : []).filter(
          (v) => {
            if (!v.isActive) return false;
            if (v.usesCount >= v.maxUses) return false;
            if (v.expiresAt) {
              const expMs = new Date(v.expiresAt).getTime();
              if (!Number.isNaN(expMs) && expMs < nowMs) return false;
            }
            return true;
          }
        );
        setActiveVouchers(usableVouchers);
      }
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error
          ? `Erreur réseau : ${err.message}`
          : 'Erreur réseau lors du chargement du Mode Charter.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchCharterData(false);
  }, [fetchCharterData]);

  const copyToClipboard = async (text: string, key: string, emptyLabel: string) => {
    if (!text.trim()) {
      setFeedbackBanner({ type: 'error', message: emptyLabel });
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      setFeedbackBanner({
        type: 'error',
        message: 'Copie automatique impossible dans ce navigateur.',
      });
    }
  };

  const activeOptInEmails = useMemo(() => {
    const emails = subscribers
      .filter(
        (s) =>
          s.isSubscribed &&
          Boolean(s.email) &&
          (s.preferredChannels.length === 0 || s.preferredChannels.includes('email'))
      )
      .map((s) => s.email!.trim());
    return Array.from(new Set(emails));
  }, [subscribers]);

  const activeOptInPhones = useMemo(() => {
    const phones = subscribers
      .filter(
        (s) =>
          s.isSubscribed &&
          Boolean(s.phone) &&
          (s.preferredChannels.length === 0 || s.preferredChannels.includes('sms'))
      )
      .map((s) => s.phone!.trim());
    return Array.from(new Set(phones));
  }, [subscribers]);

  const uniqueSlotDates = useMemo(() => {
    return Array.from(new Set(lowOccupancySlots.map((s) => s.date)));
  }, [lowOccupancySlots]);

  const filteredSlots = useMemo(() => {
    if (selectedSlotDateFilter === 'all') return lowOccupancySlots;
    return lowOccupancySlots.filter((s) => s.date === selectedSlotDateFilter);
  }, [lowOccupancySlots, selectedSlotDateFilter]);

  const displayedSlots = useMemo(() => {
    return showAllSlots ? filteredSlots : filteredSlots.slice(0, 12);
  }, [filteredSlots, showAllSlots]);

  const filteredSubscribers = useMemo(() => {
    const q = subscriberSearch.trim().toLowerCase();
    return subscribers.filter((sub) => {
      if (subscriberStatusFilter === 'active' && !sub.isSubscribed) return false;
      if (subscriberStatusFilter === 'unsubscribed' && sub.isSubscribed) return false;
      if (q) {
        const haystack = [sub.fullName || '', sub.email || '', sub.phone || '']
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [subscribers, subscriberSearch, subscriberStatusFilter]);

  const kpis = useMemo(() => {
    const activeSubscribers =
      stats?.activeSubscribers ?? subscribers.filter((s) => s.isSubscribed).length;
    const readyCount = campaigns.filter((c) => c.status === 'ready').length;
    const sentCount = stats?.sentCampaigns ?? campaigns.filter((c) => c.status === 'sent').length;
    return {
      activeSubscribers,
      emailOptInCount: stats?.emailOptInCount ?? activeOptInEmails.length,
      smsOptInCount: stats?.smsOptInCount ?? activeOptInPhones.length,
      lowOccupancySlotsCount: stats?.lowOccupancySlotsCount ?? lowOccupancySlots.length,
      readyCount,
      sentCount,
    };
  }, [stats, subscribers, campaigns, lowOccupancySlots, activeOptInEmails.length, activeOptInPhones.length]);

  const handlePrefillFromSlot = (slot: CharterLowOccupancySlot) => {
    setFormError(null);
    setForm((prev) => ({
      ...prev,
      title: `Offre Charter — ${formatDateFr(slot.date)} ${slot.startTime}`,
      targetDate: slot.date,
      targetStartTime: slot.startTime,
      availableSpots: String(slot.remainingSpots),
    }));
    campaignFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setFormError(null);
    setFeedbackBanner(null);

    if (!form.targetDate.trim()) {
      setFormError('Veuillez renseigner une date cible.');
      return;
    }
    if (!form.targetStartTime.trim()) {
      setFormError('Veuillez renseigner un horaire de début.');
      return;
    }

    const parsedSpots = Math.floor(Number(form.availableSpots));
    if (!Number.isFinite(parsedSpots) || parsedSpots < 0) {
      setFormError('Le nombre de places disponibles doit être un entier positif ou nul.');
      return;
    }

    let parsedOfferPriceTtc: number | null = null;
    if (form.offerPriceTtc.trim() !== '') {
      const num = Number(form.offerPriceTtc.replace(',', '.'));
      if (!Number.isFinite(num) || num < 0) {
        setFormError('Le prix flash TTC doit être un montant supérieur ou égal à 0 €.');
        return;
      }
      parsedOfferPriceTtc = Math.round(num * 100) / 100;
    }

    setIsSubmitting(true);
    try {
      const token = await getCurrentAccessToken();
      if (!token) {
        setFormError('Session administrateur expirée. Veuillez vous reconnecter.');
        return;
      }

      const payload: CreateCharterCampaignPayload = {
        ...(form.title.trim() ? { title: form.title.trim() } : {}),
        targetDate: form.targetDate.trim(),
        targetStartTime: form.targetStartTime.trim().slice(0, 5),
        availableSpots: parsedSpots,
        channel: form.channel,
        promoCode: form.promoCode.trim() ? form.promoCode.trim().toUpperCase() : null,
        offerPriceTtc: parsedOfferPriceTtc,
        status: 'ready',
      };

      const response = await fetch('/api/admin/charter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => null)) as {
        campaign?: CharterCampaignRecord;
        error?: string;
      } | null;

      if (!response.ok || !data?.campaign) {
        setFormError(data?.error || `Échec de la création de campagne (HTTP ${response.status}).`);
        return;
      }

      setForm(createInitialCampaignForm());
      setFeedbackBanner({
        type: 'success',
        message: `Campagne « ${data.campaign.title} » créée (${data.campaign.recipientsCount} destinataire${data.campaign.recipientsCount > 1 ? 's' : ''} opt-in).`,
      });
      await fetchCharterData(true);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error
          ? `Erreur réseau : ${err.message}`
          : 'Erreur réseau lors de la création de la campagne.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateCampaignStatus = async (
    campaign: CharterCampaignRecord,
    nextStatus: 'sent' | 'cancelled'
  ) => {
    if (updatingCampaignId) return;
    setUpdatingCampaignId(campaign.id);
    setFeedbackBanner(null);

    try {
      const token = await getCurrentAccessToken();
      if (!token) {
        setFeedbackBanner({
          type: 'error',
          message: 'Session administrateur expirée. Veuillez vous reconnecter.',
        });
        return;
      }

      const response = await fetch('/api/admin/charter', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: campaign.id, status: nextStatus }),
      });

      const data = (await response.json().catch(() => null)) as {
        campaign?: CharterCampaignRecord;
        error?: string;
      } | null;

      if (!response.ok || !data?.campaign) {
        setFeedbackBanner({
          type: 'error',
          message: data?.error || `Impossible de mettre à jour la campagne (HTTP ${response.status}).`,
        });
        return;
      }

      setCampaigns((prev) => prev.map((c) => (c.id === campaign.id ? data.campaign! : c)));
      setFeedbackBanner({
        type: 'success',
        message:
          nextStatus === 'sent'
            ? `Campagne « ${data.campaign.title} » marquée comme envoyée.`
            : `Campagne « ${data.campaign.title} » annulée.`,
      });
    } catch (err: unknown) {
      setFeedbackBanner({
        type: 'error',
        message:
          err instanceof Error
            ? `Erreur réseau : ${err.message}`
            : 'Erreur réseau lors de la mise à jour de la campagne.',
      });
    } finally {
      setUpdatingCampaignId(null);
    }
  };

  const handleToggleSubscriber = async (subscriber: CharterSubscriberRecord) => {
    if (togglingSubscriberId) return;
    setTogglingSubscriberId(subscriber.id);
    setFeedbackBanner(null);

    try {
      const token = await getCurrentAccessToken();
      if (!token) {
        setFeedbackBanner({
          type: 'error',
          message: 'Session administrateur expirée. Veuillez vous reconnecter.',
        });
        return;
      }

      const nextSubscribed = !subscriber.isSubscribed;
      const response = await fetch('/api/admin/charter', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'toggle_subscriber',
          subscriberId: subscriber.id,
          isSubscribed: nextSubscribed,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        subscriber?: CharterSubscriberRecord;
        error?: string;
      } | null;

      if (!response.ok || !data?.subscriber) {
        setFeedbackBanner({
          type: 'error',
          message: data?.error || `Impossible de modifier l'abonné (HTTP ${response.status}).`,
        });
        return;
      }

      setSubscribers((prev) => prev.map((s) => (s.id === subscriber.id ? data.subscriber! : s)));
      setFeedbackBanner({
        type: 'success',
        message: nextSubscribed
          ? `Contact ${data.subscriber.email || data.subscriber.phone || ''} réactivé.`
          : `Contact ${data.subscriber.email || data.subscriber.phone || ''} désinscrit (RGPD).`,
      });
      await fetchCharterData(true);
    } catch (err: unknown) {
      setFeedbackBanner({
        type: 'error',
        message:
          err instanceof Error
            ? `Erreur réseau : ${err.message}`
            : "Erreur réseau lors de la mise à jour de l'abonné.",
      });
    } finally {
      setTogglingSubscriberId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* En-tête */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
            <Megaphone className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
            Mode Charter — Créneaux Creux &amp; Opt-in RGPD
          </h2>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Détectez vos créneaux sous-remplis sur 14 jours, préparez vos offres flash et pilotez vos abonnés opt-in.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchCharterData(true)}
          disabled={refreshing || loading}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer hover:text-white disabled:opacity-50 self-start sm:self-auto"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Actualiser
        </button>
      </div>

      {feedbackBanner && (
        <div
          className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs font-medium ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{feedbackBanner.message}</span>
          </div>
          <button type="button" onClick={() => setFeedbackBanner(null)} className="p-1 rounded hover:bg-white/10 cursor-pointer" aria-label="Fermer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Indicateurs clés */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            <span>Abonnés opt-in actifs</span>
            <Users className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black font-mono mt-1.5" style={{ color: 'var(--text-primary)' }}>{kpis.activeSubscribers}</div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{kpis.emailOptInCount} Email · {kpis.smsOptInCount} SMS</div>
        </div>

        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            <span>Créneaux creux détectés (14 j)</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black font-mono mt-1.5" style={{ color: 'var(--text-primary)' }}>{kpis.lowOccupancySlotsCount}</div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {stats?.rangeFrom && stats?.rangeTo ? `Du ${formatDateFr(stats.rangeFrom)} au ${formatDateFr(stats.rangeTo)}` : 'Remplissage ≤ 30 %'}
          </div>
        </div>

        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            <span>Campagnes prêtes / envoyées</span>
            <Send className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-black font-mono mt-1.5" style={{ color: 'var(--text-primary)' }}>
            {kpis.readyCount} <span className="text-zinc-500 text-base">/</span> {kpis.sentCount}
          </div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{campaigns.length} campagne{campaigns.length > 1 ? 's' : ''} au total</div>
        </div>
      </div>
      {loading ? (
        <div className="p-10 rounded-2xl border text-center text-sm" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
          Chargement des données Mode Charter...
        </div>
      ) : loadError ? (
        <div className="p-6 rounded-2xl border border-red-500/40 bg-red-500/10 text-center space-y-3">
          <AlertCircle className="w-7 h-7 text-red-400 mx-auto" />
          <div className="text-sm font-semibold text-red-200">{loadError}</div>
          <button type="button" onClick={() => void fetchCharterData(false)} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-100 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Réessayer
          </button>
        </div>
      ) : (
        <>
          {/* SECTION 1 — Créneaux creux détectés */}
          <section
            className="p-5 sm:p-6 rounded-2xl border space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  1. Créneaux creux détectés (14 prochains jours)
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Cliquez sur « Créer une offre Charter » pour pré-remplir le formulaire de campagne.
                </p>
              </div>

              {uniqueSlotDates.length > 0 && (
                <select
                  value={selectedSlotDateFilter}
                  onChange={(e) => {
                    setSelectedSlotDateFilter(e.target.value);
                    setShowAllSlots(false);
                  }}
                  className="px-3 py-1.5 text-xs rounded-lg border self-start sm:self-auto"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                >
                  <option value="all">Toutes les dates ({lowOccupancySlots.length})</option>
                  {uniqueSlotDates.map((d) => (
                    <option key={d} value={d}>{formatDateFr(d)} ({d})</option>
                  ))}
                </select>
              )}
            </div>

            {filteredSlots.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed text-center text-xs" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                Aucun créneau creux détecté sur la période sélectionnée.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {displayedSlots.map((slot) => (
                    <div
                      key={`${slot.date}-${slot.startTime}`}
                      className="p-3.5 rounded-xl border flex flex-col justify-between gap-3"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                            <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                            <span>{formatDateFr(slot.date)}</span>
                          </div>
                          <div className="text-lg font-black font-mono mt-0.5" style={{ color: 'var(--text-primary)' }}>{slot.startTime}</div>
                        </div>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                            slot.occupancyPercent === 0
                              ? 'bg-red-500/15 text-red-300 border-red-500/30'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {slot.occupancyPercent} % rempli
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                        <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                          <strong className="text-zinc-200 font-mono">{slot.remainingSpots}</strong> place{slot.remainingSpots > 1 ? 's' : ''} restante{slot.remainingSpots > 1 ? 's' : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePrefillFromSlot(slot)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold rounded-lg transition-colors cursor-pointer"
                          style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}
                        >
                          <Plus className="w-3 h-3" /> Créer une offre Charter
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {filteredSlots.length > 12 && (
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAllSlots((prev) => !prev)}
                      className="px-4 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer hover:text-white"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                    >
                      {showAllSlots ? 'Réduire la liste' : `Afficher les ${filteredSlots.length - 12} autres créneaux`}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
          {/* SECTION 2 — Création de campagne Charter */}
          <form
            ref={campaignFormRef}
            onSubmit={handleCreateCampaign}
            className="p-5 sm:p-6 rounded-2xl border space-y-5 scroll-mt-24"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                2. Créer une campagne Charter
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Prépare le message prêt à diffuser et calcule le nombre de destinataires opt-in actifs pour le canal choisi.
              </p>
            </div>

            {formError && (
              <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="md:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Titre de la campagne</label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Ex: Offre Flash Jeudi 16h — Places à tarif réduit"
                  maxLength={160}
                  className="w-full px-3 py-2 text-sm rounded-lg border"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Date cible *</label>
                <input
                  type="date"
                  required
                  value={form.targetDate}
                  onChange={(e) => setForm((prev) => ({ ...prev, targetDate: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border font-mono"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Heure de début *</label>
                <input
                  type="time"
                  required
                  value={form.targetStartTime}
                  onChange={(e) => setForm((prev) => ({ ...prev, targetStartTime: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border font-mono"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Places disponibles *</label>
                <input
                  type="number"
                  required
                  min={0}
                  max={100}
                  step={1}
                  value={form.availableSpots}
                  onChange={(e) => setForm((prev) => ({ ...prev, availableSpots: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border font-mono"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Canal de diffusion *</label>
                <select
                  value={form.channel}
                  onChange={(e) => setForm((prev) => ({ ...prev, channel: e.target.value as CharterChannel }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                >
                  <option value="email">Email ({activeOptInEmails.length} opt-in)</option>
                  <option value="sms">SMS ({activeOptInPhones.length} opt-in)</option>
                  <option value="both">Email + SMS ({kpis.activeSubscribers} opt-in)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Prix flash TTC optionnel (€)</label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step="0.01"
                  placeholder="Ex: 8.50"
                  value={form.offerPriceTtc}
                  onChange={(e) => setForm((prev) => ({ ...prev, offerPriceTtc: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border font-mono"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Code promo optionnel</label>
                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={form.promoCode}
                    onChange={(e) => setForm((prev) => ({ ...prev, promoCode: e.target.value.toUpperCase() }))}
                    placeholder="Saisie libre (ex: CHARTER20)"
                    maxLength={40}
                    className="w-full px-3 py-2 text-sm rounded-lg border font-mono uppercase"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  />
                  {activeVouchers.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) setForm((prev) => ({ ...prev, promoCode: e.target.value }));
                      }}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border"
                      style={{ backgroundColor: 'var(--bg-main)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                    >
                      <option value="">Ou choisir un code actif ({activeVouchers.length})...</option>
                      {activeVouchers.map((v) => (
                        <option key={v.id} value={v.code}>{v.code} {v.label ? `— ${v.label}` : ''}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </div>
            <div
              className="p-3 rounded-xl border flex items-start gap-2.5 text-[11px] leading-relaxed"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
              <p>
                Les tarifs et acomptes sont exprimés en <strong className="text-zinc-200">TTC</strong> (<span className="font-mono">unitPriceTtc</span>, <span className="font-mono">HT = TTC / (1 + TVA/100)</span>). Le paramétrage fiscal et la correspondance comptable Hiboutik définitifs restent à valider avec votre expert-comptable.
              </p>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: '0 0 16px var(--accent-glow)' }}
              >
                <Plus className="w-4 h-4" />
                {isSubmitting ? 'Création en cours...' : 'Créer la campagne Charter'}
              </button>
            </div>
          </form>
          {/* SECTION 3 — Campagnes & diffusion */}
          <section
            className="p-5 sm:p-6 rounded-2xl border space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  3. Campagnes &amp; diffusion
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Copiez le message prêt à l&apos;emploi et la liste des contacts opt-in actifs pour diffuser immédiatement.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyToClipboard(activeOptInEmails.join(', '), 'emails', 'Aucun email opt-in actif à copier.')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer hover:text-white"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                >
                  {copiedKey === 'emails' ? (
                    <><Check className="w-3.5 h-3.5 text-emerald-400" /> Emails copiés ({activeOptInEmails.length})</>
                  ) : (
                    <><Mail className="w-3.5 h-3.5 text-sky-400" /> Copier les emails opt-in actifs ({activeOptInEmails.length})</>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void copyToClipboard(activeOptInPhones.join(', '), 'phones', 'Aucun numéro de téléphone opt-in actif à copier.')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer hover:text-white"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                >
                  {copiedKey === 'phones' ? (
                    <><Check className="w-3.5 h-3.5 text-emerald-400" /> Téléphones copiés ({activeOptInPhones.length})</>
                  ) : (
                    <><Phone className="w-3.5 h-3.5 text-emerald-400" /> Copier les téléphones opt-in actifs ({activeOptInPhones.length})</>
                  )}
                </button>
              </div>
            </div>
            {campaigns.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed text-center text-xs" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                Aucune campagne Charter créée pour le moment.
              </div>
            ) : (
              <div className="space-y-3">
                {campaigns.map((campaign) => {
                  const statusMeta = getCampaignStatusMeta(campaign.status);
                  const isUpdating = updatingCampaignId === campaign.id;
                  const canMarkSent = campaign.status !== 'sent' && campaign.status !== 'cancelled';
                  const canCancel = campaign.status !== 'cancelled' && campaign.status !== 'sent';
                  return (
                    <div
                      key={campaign.id}
                      className="p-4 rounded-xl border space-y-3"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{campaign.title}</span>
                            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${statusMeta.className}`}>{statusMeta.label}</span>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full border border-zinc-700 bg-zinc-800/80 text-zinc-300">{getChannelLabel(campaign.channel)}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                            <span>Créneau : <strong className="text-zinc-200">{formatDateFr(campaign.targetDate)} à {campaign.targetStartTime}</strong></span>
                            <span>Places : <strong className="text-zinc-200 font-mono">{campaign.availableSpots}</strong></span>
                            <span>Destinataires : <strong className="text-zinc-200 font-mono">{campaign.recipientsCount}</strong></span>
                            {campaign.offerPriceTtc !== null && (
                              <span>Tarif flash : <strong className="text-emerald-300 font-mono">{formatEur(campaign.offerPriceTtc)} TTC</strong></span>
                            )}
                            {campaign.promoCode && (
                              <span className="inline-flex items-center gap-1"><Tag className="w-3 h-3 text-amber-400" /><strong className="text-amber-300 font-mono">{campaign.promoCode}</strong></span>
                            )}
                          </div>
                          {campaign.sentAt && (
                            <div className="text-[11px] text-emerald-400">Envoyée le {formatDateTimeFr(campaign.sentAt)}</div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void copyToClipboard(campaign.messageTemplate, `msg-${campaign.id}`, 'Aucun message à copier.')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer hover:text-white"
                            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                          >
                            {copiedKey === `msg-${campaign.id}` ? <><Check className="w-3.5 h-3.5 text-emerald-400" /> Copié</> : <><Copy className="w-3.5 h-3.5" /> Copier le message</>}
                          </button>
                          {canMarkSent && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => void handleUpdateCampaignStatus(campaign, 'sent')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 cursor-pointer disabled:opacity-50"
                            >
                              <Send className="w-3.5 h-3.5" /> {isUpdating ? '...' : 'Marquer comme envoyée'}
                            </button>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => void handleUpdateCampaignStatus(campaign, 'cancelled')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 cursor-pointer disabled:opacity-50"
                            >
                              <Ban className="w-3.5 h-3.5" /> Annuler
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="p-3 rounded-lg border text-xs whitespace-pre-wrap font-mono leading-relaxed" style={{ backgroundColor: 'var(--bg-main)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                        {campaign.messageTemplate}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          {/* SECTION 4 — Liste des abonnés opt-in RGPD */}
          <section
            className="p-5 sm:p-6 rounded-2xl border space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  4. Abonnés opt-in RGPD ({subscribers.length})
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Suivi des consentements horodatés (art. L34-5 CPCE) et révocation en 1 clic.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    value={subscriberSearch}
                    onChange={(e) => setSubscriberSearch(e.target.value)}
                    placeholder="Nom, email ou téléphone..."
                    className="w-full sm:w-60 pl-8 pr-3 py-1.5 text-xs rounded-lg border"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  />
                </div>

                <div
                  className="flex items-center gap-1 p-1 rounded-lg border self-start"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                >
                  {(
                    [
                      { value: 'all', label: 'Tous' },
                      { value: 'active', label: 'Actifs' },
                      { value: 'unsubscribed', label: 'Désinscrits' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSubscriberStatusFilter(opt.value)}
                      className="px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer"
                      style={{
                        backgroundColor: subscriberStatusFilter === opt.value ? 'var(--accent-primary)' : 'transparent',
                        color: subscriberStatusFilter === opt.value ? 'var(--accent-contrast)' : 'var(--text-muted)',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {filteredSubscribers.length === 0 ? (
              <div className="p-8 rounded-xl border border-dashed text-center text-xs" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                {subscribers.length === 0
                  ? 'Aucun abonné opt-in enregistré pour le moment.'
                  : 'Aucun abonné ne correspond à votre recherche.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredSubscribers.map((sub) => {
                  const isToggling = togglingSubscriberId === sub.id;
                  return (
                    <div
                      key={sub.id}
                      className="p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                            {sub.fullName || 'Client opt-in'}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                              sub.isSubscribed
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-zinc-700/60 text-zinc-400 border-zinc-600/50'
                            }`}
                          >
                            {sub.isSubscribed ? 'Actif' : 'Désinscrit'}
                          </span>
                          {sub.preferredChannels.includes('email') && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                              <Mail className="w-2.5 h-2.5" /> Email
                            </span>
                          )}
                          {sub.preferredChannels.includes('sms') && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/30">
                              <MessageSquare className="w-2.5 h-2.5" /> SMS
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                          {sub.email && <span className="font-mono">{sub.email}</span>}
                          {sub.phone && <span className="font-mono">{sub.phone}</span>}
                          <span>Opt-in : {formatDateTimeFr(sub.optInAt)}</span>
                          <span>Source : {getSourceLabel(sub.optInSource)}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isToggling}
                        onClick={() => void handleToggleSubscriber(sub)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer shrink-0 disabled:opacity-50 ${
                          sub.isSubscribed
                            ? 'bg-red-500/10 hover:bg-red-500/20 border-red-500/30 text-red-300'
                            : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-300'
                        }`}
                      >
                        {sub.isSubscribed ? (
                          <><UserMinus className="w-3.5 h-3.5" /> {isToggling ? '...' : 'Désinscrire'}</>
                        ) : (
                          <><UserCheck className="w-3.5 h-3.5" /> {isToggling ? '...' : 'Réactiver'}</>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};

