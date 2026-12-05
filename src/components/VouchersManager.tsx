/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Edit2,
  Gift,
  Info,
  Percent,
  Plus,
  Power,
  RefreshCw,
  Save,
  Search,
  Tag,
  Ticket,
  User,
  X,
} from 'lucide-react';
import { getCurrentAccessToken } from '../services/auth';
import {
  formatVoucherDisplayLabel,
  isBalanceTrackedVoucher,
  resolveDefaultDiscountType,
} from '../services/vouchers';
import type {
  CreateVoucherPayload,
  UpdateVoucherPayload,
  VoucherDiscountType,
  VoucherKind,
  VoucherRecord,
  VoucherVatRegime,
} from '../types';

type KindFilter = 'all' | VoucherKind;
type StatusFilter = 'all' | 'active' | 'inactive';

interface CreateFormState {
  voucherKind: VoucherKind;
  discountType: VoucherDiscountType;
  vatRegime: VoucherVatRegime;
  code: string;
  label: string;
  amountOrPercent: string;
  maxUses: string;
  minOrderTtc: string;
  validFrom: string;
  expiresAt: string;
  recipientName: string;
  notes: string;
}

interface QuickEditState {
  id: string;
  expiresAt: string;
  maxUses: string;
  notes: string;
}

function defaultVatRegimeForKind(kind: VoucherKind): VoucherVatRegime {
  return kind === 'gift_voucher' || kind === 'ce_voucher' ? 'bum' : 'commercial_discount';
}

function createInitialFormState(): CreateFormState {
  const initialKind: VoucherKind = 'gift_voucher';
  return {
    voucherKind: initialKind,
    discountType: resolveDefaultDiscountType(initialKind),
    vatRegime: defaultVatRegimeForKind(initialKind),
    code: '',
    label: '',
    amountOrPercent: '50',
    maxUses: '1',
    minOrderTtc: '',
    validFrom: '',
    expiresAt: '',
    recipientName: '',
    notes: '',
  };
}

function formatEur(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return `${safe.toFixed(2).replace('.', ',')} €`;
}

function formatDateFr(iso?: string | null): string {
  if (!iso) return 'Sans expiration';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Date invalide';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function isoToDateInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dateInputToIso(dateStr: string, endOfDay: boolean): string | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const parsed = new Date(`${trimmed}T${endOfDay ? '23:59:59' : '00:00:00'}`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function getVoucherState(voucher: VoucherRecord, nowMs: number) {
  const expiresMs = voucher.expiresAt ? new Date(voucher.expiresAt).getTime() : Number.NaN;
  const isExpired =
    voucher.status === 'expired' || (!Number.isNaN(expiresMs) && expiresMs < nowMs);
  const balanceTracked = isBalanceTrackedVoucher(voucher);
  const isExhausted =
    voucher.usesCount >= voucher.maxUses || (balanceTracked && voucher.remainingAmountTtc <= 0);
  const validFromMs = voucher.validFrom ? new Date(voucher.validFrom).getTime() : Number.NaN;
  const isScheduled = !Number.isNaN(validFromMs) && validFromMs > nowMs;
  const isEffectivelyActive = voucher.isActive && !isExpired && !isExhausted;
  return { isExpired, isExhausted, isScheduled, isEffectivelyActive };
}

function getKindMeta(kind: VoucherKind): { label: string; className: string } {
  switch (kind) {
    case 'gift_voucher':
      return { label: 'Bon cadeau', className: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30' };
    case 'ce_voucher':
      return { label: 'Bon CE', className: 'bg-sky-500/15 text-sky-300 border-sky-500/30' };
    case 'promo_fixed':
      return { label: 'Promo €', className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    case 'promo_percent':
      return { label: 'Promo %', className: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
  }
}

function getVatRegimeMeta(regime: VoucherVatRegime) {
  switch (regime) {
    case 'bum':
      return {
        label: 'BUM',
        title: "Bon à usage multiple (TVA exigible à l'utilisation)",
        className: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
      };
    case 'buu':
      return {
        label: 'BUU',
        title: "Bon à usage unique (TVA exigible à l'émission)",
        className: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
      };
    case 'commercial_discount':
      return {
        label: 'Remise',
        title: 'Remise commerciale (réduction de la base imposable TTC)',
        className: 'bg-zinc-700/60 text-zinc-200 border-zinc-600/50',
      };
  }
}

export const VouchersManager: React.FC = () => {
  const [vouchers, setVouchers] = useState<VoucherRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [form, setForm] = useState<CreateFormState>(createInitialFormState);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
    code?: string;
  } | null>(null);

  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [quickEdit, setQuickEdit] = useState<QuickEditState | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);

  const fetchVouchers = useCallback(async (isManualRefresh = false) => {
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
        setVouchers([]);
        return;
      }

      const response = await fetch('/api/admin/vouchers', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });

      const payload = (await response.json().catch(() => null)) as
        | { vouchers?: VoucherRecord[]; error?: string }
        | null;

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          setLoadError(
            payload?.error || 'Accès refusé (HTTP 401/403). Vérifiez vos droits administrateur.'
          );
        } else {
          setLoadError(
            payload?.error || `Impossible de charger les bons (HTTP ${response.status}).`
          );
        }
        return;
      }

      setVouchers(Array.isArray(payload?.vouchers) ? payload.vouchers : []);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error
          ? `Erreur réseau : ${err.message}`
          : 'Erreur réseau lors du chargement des bons.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchVouchers(false);
  }, [fetchVouchers]);

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => {
        setCopiedCode((prev) => (prev === code ? null : prev));
      }, 2000);
    } catch {
      setFeedbackBanner({
        type: 'error',
        message: `Impossible de copier automatiquement le code ${code}.`,
      });
    }
  };

  const handleKindChange = (nextKind: VoucherKind) => {
    const nextDiscountType = resolveDefaultDiscountType(nextKind);
    const nextVatRegime = defaultVatRegimeForKind(nextKind);
    setForm((prev) => ({
      ...prev,
      voucherKind: nextKind,
      discountType: nextDiscountType,
      vatRegime: nextVatRegime,
      amountOrPercent:
        nextDiscountType === 'percent' && prev.discountType !== 'percent'
          ? '10'
          : nextDiscountType === 'fixed_ttc' && prev.discountType !== 'fixed_ttc'
            ? '50'
            : prev.amountOrPercent,
    }));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setFormError(null);
    setFeedbackBanner(null);

    const parsedValue = Number(form.amountOrPercent.replace(',', '.'));
    if (form.discountType === 'percent') {
      if (!Number.isFinite(parsedValue) || parsedValue < 1 || parsedValue > 100) {
        setFormError('Le pourcentage de remise doit être compris entre 1 % et 100 %.');
        return;
      }
    } else if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
      setFormError('Le montant TTC doit être strictement supérieur à 0 €.');
      return;
    }

    const parsedMaxUses = Math.floor(Number(form.maxUses));
    if (!Number.isFinite(parsedMaxUses) || parsedMaxUses < 1) {
      setFormError("Le nombre d'utilisations max doit être un entier supérieur ou égal à 1.");
      return;
    }

    const parsedMinOrder =
      form.minOrderTtc.trim() === '' ? 0 : Number(form.minOrderTtc.replace(',', '.'));
    if (!Number.isFinite(parsedMinOrder) || parsedMinOrder < 0) {
      setFormError('Le minimum de commande TTC doit être un nombre positif ou nul.');
      return;
    }

    const validFromIso = dateInputToIso(form.validFrom, false);
    const expiresAtIso = dateInputToIso(form.expiresAt, true);
    if (
      validFromIso &&
      expiresAtIso &&
      new Date(expiresAtIso).getTime() <= new Date(validFromIso).getTime()
    ) {
      setFormError("La date d'expiration doit être postérieure à la date de début.");
      return;
    }

    setIsSubmitting(true);
    try {
      const token = await getCurrentAccessToken();
      if (!token) {
        setFormError('Session administrateur expirée. Veuillez vous reconnecter.');
        return;
      }

      const payload: CreateVoucherPayload = {
        voucherKind: form.voucherKind,
        discountType: form.discountType,
        vatRegime: form.vatRegime,
        ...(form.code.trim() ? { code: form.code.trim().toUpperCase() } : {}),
        ...(form.label.trim() ? { label: form.label.trim() } : {}),
        ...(form.discountType === 'percent'
          ? { discountValue: parsedValue }
          : { initialAmountTtc: parsedValue, discountValue: parsedValue }),
        maxUses: parsedMaxUses,
        minOrderTtc: parsedMinOrder,
        validFrom: validFromIso,
        expiresAt: expiresAtIso,
        ...(form.recipientName.trim() ? { recipientName: form.recipientName.trim() } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        isActive: true,
      };

      const response = await fetch('/api/admin/vouchers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => null)) as
        | { voucher?: VoucherRecord; error?: string }
        | null;

      if (!response.ok || !data?.voucher) {
        setFormError(data?.error || `Échec de la création du bon (HTTP ${response.status}).`);
        return;
      }

      const created = data.voucher;
      setForm(createInitialFormState());
      setShowCreateForm(false);
      setFeedbackBanner({
        type: 'success',
        message: `Bon créé avec succès : ${created.code}`,
        code: created.code,
      });
      await fetchVouchers(true);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? `Erreur réseau : ${err.message}` : 'Erreur réseau lors de la création.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (voucher: VoucherRecord) => {
    if (togglingId) return;
    setTogglingId(voucher.id);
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

      const body: UpdateVoucherPayload = { id: voucher.id, isActive: !voucher.isActive };
      const response = await fetch('/api/admin/vouchers', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      const data = (await response.json().catch(() => null)) as
        | { voucher?: VoucherRecord; error?: string }
        | null;

      if (!response.ok || !data?.voucher) {
        setFeedbackBanner({
          type: 'error',
          message: data?.error || `Impossible de modifier le statut (HTTP ${response.status}).`,
        });
        return;
      }

      setVouchers((prev) => prev.map((v) => (v.id === voucher.id ? data.voucher! : v)));
    } catch (err: unknown) {
      setFeedbackBanner({
        type: 'error',
        message:
          err instanceof Error ? `Erreur réseau : ${err.message}` : 'Erreur réseau lors de la mise à jour.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const startQuickEdit = (voucher: VoucherRecord) => {
    setEditError(null);
    setQuickEdit({
      id: voucher.id,
      expiresAt: isoToDateInput(voucher.expiresAt),
      maxUses: String(voucher.maxUses),
      notes: voucher.notes || '',
    });
  };

  const handleSaveQuickEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEdit || isSavingEdit) return;
    setEditError(null);

    const parsedMaxUses = Math.floor(Number(quickEdit.maxUses));
    if (!Number.isFinite(parsedMaxUses) || parsedMaxUses < 1) {
      setEditError("Le nombre d'utilisations max doit être un entier >= 1.");
      return;
    }

    setIsSavingEdit(true);
    try {
      const token = await getCurrentAccessToken();
      if (!token) {
        setEditError('Session administrateur expirée. Veuillez vous reconnecter.');
        return;
      }

      const body: UpdateVoucherPayload = {
        id: quickEdit.id,
        expiresAt: dateInputToIso(quickEdit.expiresAt, true),
        maxUses: parsedMaxUses,
        notes: quickEdit.notes.trim() || null,
      };

      const response = await fetch('/api/admin/vouchers', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      const data = (await response.json().catch(() => null)) as
        | { voucher?: VoucherRecord; error?: string }
        | null;

      if (!response.ok || !data?.voucher) {
        setEditError(data?.error || `Échec de la mise à jour (HTTP ${response.status}).`);
        return;
      }

      setVouchers((prev) => prev.map((v) => (v.id === quickEdit.id ? data.voucher! : v)));
      setQuickEdit(null);
      setFeedbackBanner({
        type: 'success',
        message: `Bon ${data.voucher.code} mis à jour.`,
      });
    } catch (err: unknown) {
      setEditError(
        err instanceof Error ? `Erreur réseau : ${err.message}` : 'Erreur réseau lors de la sauvegarde.'
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  const nowMs = Date.now();

  const stats = useMemo(() => {
    let activeCount = 0;
    let giftCeActiveCount = 0;
    let giftCeRemainingTtc = 0;
    let promoActiveCount = 0;
    let promoTotalCount = 0;
    let expiredOrExhaustedCount = 0;

    for (const v of vouchers) {
      const state = getVoucherState(v, nowMs);
      const isGiftOrCe = v.voucherKind === 'gift_voucher' || v.voucherKind === 'ce_voucher';
      const isPromo = v.voucherKind === 'promo_fixed' || v.voucherKind === 'promo_percent';

      if (state.isEffectivelyActive) {
        activeCount += 1;
        if (isGiftOrCe) {
          giftCeActiveCount += 1;
          giftCeRemainingTtc += Math.max(0, Number(v.remainingAmountTtc) || 0);
        }
        if (isPromo) promoActiveCount += 1;
      }

      if (isPromo) promoTotalCount += 1;
      if (!v.isActive || state.isExpired || state.isExhausted) {
        expiredOrExhaustedCount += 1;
      }
    }

    return {
      activeCount,
      giftCeActiveCount,
      giftCeRemainingTtc,
      promoActiveCount,
      promoTotalCount,
      expiredOrExhaustedCount,
    };
  }, [vouchers, nowMs]);

  const filteredVouchers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vouchers.filter((v) => {
      if (kindFilter !== 'all' && v.voucherKind !== kindFilter) return false;
      const state = getVoucherState(v, nowMs);
      if (statusFilter === 'active' && !state.isEffectivelyActive) return false;
      if (statusFilter === 'inactive' && state.isEffectivelyActive) return false;

      if (q) {
        const displayLabel = formatVoucherDisplayLabel(v).toLowerCase();
        const haystack = [
          v.code,
          v.label || '',
          displayLabel,
          v.recipientName || '',
          v.notes || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [vouchers, kindFilter, statusFilter, searchQuery, nowMs]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* En-tête */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
            <Ticket className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
            Bons Cadeaux, Bons CE & Codes Promo
          </h2>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Créez, suivez le solde TTC et pilotez la validité des bons cadeaux, bons CE et remises promotionnelles.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchVouchers(true)}
            disabled={refreshing || loading}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer hover:text-white disabled:opacity-50"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setShowCreateForm((prev) => !prev);
            }}
            className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer uppercase tracking-wider"
            style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: '0 0 16px var(--accent-glow)' }}
          >
            {showCreateForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {showCreateForm ? 'Fermer le formulaire' : 'Nouveau bon / promo'}
          </button>
        </div>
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
          <div className="flex items-center gap-2">
            {feedbackBanner.code && (
              <button
                type="button"
                onClick={() => void handleCopyCode(feedbackBanner.code!)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-bold cursor-pointer"
              >
                {copiedCode === feedbackBanner.code ? <><Check className="w-3.5 h-3.5" /> Copié</> : <><Copy className="w-3.5 h-3.5" /> Copier {feedbackBanner.code}</>}
              </button>
            )}
            <button type="button" onClick={() => setFeedbackBanner(null)} className="p-1 rounded hover:bg-white/10 cursor-pointer" aria-label="Fermer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Compteurs rapides */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            <span>Bons actifs</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black font-mono mt-1.5" style={{ color: 'var(--text-primary)' }}>{stats.activeCount}</div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>sur {vouchers.length} au total</div>
        </div>

        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            <span>Bons cadeaux / CE</span>
            <Gift className="w-4 h-4 text-fuchsia-400" />
          </div>
          <div className="text-2xl font-black font-mono mt-1.5" style={{ color: 'var(--text-primary)' }}>{formatEur(stats.giftCeRemainingTtc)}</div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            solde TTC restant ({stats.giftCeActiveCount} actif{stats.giftCeActiveCount > 1 ? 's' : ''})
          </div>
        </div>

        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            <span>Codes promo</span>
            <Percent className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black font-mono mt-1.5" style={{ color: 'var(--text-primary)' }}>{stats.promoActiveCount}</div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>actifs ({stats.promoTotalCount} créés)</div>
        </div>

        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            <span>Expirés / épuisés</span>
            <AlertCircle className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="text-2xl font-black font-mono mt-1.5" style={{ color: 'var(--text-primary)' }}>{stats.expiredOrExhaustedCount}</div>
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>inactifs, expirés ou soldés</div>
        </div>
      </div>
      {/* Formulaire de création repliable */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-5 sm:p-6 rounded-2xl border space-y-5"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
            <div>
              <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Créer un bon cadeau, bon CE ou code promo
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Laissez le code vide pour générer automatiquement <span className="font-mono">LQT-BON-XXXX</span>.
              </p>
            </div>
            <button type="button" onClick={() => setShowCreateForm(false)} className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-400 cursor-pointer" aria-label="Fermer">
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-xs text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Type de bon *</label>
              <select
                value={form.voucherKind}
                onChange={(e) => handleKindChange(e.target.value as VoucherKind)}
                className="w-full px-3 py-2 text-sm rounded-lg border"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                <option value="gift_voucher">Bon cadeau (montant TTC avec suivi de solde)</option>
                <option value="ce_voucher">Bon CE / Partenaire (montant TTC avec suivi de solde)</option>
                <option value="promo_fixed">Code promo montant fixe (€ TTC)</option>
                <option value="promo_percent">Code promo pourcentage (%)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Régime TVA *</label>
              <select
                value={form.vatRegime}
                onChange={(e) => setForm((prev) => ({ ...prev, vatRegime: e.target.value as VoucherVatRegime }))}
                className="w-full px-3 py-2 text-sm rounded-lg border"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                <option value="bum">BUM — Bon à usage multiple (TVA à l&apos;utilisation)</option>
                <option value="buu">BUU — Bon à usage unique (TVA à l&apos;émission)</option>
                <option value="commercial_discount">Remise commerciale (réduction base TTC)</option>
              </select>
            </div>

            <div
              className="md:col-span-2 p-3 rounded-xl border flex items-start gap-2.5 text-[11px] leading-relaxed"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
              <p>
                Les montants sont en <strong className="text-zinc-200">TTC</strong> (<span className="font-mono">HT = TTC / (1 + TVA/100)</span>). Le régime TVA (BUU / BUM / Remise commerciale) ainsi que la correspondance comptable Hiboutik NF525 sont à confirmer avec votre expert-comptable.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Code (optionnel)</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
                placeholder="Vide = auto-généré (LQT-BON-XXXX)"
                maxLength={40}
                className="w-full px-3 py-2 text-sm rounded-lg border font-mono uppercase"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Libellé commercial (optionnel)</label>
              <input
                type="text"
                value={form.label}
                onChange={(e) => setForm((prev) => ({ ...prev, label: e.target.value }))}
                placeholder="Ex: Bon cadeau Anniversaire, Offre CE..."
                maxLength={150}
                className="w-full px-3 py-2 text-sm rounded-lg border"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
                {form.discountType === 'percent' ? 'Pourcentage de remise (1 à 100 %) *' : 'Montant TTC (€) *'}
              </label>
              <input
                type="number"
                required
                min={form.discountType === 'percent' ? 1 : 0.01}
                max={form.discountType === 'percent' ? 100 : 10000}
                step="0.01"
                value={form.amountOrPercent}
                onChange={(e) => setForm((prev) => ({ ...prev, amountOrPercent: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border font-mono"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Utilisations max *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={100000}
                  step={1}
                  value={form.maxUses}
                  onChange={(e) => setForm((prev) => ({ ...prev, maxUses: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border font-mono"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Min. commande TTC (€)</label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step="0.01"
                  placeholder="0"
                  value={form.minOrderTtc}
                  onChange={(e) => setForm((prev) => ({ ...prev, minOrderTtc: e.target.value }))}
                  className="w-full px-3 py-2 text-sm rounded-lg border font-mono"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Date de début (optionnel)</label>
              <input
                type="date"
                value={form.validFrom}
                onChange={(e) => setForm((prev) => ({ ...prev, validFrom: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border font-mono"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Date d&apos;expiration (optionnel)</label>
              <input
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm((prev) => ({ ...prev, expiresAt: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border font-mono"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Nom du bénéficiaire (optionnel — bons cadeaux / CE)</label>
              <input
                type="text"
                value={form.recipientName}
                onChange={(e) => setForm((prev) => ({ ...prev, recipientName: e.target.value }))}
                placeholder="Ex: Famille Dupont, CSE Safran..."
                maxLength={150}
                className="w-full px-3 py-2 text-sm rounded-lg border"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Notes internes (optionnel)</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                placeholder="Référence Hiboutik, contexte commercial..."
                maxLength={1000}
                className="w-full px-3 py-2 text-sm rounded-lg border resize-none"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg border cursor-pointer hover:text-white disabled:opacity-50"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}
            >
              <Save className="w-4 h-4" />
              {isSubmitting ? 'Création en cours...' : 'Créer le bon'}
            </button>
          </div>
        </form>
      )}
      {/* Barre de recherche & filtres */}
      <div
        className="p-4 rounded-xl border space-y-3"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par code, libellé ou bénéficiaire..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border"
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
                { value: 'inactive', label: 'Inactifs / Expirés' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className="px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: statusFilter === opt.value ? 'var(--accent-primary)' : 'transparent',
                  color: statusFilter === opt.value ? 'var(--accent-contrast)' : 'var(--text-muted)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { value: 'all', label: 'Tous' },
              { value: 'gift_voucher', label: 'Bon cadeau' },
              { value: 'ce_voucher', label: 'Bon CE' },
              { value: 'promo_fixed', label: 'Promo €' },
              { value: 'promo_percent', label: 'Promo %' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setKindFilter(opt.value)}
              className="px-3 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer"
              style={{
                backgroundColor: kindFilter === opt.value ? 'rgba(239, 68, 68, 0.14)' : 'var(--bg-elevated)',
                borderColor: kindFilter === opt.value ? 'var(--accent-primary)' : 'var(--border-subtle)',
                color: kindFilter === opt.value ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Liste des bons */}
      {loading ? (
        <div className="p-10 rounded-2xl border text-center text-sm" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
          Chargement des bons et codes promo...
        </div>
      ) : loadError ? (
        <div className="p-6 rounded-2xl border border-red-500/40 bg-red-500/10 text-center space-y-3">
          <AlertCircle className="w-7 h-7 text-red-400 mx-auto" />
          <div className="text-sm font-semibold text-red-200">{loadError}</div>
          <button type="button" onClick={() => void fetchVouchers(false)} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-100 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Réessayer
          </button>
        </div>
      ) : filteredVouchers.length === 0 ? (
        <div className="p-10 rounded-2xl border border-dashed text-center space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <Tag className="w-8 h-8 mx-auto opacity-60" style={{ color: 'var(--accent-primary)' }} />
          <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            {vouchers.length === 0 ? 'Aucun bon cadeau ou code promo créé pour le moment' : 'Aucun bon ne correspond aux filtres sélectionnés'}
          </div>
          {vouchers.length === 0 && (
            <button type="button" onClick={() => setShowCreateForm(true)} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg cursor-pointer" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}>
              <Plus className="w-4 h-4" /> Créer le premier bon
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredVouchers.map((voucher) => {
            const state = getVoucherState(voucher, nowMs);
            const kindMeta = getKindMeta(voucher.voucherKind);
            const vatMeta = getVatRegimeMeta(voucher.vatRegime);
            const balanceTracked = isBalanceTrackedVoucher(voucher);
            const isEditing = quickEdit?.id === voucher.id;
            const balancePct =
              balanceTracked && voucher.initialAmountTtc > 0
                ? Math.max(0, Math.min(100, Math.round((voucher.remainingAmountTtc / voucher.initialAmountTtc) * 100)))
                : 0;

            return (
              <div
                key={voucher.id}
                className={`p-4 rounded-xl border transition-opacity ${state.isEffectivelyActive ? 'opacity-100' : 'opacity-70'}`}
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="font-mono font-bold text-sm px-2.5 py-1 rounded-lg border tracking-wider"
                        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                      >
                        {voucher.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(voucher.code)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer hover:text-white"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-subtle)',
                          color: copiedCode === voucher.code ? '#34d399' : 'var(--text-muted)',
                        }}
                        title="Copier le code"
                      >
                        {copiedCode === voucher.code ? <><Check className="w-3 h-3" /> Copié</> : <><Copy className="w-3 h-3" /> Copier</>}
                      </button>
                      <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded border ${kindMeta.className}`}>{kindMeta.label}</span>
                      <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded border ${vatMeta.className}`} title={vatMeta.title}>{vatMeta.label}</span>
                      {!voucher.isActive ? (
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-zinc-700/70 text-zinc-300">Désactivé</span>
                      ) : state.isExpired ? (
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-red-500/20 text-red-300">Expiré</span>
                      ) : state.isExhausted ? (
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">Épuisé</span>
                      ) : state.isScheduled ? (
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-sky-500/20 text-sky-300">À venir</span>
                      ) : (
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">Actif</span>
                      )}
                    </div>

                    <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {formatVoucherDisplayLabel(voucher)}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        Exp. : <strong className="text-zinc-300">{formatDateFr(voucher.expiresAt)}</strong>
                      </span>
                      <span>
                        Utilisations : <strong className="font-mono text-zinc-200">{voucher.usesCount} / {voucher.maxUses}</strong>
                      </span>
                      {voucher.minOrderTtc > 0 && (
                        <span>
                          Min. : <strong className="font-mono text-zinc-200">{formatEur(voucher.minOrderTtc)} TTC</strong>
                        </span>
                      )}
                      {voucher.recipientName && (
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3.5 h-3.5" />
                          {voucher.recipientName}
                        </span>
                      )}
                    </div>

                    {voucher.notes && (
                      <p className="text-xs italic" style={{ color: 'var(--text-muted)' }}>
                        Note : {voucher.notes}
                      </p>
                    )}
                  </div>

                  <div
                    className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 shrink-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="text-left lg:text-right">
                      {balanceTracked ? (
                        <div>
                          <div className="text-base font-black font-mono" style={{ color: 'var(--text-primary)' }}>
                            {formatEur(voucher.remainingAmountTtc)}{' '}
                            <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                              / {formatEur(voucher.initialAmountTtc)} TTC
                            </span>
                          </div>
                          <div className="w-32 h-1.5 rounded-full bg-zinc-800 overflow-hidden mt-1 lg:ml-auto">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ width: `${balancePct}%`, backgroundColor: balancePct > 0 ? 'var(--accent-primary)' : '#52525b' }}
                            />
                          </div>
                        </div>
                      ) : voucher.discountType === 'percent' ? (
                        <div className="text-lg font-black font-mono text-amber-400">-{voucher.discountValue} %</div>
                      ) : (
                        <div className="text-lg font-black font-mono text-emerald-400">
                          -{formatEur(voucher.discountValue)} <span className="text-[11px] font-semibold">TTC</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(voucher)}
                        disabled={togglingId === voucher.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                          voucher.isActive
                            ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                        }`}
                        title={voucher.isActive ? 'Désactiver ce bon' : 'Réactiver ce bon'}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {togglingId === voucher.id ? '...' : voucher.isActive ? 'Désactiver' : 'Activer'}
                      </button>

                      <button
                        type="button"
                        onClick={() => (isEditing ? setQuickEdit(null) : startQuickEdit(voucher))}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer hover:text-white"
                        style={{
                          backgroundColor: isEditing ? 'rgba(239, 68, 68, 0.15)' : 'var(--bg-elevated)',
                          borderColor: isEditing ? 'var(--accent-primary)' : 'var(--border-subtle)',
                          color: isEditing ? 'var(--text-primary)' : 'var(--text-muted)',
                        }}
                        title="Édition rapide"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        Éditer
                      </button>
                    </div>
                  </div>
                </div>
                {isEditing && quickEdit && (
                  <form
                    onSubmit={handleSaveQuickEdit}
                    className="mt-4 pt-4 border-t space-y-3"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    {editError && (
                      <div className="p-2.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-300">
                        {editError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
                          Expiration (vide = sans expiration)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            value={quickEdit.expiresAt}
                            onChange={(e) => setQuickEdit((prev) => (prev ? { ...prev, expiresAt: e.target.value } : null))}
                            className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border font-mono"
                            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                          />
                          {quickEdit.expiresAt && (
                            <button
                              type="button"
                              onClick={() => setQuickEdit((prev) => (prev ? { ...prev, expiresAt: '' } : null))}
                              className="p-1.5 rounded-lg border text-zinc-400 hover:text-white cursor-pointer"
                              style={{ borderColor: 'var(--border-subtle)' }}
                              title="Effacer la date"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
                          Utilisations max (utilisé : {voucher.usesCount})
                        </label>
                        <input
                          type="number"
                          required
                          min={1}
                          max={100000}
                          step={1}
                          value={quickEdit.maxUses}
                          onChange={(e) => setQuickEdit((prev) => (prev ? { ...prev, maxUses: e.target.value } : null))}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border font-mono"
                          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
                          Notes internes
                        </label>
                        <input
                          type="text"
                          value={quickEdit.notes}
                          onChange={(e) => setQuickEdit((prev) => (prev ? { ...prev, notes: e.target.value } : null))}
                          maxLength={1000}
                          placeholder="Notes internes..."
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border"
                          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setQuickEdit(null)}
                        disabled={isSavingEdit}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer hover:text-white"
                        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingEdit}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}
                      >
                        <Save className="w-3.5 h-3.5" />
                        {isSavingEdit ? 'Enregistrement...' : 'Enregistrer'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
