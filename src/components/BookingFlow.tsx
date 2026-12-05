/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Calendar, Clock, Users, CreditCard, CheckCircle2, ChevronRight,
  Shield, Sparkles, QrCode, Printer, RotateCcw, Cake, Crosshair, ArrowRight, Info, Lock, PhoneCall, Check,
  Tag, X, Loader2
} from 'lucide-react';
import type { LaserFormula, TimeSlot, CustomerDetails, BookingRecord, ArenaConfig, BookingOption, VoucherKind } from '../types';
import {
  laserStore, DEFAULT_FORMULAS, generateDailySlots, getTodayString, formatEuro,
  calculateFormulaCost, formatTableDuration, formatFormulaRestrictionSummary,
  checkFormulaDateEligibility, isSlotAllowedForFormula, getFormulaAvailableOptions,
  getDefaultOptionSelections, computeOptionLine, buildBookingItemsWithOptions
} from '../services/store';

export const BookingFlow: React.FC<{ onBookingCompleted?: (b: BookingRecord) => void; isAdmin?: boolean }> = ({ onBookingCompleted, isAdmin = false }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isFirstRenderRef = useRef<boolean>(true);
  const [step, setStep] = useState<number>(1);
  const [formulaFilter, setFormulaFilter] = useState<'all' | 'session' | 'birthday'>('all');
  const [selectedFormula, setSelectedFormula] = useState<LaserFormula>(() => laserStore.getFormulas()[1] || DEFAULT_FORMULAS[1]);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayString());
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
  const [playersCount, setPlayersCount] = useState<number>(4);
  const [childName, setChildName] = useState<string>('');
  const [childAge, setChildAge] = useState<number>(11);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, number>>({});
  const [customer, setCustomer] = useState<CustomerDetails>({ fullName: '', email: '', phone: '', notes: '', marketingOptIn: false, marketingOptInAt: null });
  const [marketingOptIn, setMarketingOptIn] = useState<boolean>(false);
  const [cgvAccepted, setCgvAccepted] = useState<boolean>(false);
  const [cgvError, setCgvError] = useState<string | null>(null);
  const [lookupCode, setLookupCode] = useState<string>('');
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Mode Administrateur : Paiement sur place
  const [isPayOnSite, setIsPayOnSite] = useState<boolean>(false);

  // Payment State
  const [isProcessingPayment, setIsProcessingPayment] = useState<boolean>(false);
  const [submittingMode, setSubmittingMode] = useState<'deposit' | 'full' | 'voucher' | 'onsite' | null>(null);
  const submitPaymentModeRef = useRef<'deposit' | 'full' | 'voucher' | 'onsite'>('full');
  const isSubmittingRef = useRef<boolean>(false);
  const processedStripeSessionRef = useRef<string | null>(null);
  const [completedBooking, setCompletedBooking] = useState<BookingRecord | null>(null);

  // Bon cadeau / Code promo
  const [voucherInput, setVoucherInput] = useState<string>('');
  const [appliedVoucher, setAppliedVoucher] = useState<{
    code: string;
    label?: string;
    voucherKind?: VoucherKind;
    appliedAmountTtc: number;
    finalTotalTtc: number;
    message: string;
  } | null>(null);
  const [voucherLoading, setVoucherLoading] = useState<boolean>(false);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const appliedVoucherCodeRef = useRef<string | null>(null);

  // Store state
  const [arenaConfig, setArenaConfig] = useState<ArenaConfig>(laserStore.getArenaConfig());
  const [bookings, setBookings] = useState<BookingRecord[]>(laserStore.getBookings());
  const [blockedDates, setBlockedDates] = useState<string[]>(laserStore.getBlockedDates());
  const [blockedSlotsForDate, setBlockedSlotsForDate] = useState<string[]>(laserStore.getBlockedSlotsForDate(selectedDate));
  const [formulas, setFormulas] = useState<LaserFormula[]>(laserStore.getFormulas());
  const [allOptions, setAllOptions] = useState<BookingOption[]>(laserStore.getOptions());
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Correctif UX de scroll/centrage à chaque changement d'étape
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [step]);

  useEffect(() => {
    const unsub = laserStore.subscribe(() => {
      setArenaConfig(laserStore.getArenaConfig());
      setBookings(laserStore.getBookings());
      setBlockedDates(laserStore.getBlockedDates());
      setBlockedSlotsForDate(laserStore.getBlockedSlotsForDate(selectedDate));
      const latestFormulas = laserStore.getFormulas();
      setFormulas(latestFormulas);
      setAllOptions(laserStore.getOptions());
      setSelectedFormula((prev) => latestFormulas.find((f) => f.id === prev.id) || prev);
    });

    // Charge le catalogue Stripe et les réservations Supabase au montage du tunnel
    laserStore.refreshFormulasFromStripe();
    laserStore.refreshBookingsFromSupabase();

    // Vérifie le retour depuis Stripe Checkout
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const checkoutState = params.get('checkout');
      const sessionId = params.get('session_id');

      if (checkoutState === 'success' && sessionId && processedStripeSessionRef.current !== sessionId) {
        processedStripeSessionRef.current = sessionId;
        setIsProcessingPayment(true);
        fetch(`/api/checkout?session_id=${encodeURIComponent(sessionId)}`)
          .then((res) => res.json())
          .then((data) => {
            if (data.paid && data.metadata) {
              const currentFormulas = laserStore.getFormulas();
              const matchedFormula =
                currentFormulas.find((f) => f.id === data.metadata.formulaId) || DEFAULT_FORMULAS[1];

              const newBooking = laserStore.addBooking({
                formula: matchedFormula,
                date: data.metadata.date,
                timeSlot: data.metadata.timeSlot,
                playersCount: parseInt(data.metadata.playersCount || '1', 10),
                customer: {
                  fullName: data.metadata.customerName || 'Client Stripe',
                  email: data.customerEmail || '',
                  phone: data.metadata.customerPhone || '',
                  notes: data.metadata.customerNotes || undefined,
                  childName: data.metadata.childName || undefined,
                  childAge: data.metadata.childAge ? parseInt(data.metadata.childAge, 10) : undefined,
                },
                addons: [],
                totalAmount: data.amountTotal,
                depositAmount: 0,
                paidAmount: data.amountTotal,
                paymentStatus: 'paid',
                source: 'online',
                cardBrand: data.cardBrand,
                last4: data.last4,
                stripePaymentId: data.stripePaymentId,
              });

              setCompletedBooking(newBooking);
              setStep(5);
              if (onBookingCompleted) onBookingCompleted(newBooking);
              window.history.replaceState({}, '', window.location.pathname);
            } else {
              setPaymentError('Le paiement Stripe n’a pas pu être confirmé.');
            }
          })
          .catch(() => {
            setPaymentError('Impossible de vérifier la session de paiement Stripe.');
          })
          .finally(() => {
            setIsProcessingPayment(false);
          });
      } else if (checkoutState === 'cancelled') {
        setPaymentError('Le paiement a été annulé. Vous pouvez réessayer à tout moment.');
        window.history.replaceState({}, '', window.location.pathname);
      }
    }

    return unsub;
  }, []);

  useEffect(() => {
    setBlockedSlotsForDate(laserStore.getBlockedSlotsForDate(selectedDate));
  }, [selectedDate]);

  useEffect(() => {
    if (playersCount < selectedFormula.minPlayers) {
      setPlayersCount(selectedFormula.minPlayers);
    }
  }, [selectedFormula, playersCount]);

  const allDailySlots: TimeSlot[] = generateDailySlots(
    selectedDate,
    arenaConfig,
    bookings,
    blockedSlotsForDate,
    blockedDates.includes(selectedDate)
  );

  const selectedDateEligibility = checkFormulaDateEligibility(selectedFormula, selectedDate);
  const availableSlots: TimeSlot[] = allDailySlots.filter((slot) =>
    isSlotAllowedForFormula(selectedFormula, slot)
  );

  const nextDays = Array.from({ length: 31 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${day}`;
    const weekday = d.toLocaleDateString('fr-FR', { weekday: 'short' });
    const dayNum = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    return { dateStr, weekday, dayNum, isToday: i === 0 };
  });

  useEffect(() => {
    if (selectedSlot && !availableSlots.some((s) => s.id === selectedSlot.id)) {
      setSelectedSlot(null);
    }
  }, [selectedDate, selectedFormula]);

  const formulaOptions = useMemo(
    () => getFormulaAvailableOptions(selectedFormula, allOptions),
    [selectedFormula, allOptions]
  );

  useEffect(() => {
    setSelectedOptions(getDefaultOptionSelections(formulaOptions));
  }, [selectedFormula.id]);

  const baseCost = calculateFormulaCost(selectedFormula, playersCount);
  const { items: bookingItemsPayload, addons: addonsPayload, optionsTotal } = useMemo(
    () => buildBookingItemsWithOptions(selectedFormula, playersCount, formulaOptions, selectedOptions),
    [selectedFormula, playersCount, formulaOptions, selectedOptions]
  );
  const grossTotalTtc = Math.round((baseCost + optionsTotal) * 100) / 100;
  const voucherDiscountTtc = appliedVoucher
    ? Math.round(Math.min(grossTotalTtc, Math.max(0, appliedVoucher.appliedAmountTtc)) * 100) / 100
    : 0;
  const finalTotalTtc = appliedVoucher
    ? Math.round(Math.max(0, appliedVoucher.finalTotalTtc) * 100) / 100
    : grossTotalTtc;
  const isFullyCoveredByVoucher = Boolean(appliedVoucher) && finalTotalTtc === 0;
  const depositAmountTtc =
    finalTotalTtc > 0 ? Math.round(finalTotalTtc * 0.3 * 100) / 100 : 0;
  const canOfferDeposit =
    finalTotalTtc > 0 && depositAmountTtc >= 0.5 && depositAmountTtc < finalTotalTtc;

  useEffect(() => {
    appliedVoucherCodeRef.current = appliedVoucher?.code ?? null;
  }, [appliedVoucher]);

  // Sécurité de recalcul : re-valider automatiquement le bon si le total brut TTC change
  useEffect(() => {
    const activeCode = appliedVoucherCodeRef.current;
    if (!activeCode) return;

    let cancelled = false;
    setVoucherLoading(true);
    fetch('/api/public/vouchers/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: activeCode, orderTotalTtc: grossTotalTtc }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          valid?: boolean;
          code?: string;
          label?: string;
          voucherKind?: VoucherKind;
          appliedAmountTtc?: number;
          finalTotalTtc?: number;
          message?: string;
          error?: string;
        } | null;
        if (cancelled) return;
        if (!res.ok || !data?.valid) {
          setAppliedVoucher(null);
          setVoucherError(
            data?.message || data?.error || 'Ce bon n’est plus applicable suite à la modification du panier.'
          );
          return;
        }
        setAppliedVoucher({
          code: data.code || activeCode,
          label: data.label,
          voucherKind: data.voucherKind,
          appliedAmountTtc: Number(data.appliedAmountTtc) || 0,
          finalTotalTtc: Number(data.finalTotalTtc) || 0,
          message: data.message || 'Bon appliqué.',
        });
        setVoucherError(null);
      })
      .catch(() => {
        if (!cancelled) {
          setAppliedVoucher(null);
          setVoucherError('Impossible de re-vérifier le bon après modification du montant.');
        }
      })
      .finally(() => {
        if (!cancelled) setVoucherLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [grossTotalTtc]);

  const handleApplyVoucher = async () => {
    const cleaned = voucherInput.trim().toUpperCase();
    if (!cleaned) {
      setVoucherError('Veuillez saisir un code promo ou un bon cadeau.');
      return;
    }
    setVoucherLoading(true);
    setVoucherError(null);
    setPaymentError(null);
    try {
      const response = await fetch('/api/public/vouchers/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleaned, orderTotalTtc: grossTotalTtc }),
      });
      const data = (await response.json().catch(() => null)) as {
        valid?: boolean;
        code?: string;
        label?: string;
        voucherKind?: VoucherKind;
        appliedAmountTtc?: number;
        finalTotalTtc?: number;
        message?: string;
        error?: string;
      } | null;

      if (!response.ok) {
        setAppliedVoucher(null);
        setVoucherError(data?.error || 'Impossible de valider ce code.');
        return;
      }
      if (!data?.valid) {
        setAppliedVoucher(null);
        setVoucherError(data?.message || 'Code invalide ou expiré.');
        return;
      }

      setAppliedVoucher({
        code: data.code || cleaned,
        label: data.label,
        voucherKind: data.voucherKind,
        appliedAmountTtc: Number(data.appliedAmountTtc) || 0,
        finalTotalTtc: Number(data.finalTotalTtc) || 0,
        message: data.message || 'Bon appliqué.',
      });
      setVoucherInput(data.code || cleaned);
      setVoucherError(null);
    } catch {
      setAppliedVoucher(null);
      setVoucherError('Erreur réseau lors de la vérification du code.');
    } finally {
      setVoucherLoading(false);
    }
  };

  const handleRemoveVoucher = () => {
    setAppliedVoucher(null);
    setVoucherInput('');
    setVoucherError(null);
    setPaymentError(null);
  };

  const handleToggleOption = (option: BookingOption) => {
    setSelectedOptions((prev) => {
      const current = prev[option.id] || 0;
      return { ...prev, [option.id]: current > 0 ? 0 : 1 };
    });
  };

  const handleOptionQty = (option: BookingOption, delta: number) => {
    const maxQty = option.allowQuantity ? Math.max(1, option.maxQuantity ?? 5) : 1;
    setSelectedOptions((prev) => {
      const current = prev[option.id] || 0;
      const next = Math.max(0, Math.min(maxQty, current + delta));
      return { ...prev, [option.id]: next };
    });
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot || isSubmittingRef.current || isProcessingPayment) return;

    if (!isAdmin && !cgvAccepted) {
      const msg =
        'Veuillez accepter les Conditions Générales de Vente et reconnaître la renonciation au droit de rétractation (art. L221-28, 12° du Code de la consommation) avant de confirmer votre réservation.';
      setCgvError(msg);
      setPaymentError(msg);
      return;
    }

    const mode = isAdmin && isPayOnSite
      ? 'onsite'
      : isFullyCoveredByVoucher
      ? 'voucher'
      : submitPaymentModeRef.current === 'deposit' && canOfferDeposit
      ? 'deposit'
      : 'full';

    isSubmittingRef.current = true;
    setSubmittingMode(mode);
    setCgvError(null);
    setPaymentError(null);
    setIsProcessingPayment(true);

    const customerPayload: CustomerDetails = {
      ...customer,
      childName: selectedFormula.includesTable ? childName : undefined,
      childAge: selectedFormula.includesTable ? childAge : undefined,
      marketingOptIn,
      marketingOptInAt: marketingOptIn ? new Date().toISOString() : null,
    };

    // Mode Admin : réservation téléphonique avec paiement sur place
    if (mode === 'onsite') {
      const newBooking = laserStore.addBooking({
        formula: selectedFormula,
        date: selectedDate,
        timeSlot: selectedSlot.startTime,
        playersCount,
        customer: customerPayload,
        addons: addonsPayload,
        items: bookingItemsPayload,
        totalAmount: finalTotalTtc,
        depositAmount: 0,
        paidAmount: 0,
        voucherCode: appliedVoucher?.code || null,
        paymentStatus: 'unpaid',
        source: 'phone',
        cardBrand: 'Sur place',
        last4: '---',
      });

      setCompletedBooking(newBooking);
      setIsProcessingPayment(false);
      setSubmittingMode(null);
      isSubmittingRef.current = false;
      setStep(5);
      if (onBookingCompleted) onBookingCompleted(newBooking);
      return;
    }

    // Création serveur atomique via POST /api/public/booking (recalcul bon anti-fraude)
    try {
      const serverResult = await laserStore.createBookingOnServer({
        formula: selectedFormula,
        date: selectedDate,
        timeSlot: selectedSlot.startTime,
        playersCount,
        customer: customerPayload,
        addons: addonsPayload,
        items: bookingItemsPayload,
        totalAmount: grossTotalTtc,
        depositAmount: canOfferDeposit ? depositAmountTtc : 0,
        paidAmount: 0,
        voucherCode: appliedVoucher?.code || null,
        paymentStatus: 'pending_payment',
        source: 'online',
        cardBrand: isFullyCoveredByVoucher ? 'Bon cadeau' : 'Carte',
        last4: '---',
      });

      if (!serverResult.ok || !serverResult.bookingCode || !serverResult.booking) {
        throw new Error(
          serverResult.error || 'Impossible d’enregistrer la réservation côté serveur.'
        );
      }

      // Cas 100 % couvert par le bon : pas d'appel Stripe, redirection vers le portail réservation
      if (serverResult.fullyCoveredByVoucher) {
        if (onBookingCompleted) onBookingCompleted(serverResult.booking);
        window.location.href = `/reservation/${encodeURIComponent(serverResult.bookingCode)}`;
        return;
      }

      // Paiement en ligne via Stripe Checkout (acompte ou paiement intégral)
      const checkoutPaymentMode: 'deposit' | 'full' = mode === 'deposit' ? 'deposit' : 'full';
      const response = await fetch('/api/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingCode: serverResult.bookingCode,
          paymentMode: checkoutPaymentMode,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        url?: string;
        error?: string;
      } | null;
      if (!response.ok || !data?.url) {
        throw new Error(data?.error || 'Impossible d’initialiser la session Stripe Checkout.');
      }

      window.location.href = data.url;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erreur de connexion au serveur.';
      setPaymentError(message);
      setIsProcessingPayment(false);
      setSubmittingMode(null);
      isSubmittingRef.current = false;
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedSlot(null);
    setCompletedBooking(null);
    setCustomer({ fullName: '', email: '', phone: '', notes: '', marketingOptIn: false, marketingOptInAt: null });
    setMarketingOptIn(false);
    setCgvAccepted(false);
    setCgvError(null);
    setPaymentError(null);
    setIsPayOnSite(false);
    setVoucherInput('');
    setAppliedVoucher(null);
    setVoucherError(null);
    setVoucherLoading(false);
    setSubmittingMode(null);
  };

  const handleQuickLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupCode.trim().toUpperCase();
    if (!cleaned) {
      setLookupError('Veuillez saisir votre code (ex: LQT-4829).');
      return;
    }
    setLookupError(null);
    window.location.href = `/reservation/${encodeURIComponent(cleaned)}`;
  };

  return (
    <div ref={containerRef} className="space-y-8 max-w-5xl mx-auto scroll-mt-20">
      {/* Stepper Header */}
      {step < 5 && (
        <div className="flex items-center justify-between pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg" style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--accent-primary)' }}>
              <Crosshair className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {isAdmin ? 'Saisie de Réservation (Équipe)' : 'Réservation de Session'}
              </h1>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Choisissez votre formule, votre créneau horaire et vos options en direct</p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs font-medium">
            <span style={{ color: step >= 1 ? 'var(--accent-primary)' : 'var(--text-muted)' }}>1. Formule</span>
            <ChevronRight className="w-3.5 h-3.5 text-muted opacity-40" />
            <span style={{ color: step >= 2 ? 'var(--accent-primary)' : 'var(--text-muted)' }}>2. Créneau</span>
            <ChevronRight className="w-3.5 h-3.5 text-muted opacity-40" />
            <span style={{ color: step >= 3 ? 'var(--accent-primary)' : 'var(--text-muted)' }}>3. Joueurs</span>
            <ChevronRight className="w-3.5 h-3.5 text-muted opacity-40" />
            <span style={{ color: step >= 4 ? 'var(--accent-primary)' : 'var(--text-muted)' }}>4. Validation</span>
          </div>
        </div>
      )}

      {/* Encart discret : Déjà réservé par téléphone ? */}
      {step === 1 && !isAdmin && (
        <form
          onSubmit={handleQuickLookup}
          className="p-3.5 sm:p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <PhoneCall className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <div className="min-w-0">
              <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                Déjà réservé par téléphone ?
              </div>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Accédez à votre portail client pour régler votre acompte ou déplacer votre créneau.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              placeholder="Code LQT-XXXX"
              value={lookupCode}
              onChange={(e) => {
                setLookupCode(e.target.value);
                if (lookupError) setLookupError(null);
              }}
              className="w-36 sm:w-40 px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded-lg border"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              aria-label="Code de réservation"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 text-xs font-bold rounded-lg border cursor-pointer transition-colors whitespace-nowrap"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-focus)', color: 'var(--text-primary)' }}
            >
              Ouvrir
            </button>
          </div>
          {lookupError && (
            <div className="text-[11px] text-red-400 sm:hidden">{lookupError}</div>
          )}
        </form>
      )}

      {/* ÉTAPE 1 : Formule */}
      {step === 1 && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Étape 1 : Sélectionnez la Formule</h2>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
              <button onClick={() => setFormulaFilter('all')} className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${formulaFilter === 'all' ? 'shadow-sm' : ''}`} style={{ backgroundColor: formulaFilter === 'all' ? 'var(--accent-primary)' : 'transparent', color: formulaFilter === 'all' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Toutes</button>
              <button onClick={() => setFormulaFilter('session')} className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${formulaFilter === 'session' ? 'shadow-sm' : ''}`} style={{ backgroundColor: formulaFilter === 'session' ? 'var(--accent-primary)' : 'transparent', color: formulaFilter === 'session' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Sessions Simples</button>
              <button onClick={() => setFormulaFilter('birthday')} className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${formulaFilter === 'birthday' ? 'shadow-sm' : ''}`} style={{ backgroundColor: formulaFilter === 'birthday' ? 'var(--accent-primary)' : 'transparent', color: formulaFilter === 'birthday' ? 'var(--accent-contrast)' : 'var(--text-muted)' }}>Les Packs</button>
            </div>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {formulas.filter(f => f.isActive !== false).filter((f) => formulaFilter === 'all' || f.type === formulaFilter).map((formula) => {
              const isSelected = selectedFormula.id === formula.id;
              const totalGameMinutes = formula.gamesCount * arenaConfig.gameDurationMinutes;
              return (
                <div 
                  key={formula.id} 
                  onClick={() => {
                    setSelectedFormula(formula);
                    const currentCheck = checkFormulaDateEligibility(formula, selectedDate);
                    if (!currentCheck.allowed || blockedDates.includes(selectedDate)) {
                      const firstValid = nextDays.find(
                        (d) => !blockedDates.includes(d.dateStr) && checkFormulaDateEligibility(formula, d.dateStr).allowed
                      );
                      if (firstValid) {
                        setSelectedDate(firstValid.dateStr);
                      }
                    }
                    setSelectedSlot(null);
                    setStep(2);
                  }} 
                  className="p-5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between group" 
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: isSelected ? 'var(--border-focus)' : 'var(--border-subtle)', boxShadow: isSelected ? '0 0 18px var(--accent-glow)' : 'none' }}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-extrabold text-base" style={{ color: 'var(--text-primary)' }}>{formula.name}</h3>
                          {formula.includesTable && <span className="flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ backgroundColor: 'rgba(239, 68, 68, 0.15)', color: 'var(--accent-primary)' }}><Cake className="w-3 h-3" />Table incluse</span>}
                        </div>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{formula.tagline}</p>
                        {formatFormulaRestrictionSummary(formula, true) && (
                          <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{formatFormulaRestrictionSummary(formula, true)}</span>
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-lg font-black font-mono tracking-tight" style={{ color: 'var(--text-primary)' }}>
                          {formula.pricingType === 'flat_pack'
                            ? `Forfait ${formatEuro(formula.pricePerPlayer)}`
                            : formatEuro(formula.pricePerPlayer)}
                        </div>
                        <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {formula.pricingType === 'flat_pack'
                            ? `jusqu'à ${formula.includedPlayers ?? formula.minPlayers} joueurs`
                            : 'par joueur'}
                        </div>
                        {formula.pricingType === 'flat_pack' && (formula.extraPlayerPrice ?? 0) > 0 && (
                          <div className="text-[10px] font-semibold mt-0.5" style={{ color: 'var(--accent-primary)' }}>
                            +{formatEuro(formula.extraPlayerPrice ?? 0)} / joueur supp.
                          </div>
                        )}
                      </div>
                    </div>
                    <p className="text-xs mb-4 line-clamp-2" style={{ color: 'var(--text-muted)' }}>{formula.description}</p>
                    <div className="space-y-1.5 pt-3 border-t text-xs mb-4" style={{ borderColor: 'var(--border-subtle)' }}>
                      <div className="flex items-center gap-2" style={{ color: 'var(--text-primary)' }}><Clock className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} /><span>{formula.gamesCount} parties ({totalGameMinutes} min)</span></div>
                      {formula.includesTable && <div className="flex items-center gap-2" style={{ color: 'var(--text-primary)' }}><Users className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} /><span>Table privatisée ({formatTableDuration(formula.tableDurationMinutes)}) · Min. {formula.minPlayers} joueurs</span></div>}
                      {formula.perks.slice(1, 3).map((perk, idx) => <div key={idx} className="flex items-center gap-2" style={{ color: 'var(--text-muted)' }}><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /><span>{perk}</span></div>)}
                    </div>
                  </div>
                  <button className="w-full py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer uppercase tracking-wider flex items-center justify-center gap-2" style={{ backgroundColor: isSelected ? 'var(--accent-primary)' : 'var(--bg-elevated)', color: isSelected ? 'var(--accent-contrast)' : 'var(--text-primary)', border: isSelected ? 'none' : '1px solid var(--border-subtle)' }}>
                    {isSelected ? 'Formule Sélectionnée' : 'Choisir cette formule'}<ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ÉTAPE 2 : Créneaux */}
      {step === 2 && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Étape 2 : Date & Créneau Horaire</h2>
            </div>
            <button onClick={() => setStep(1)} className="text-xs underline cursor-pointer" style={{ color: 'var(--text-muted)' }}>Changer de formule</button>
          </div>

          {formatFormulaRestrictionSummary(selectedFormula, true) && (
            <div className="p-3.5 rounded-xl border flex items-center gap-2.5 text-xs bg-amber-500/10 border-amber-500/30 text-amber-300">
              <Clock className="w-4 h-4 shrink-0 text-amber-400" />
              <div>
                <strong>Conditions de la formule « {selectedFormula.name} » :</strong> {formatFormulaRestrictionSummary(selectedFormula, true)}
              </div>
            </div>
          )}

          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
            {nextDays.map((day) => {
              const isSelected = selectedDate === day.dateStr;
              const isBlocked = blockedDates.includes(day.dateStr);
              const dateEligibility = checkFormulaDateEligibility(selectedFormula, day.dateStr);
              const isIneligible = !dateEligibility.allowed;
              const isDisabled = (isBlocked || isIneligible) && !isAdmin;

              return (
                <button
                  key={day.dateStr}
                  disabled={isDisabled}
                  onClick={() => {
                    setSelectedDate(day.dateStr);
                    setSelectedSlot(null);
                  }}
                  title={isIneligible ? dateEligibility.reason : undefined}
                  className="p-3 rounded-xl border text-center transition-all relative flex flex-col items-center justify-center"
                  style={{
                    backgroundColor: isSelected
                      ? 'var(--bg-elevated)'
                      : isBlocked || isIneligible
                      ? 'rgba(239, 68, 68, 0.05)'
                      : 'var(--bg-surface)',
                    borderColor: isSelected
                      ? 'var(--border-focus)'
                      : isBlocked || isIneligible
                      ? 'rgba(239, 68, 68, 0.2)'
                      : 'var(--border-subtle)',
                    boxShadow: isSelected ? '0 0 12px var(--accent-glow)' : 'none',
                    opacity: isDisabled ? 0.45 : 1,
                    cursor: isDisabled ? 'not-allowed' : 'pointer',
                  }}
                >
                  <div className="text-[11px] uppercase tracking-wider mb-0.5" style={{ color: isSelected ? 'var(--accent-primary)' : 'var(--text-muted)' }}>{day.weekday}</div>
                  <div className="text-sm font-bold font-mono" style={{ color: 'var(--text-primary)' }}>{day.dayNum}</div>
                  {isBlocked ? (
                    <div className="text-[9px] mt-1 font-semibold text-red-500 flex items-center gap-1"><Lock className="w-2.5 h-2.5" /> FERMÉ</div>
                  ) : isIneligible ? (
                    <div className="text-[9px] mt-1 font-semibold text-amber-400">Hors offre</div>
                  ) : day.isToday && (
                    <div className="text-[9px] mt-1 font-semibold text-emerald-400">Aujourd'hui</div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>Créneaux disponibles le {selectedDate} :</span>
              <span>Jauge maximale : {arenaConfig.maxVests} vestes</span>
            </div>

            {blockedDates.includes(selectedDate) && !isAdmin ? (
              <div className="p-8 text-center rounded-xl border border-red-900/30 bg-red-950/10 text-red-400 text-sm font-semibold">
                <Lock className="w-6 h-6 mx-auto mb-2 text-red-500" />
                Ce jour est fermé à la réservation.
              </div>
            ) : !selectedDateEligibility.allowed && !isAdmin ? (
              <div className="p-8 text-center rounded-xl border border-amber-500/30 bg-amber-950/10 text-amber-300 text-sm font-semibold space-y-1">
                <Clock className="w-6 h-6 mx-auto mb-2 text-amber-400" />
                <div>{selectedDateEligibility.reason}</div>
                <div className="text-xs font-normal text-amber-400/80">Veuillez sélectionner l'un des jours autorisés dans le calendrier ci-dessus.</div>
              </div>
            ) : availableSlots.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-zinc-800 bg-zinc-950/40 text-zinc-400 text-sm font-semibold">
                Aucun créneau horaire ne correspond à la plage autorisée pour cette formule ce jour-là.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {availableSlots.map((slot) => {
                  const isSelected = selectedSlot?.id === slot.id;
                  const isClosed = slot.status === 'closed';
                  const isFull = slot.bookedVests >= slot.maxVests;
                  const tablesAvailable = slot.totalBirthdayTables - slot.bookedBirthdayTables;
                  const birthdayBlocked = selectedFormula.includesTable && tablesAvailable <= 0;
                  const disabled = (isClosed || isFull || birthdayBlocked) && !isAdmin; // Admin peut forcer le créneau

                  let badgeLabel = `${slot.maxVests - slot.bookedVests} vestes`;
                  if (isClosed) badgeLabel = 'Fermé / Bloqué';
                  else if (isFull || birthdayBlocked) badgeLabel = 'Complet';

                  return (
                    <button key={slot.id} disabled={disabled} onClick={() => setSelectedSlot(slot)} className="p-3.5 rounded-xl border text-center transition-all cursor-pointer relative" style={{ backgroundColor: isSelected ? 'var(--bg-elevated)' : 'var(--bg-surface)', borderColor: isSelected ? 'var(--border-focus)' : 'var(--border-subtle)', boxShadow: isSelected ? '0 0 15px var(--accent-glow)' : 'none', opacity: disabled ? 0.4 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}>
                      <div className="text-lg font-bold font-mono tracking-tight mb-0.5" style={{ color: isSelected ? 'var(--accent-primary)' : 'var(--text-primary)' }}>{slot.startTime}</div>
                      <div className="text-[11px] font-mono mb-2" style={{ color: 'var(--text-muted)' }}>Fin : {slot.endTime}</div>
                      <div className="text-[10px] font-semibold px-2 py-0.5 rounded-full inline-block" style={{ backgroundColor: (isClosed || isFull || birthdayBlocked) ? 'rgba(239, 68, 68, 0.15)' : 'rgba(34, 197, 94, 0.15)', color: (isClosed || isFull || birthdayBlocked) ? '#f87171' : '#4ade80' }}>
                        {badgeLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <button onClick={() => setStep(1)} className="px-4 py-2.5 text-xs font-semibold rounded-xl border cursor-pointer" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>Retour</button>
            <button disabled={!selectedSlot} onClick={() => setStep(3)} className="flex items-center gap-2 px-6 py-3 text-xs font-bold rounded-xl transition-all cursor-pointer uppercase tracking-wider" style={{ backgroundColor: selectedSlot ? 'var(--accent-primary)' : 'var(--bg-elevated)', color: selectedSlot ? 'var(--accent-contrast)' : 'var(--text-muted)', boxShadow: selectedSlot ? '0 0 20px var(--accent-glow)' : 'none', cursor: selectedSlot ? 'pointer' : 'not-allowed' }}>
              Étape Suivante : Participants <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ÉTAPE 3 : Joueurs & Options */}
      {step === 3 && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div><h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Étape 3 : Participants</h2></div>
            <button onClick={() => setStep(2)} className="text-xs underline cursor-pointer" style={{ color: 'var(--text-muted)' }}>Changer d'horaire ({selectedSlot?.startTime})</button>
          </div>
          <div className="p-5 rounded-2xl border space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Nombre de Joueurs</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {selectedFormula.pricingType === 'flat_pack'
                    ? `Forfait ${formatEuro(selectedFormula.pricePerPlayer)} (jusqu'à ${selectedFormula.includedPlayers ?? selectedFormula.minPlayers} joueurs) · +${formatEuro(selectedFormula.extraPlayerPrice ?? 0)}/joueur supp.`
                    : `Tarif : ${formatEuro(selectedFormula.pricePerPlayer)} / pers.`}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button onClick={() => setPlayersCount(Math.max(selectedFormula.minPlayers, playersCount - 1))} className="w-9 h-9 rounded-xl border flex items-center justify-center font-bold text-base cursor-pointer" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>-</button>
                <span className="text-xl font-bold font-mono w-8 text-center" style={{ color: 'var(--text-primary)' }}>{playersCount}</span>
                <button onClick={() => setPlayersCount(Math.min(arenaConfig.maxVests, playersCount + 1))} className="w-9 h-9 rounded-xl border flex items-center justify-center font-bold text-base cursor-pointer" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>+</button>
              </div>
            </div>
            {selectedFormula.includesTable && (
              <div className="pt-4 border-t grid grid-cols-1 sm:grid-cols-2 gap-4" style={{ borderColor: 'var(--border-subtle)' }}>
                <div><label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Prénom de l'Enfant</label><input type="text" value={childName} onChange={(e) => setChildName(e.target.value)} className="w-full px-3 py-2 text-xs rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} /></div>
                <div><label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Âge célébré</label><input type="number" min="6" max="18" value={childAge} onChange={(e) => setChildAge(Number(e.target.value))} className="w-full px-3 py-2 text-xs rounded-lg border font-mono" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} /></div>
              </div>
            )}
          </div>
          {formulaOptions.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                  <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} /> Options disponibles
                </h3>
                {optionsTotal > 0 && <span className="text-xs font-mono font-bold" style={{ color: 'var(--accent-primary)' }}>+{formatEuro(optionsTotal)}</span>}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {formulaOptions.map((option) => {
                  const qty = selectedOptions[option.id] || 0;
                  const isChecked = qty > 0;
                  const maxQty = option.allowQuantity ? Math.max(1, option.maxQuantity ?? 5) : 1;
                  const { effectiveQuantity, lineTotalTtc } = computeOptionLine(option, qty, playersCount);
                  return (
                    <div
                      key={option.id}
                      onClick={!option.allowQuantity ? () => handleToggleOption(option) : undefined}
                      className={`p-4 rounded-xl border flex flex-col justify-between gap-3 transition-all ${!option.allowQuantity ? 'cursor-pointer' : ''}`}
                      style={{ backgroundColor: isChecked ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-surface)', borderColor: isChecked ? 'var(--accent-primary)' : 'var(--border-subtle)' }}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <span className="font-bold text-xs leading-snug" style={{ color: 'var(--text-primary)' }}>{option.name}</span>
                          {option.priceTtc === 0 ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-400 shrink-0">Inclus</span>
                          ) : (
                            <span className="font-mono font-bold text-xs shrink-0" style={{ color: 'var(--accent-primary)' }}>
                              +{formatEuro(option.priceTtc)}{option.pricingMode === 'per_player' ? '/j.' : ''}
                            </span>
                          )}
                        </div>
                        {option.description && <p className="text-[11px] leading-snug" style={{ color: 'var(--text-muted)' }}>{option.description}</p>}
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                        {option.allowQuantity ? (
                          <>
                            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {isChecked && option.pricingMode === 'per_player'
                                ? `${effectiveQuantity} au total (${option.priceTtc === 0 ? 'Inclus' : formatEuro(lineTotalTtc)})`
                                : isChecked && option.priceTtc > 0 ? formatEuro(lineTotalTtc) : `Quantité (max ${maxQty}) :`}
                            </span>
                            <div className="flex items-center gap-2">
                              <button type="button" onClick={() => handleOptionQty(option, -1)} disabled={qty <= 0} className="w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs border cursor-pointer disabled:opacity-35" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>-</button>
                              <span className="text-xs font-mono font-bold w-5 text-center" style={{ color: 'var(--text-primary)' }}>{qty}</span>
                              <button type="button" onClick={() => handleOptionQty(option, 1)} disabled={qty >= maxQty} className="w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs border cursor-pointer disabled:opacity-35" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>+</button>
                            </div>
                          </>
                        ) : (
                          <>
                            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                              {option.pricingMode === 'per_player'
                                ? isChecked ? `${playersCount} × (${option.priceTtc === 0 ? 'Inclus' : formatEuro(lineTotalTtc)})` : 'Par joueur'
                                : isChecked ? (option.priceTtc === 0 ? 'Inclus' : formatEuro(lineTotalTtc)) : 'Forfait'}
                            </span>
                            <div className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0" style={{ backgroundColor: isChecked ? 'var(--accent-primary)' : 'var(--bg-elevated)', borderColor: isChecked ? 'var(--accent-primary)' : 'var(--border-subtle)', color: 'var(--accent-contrast)' }}>
                              {isChecked && <Check className="w-3.5 h-3.5" />}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="flex items-center justify-between pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <button onClick={() => setStep(2)} className="px-4 py-2.5 text-xs font-semibold rounded-xl border cursor-pointer" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>Retour</button>
            <button onClick={() => setStep(4)} className="flex items-center gap-2 px-6 py-3 text-xs font-bold rounded-xl transition-all cursor-pointer uppercase tracking-wider" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: '0 0 20px var(--accent-glow)' }}>Validation ({formatEuro(finalTotalTtc)}) <ArrowRight className="w-4 h-4" /></button>
          </div>
        </div>
      )}

      {/* ÉTAPE 4 : Paiement / Validation */}
      {step === 4 && (
        <form onSubmit={handleConfirmPayment} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="p-5 rounded-2xl border space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Coordonnées du Client</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Nom & Prénom *</label><input type="text" required value={customer.fullName} onChange={(e) => setCustomer({ ...customer, fullName: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} /></div>
                <div><label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Email (Si disponible)</label><input type="email" value={customer.email} onChange={(e) => setCustomer({ ...customer, email: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} /></div>
                <div><label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Téléphone *</label><input type="tel" required value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border font-mono" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} /></div>
                <div><label className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Remarques</label><input type="text" value={customer.notes} onChange={(e) => setCustomer({ ...customer, notes: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} /></div>
              </div>
              <label className="flex items-start gap-2.5 pt-3 border-t cursor-pointer select-none" style={{ borderColor: 'var(--border-subtle)' }}>
                <input
                  type="checkbox"
                  checked={marketingOptIn}
                  onChange={(e) => setMarketingOptIn(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-red-500 cursor-pointer shrink-0"
                />
                <span className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Recevoir les alertes créneaux à tarif réduit (<strong style={{ color: 'var(--text-primary)' }}>Mode Charter</strong>) par SMS/Email
                </span>
              </label>
            </div>

            {isAdmin && (
              <div className="p-4 rounded-xl border-2 flex items-center justify-between" style={{ borderColor: 'var(--accent-primary)', backgroundColor: 'rgba(239, 68, 68, 0.05)' }}>
                <div className="flex items-center gap-3">
                  <PhoneCall className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
                  <div>
                    <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Réservation par Téléphone</h3>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Désactive la carte bancaire. Le client paiera sur place.</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" className="sr-only peer" checked={isPayOnSite} onChange={(e) => setIsPayOnSite(e.target.checked)} />
                  <div className="w-11 h-6 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-red-500"></div>
                </label>
              </div>
            )}

            {!isPayOnSite && (
              <div className="p-5 rounded-2xl border space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                  <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    Vous avez un code promo ou un bon cadeau ?
                  </h3>
                </div>
                {appliedVoucher ? (
                  <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          <Check className="w-3.5 h-3.5" />
                          {appliedVoucher.code}
                        </span>
                        {appliedVoucher.label && (
                          <span className="text-xs font-semibold text-emerald-200 truncate">{appliedVoucher.label}</span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-emerald-300">
                        Remise appliquée : -{formatEuro(voucherDiscountTtc)} TTC
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={voucherLoading || isProcessingPayment}
                      onClick={handleRemoveVoucher}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border border-emerald-500/35 text-emerald-200 hover:bg-emerald-500/15 transition cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      Retirer
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={voucherInput}
                      onChange={(e) => {
                        setVoucherInput(e.target.value.toUpperCase());
                        if (voucherError) setVoucherError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleApplyVoucher();
                        }
                      }}
                      placeholder="Ex: CADEAU-XXXX ou PROMO10"
                      disabled={voucherLoading || isProcessingPayment}
                      className="flex-1 px-3 py-2 text-xs font-mono uppercase tracking-wider rounded-lg border"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                      aria-label="Code promo ou bon cadeau"
                    />
                    <button
                      type="button"
                      disabled={voucherLoading || isProcessingPayment || !voucherInput.trim()}
                      onClick={() => void handleApplyVoucher()}
                      className="px-4 py-2 text-xs font-bold rounded-lg border transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-focus)', color: 'var(--text-primary)' }}
                    >
                      {voucherLoading ? (<><Loader2 className="w-3.5 h-3.5 animate-spin" />Vérification...</>) : 'Appliquer'}
                    </button>
                  </div>
                )}
                {voucherError && <p className="text-xs font-semibold text-red-400">{voucherError}</p>}
              </div>
            )}

            {!isPayOnSite && isFullyCoveredByVoucher && (
              <div className="p-5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-emerald-200">
                    Réservation intégralement couverte par votre bon — 0,00 € à régler
                  </h3>
                  <p className="text-xs text-emerald-300/90 leading-relaxed">
                    Aucun paiement par carte bancaire n&apos;est requis. Acceptez les CGV et confirmez votre réservation pour bloquer immédiatement votre créneau.
                  </p>
                </div>
              </div>
            )}

            {!isPayOnSite && !isFullyCoveredByVoucher && (
              <div className="p-5 rounded-2xl border space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-5 h-5" style={{ color: 'var(--accent-primary)' }} />
                    <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Paiement Sécurisé via Stripe</h3>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded border font-semibold flex items-center gap-1" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                    <Shield className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} /> Chiffrement SSL
                  </span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  En cliquant sur un bouton de paiement, vous serez redirigé vers l’interface officielle sécurisée <strong>Stripe Checkout</strong> pour régler votre acompte ou la totalité par Carte Bancaire, Apple Pay ou Google Pay.
                </p>
              </div>
            )}

            {paymentError && (
              <div className="p-4 rounded-xl border text-xs font-semibold" style={{ backgroundColor: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.3)', color: '#f87171' }}>
                {paymentError}
              </div>
            )}
          </div>
          <div className="space-y-4">
            <div className="p-5 rounded-2xl border space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
              <h3 className="text-sm font-bold pb-2 border-b" style={{ color: 'var(--text-primary)', borderColor: 'var(--border-subtle)' }}>Récapitulatif</h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between"><span style={{ color: 'var(--text-muted)' }}>Formule :</span><span className="font-semibold text-right" style={{ color: 'var(--text-primary)' }}>{selectedFormula.name}</span></div>
                <div className="flex justify-between"><span style={{ color: 'var(--text-muted)' }}>Date :</span><span className="font-mono" style={{ color: 'var(--text-primary)' }}>{selectedDate}</span></div>
                <div className="flex justify-between"><span style={{ color: 'var(--text-muted)' }}>Créneau :</span><span className="font-mono font-bold" style={{ color: 'var(--accent-primary)' }}>{selectedSlot?.startTime} - {selectedSlot?.endTime}</span></div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--text-muted)' }}>Joueurs :</span>
                  <span className="font-mono text-right" style={{ color: 'var(--text-primary)' }}>
                    {selectedFormula.pricingType === 'flat_pack'
                      ? `${playersCount} joueurs (Forfait ${formatEuro(selectedFormula.pricePerPlayer)}${
                          playersCount > (selectedFormula.includedPlayers ?? selectedFormula.minPlayers)
                            ? ` + ${playersCount - (selectedFormula.includedPlayers ?? selectedFormula.minPlayers)} supp.`
                            : ''
                        })`
                      : `${playersCount} (${formatEuro(selectedFormula.pricePerPlayer)}/pers)`}
                  </span>
                </div>
                {addonsPayload.length > 0 && (
                  <div className="pt-2 mt-2 border-t space-y-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Options</div>
                    {addonsPayload.map((opt) => (
                      <div key={opt.id} className="flex justify-between gap-2">
                        <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                          {opt.name}{opt.quantity > 1 ? ` ×${opt.quantity}` : ''}
                        </span>
                        {opt.unitPrice === 0 ? (
                          <span className="text-[11px] font-bold text-emerald-400 shrink-0">Inclus</span>
                        ) : (
                          <span className="font-mono font-semibold shrink-0" style={{ color: 'var(--text-primary)' }}>
                            {formatEuro(opt.unitPrice * opt.quantity)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
                {appliedVoucher && voucherDiscountTtc > 0 && (
                  <>
                    <div className="flex items-center justify-between text-xs">
                      <span style={{ color: 'var(--text-muted)' }}>Sous-total TTC :</span>
                      <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {formatEuro(grossTotalTtc)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-emerald-400">
                      <span>Bon / Remise ({appliedVoucher.code}) :</span>
                      <span className="font-mono font-bold">-{formatEuro(voucherDiscountTtc)} TTC</span>
                    </div>
                  </>
                )}
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    {appliedVoucher && voucherDiscountTtc > 0 ? 'Net à payer TTC :' : 'Total TTC :'}
                  </span>
                  <span className="text-2xl font-black font-mono tracking-tight" style={{ color: isFullyCoveredByVoucher ? '#4ade80' : 'var(--text-primary)' }}>
                    {formatEuro(finalTotalTtc)}
                  </span>
                </div>
              </div>

              {!isAdmin && (
                <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      required
                      checked={cgvAccepted}
                      onChange={(e) => {
                        setCgvAccepted(e.target.checked);
                        if (e.target.checked) {
                          setCgvError(null);
                          setPaymentError(null);
                        }
                      }}
                      className="mt-0.5 h-4 w-4 rounded accent-red-500 cursor-pointer shrink-0"
                    />
                    <span className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      J&apos;accepte les{' '}
                      <a
                        href="/mentions-legales#cgv"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline font-semibold hover:opacity-80"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        Conditions Générales de Vente
                      </a>{' '}
                      et reconnais expressément que, s&apos;agissant d&apos;une activité de loisirs
                      fournie à une date déterminée, le droit de rétractation de 14 jours ne
                      s&apos;applique pas (art. L221-28, 12° du Code de la consommation).
                    </span>
                  </label>
                  {cgvError && (
                    <p className="text-[11px] font-semibold text-red-400">{cgvError}</p>
                  )}
                </div>
              )}

              {isAdmin && isPayOnSite ? (
                <button
                  type="submit"
                  onClick={() => { submitPaymentModeRef.current = 'onsite'; }}
                  disabled={isProcessingPayment || voucherLoading}
                  className="w-full py-3.5 text-xs font-bold rounded-xl transition-all cursor-pointer uppercase tracking-wider disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: '0 0 25px var(--accent-glow)' }}
                >
                  {isProcessingPayment ? 'Traitement...' : `Valider (${formatEuro(finalTotalTtc)} sur place)`}
                </button>
              ) : isFullyCoveredByVoucher ? (
                <button
                  type="submit"
                  onClick={() => { submitPaymentModeRef.current = 'voucher'; }}
                  disabled={isProcessingPayment || voucherLoading || (!isAdmin && !cgvAccepted)}
                  className="w-full py-3.5 text-xs font-extrabold rounded-xl transition-all cursor-pointer uppercase tracking-wider disabled:opacity-45 disabled:cursor-not-allowed bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/40"
                >
                  {submittingMode === 'voucher' ? 'Confirmation en cours...' : 'Confirmer ma réservation (0,00 €)'}
                </button>
              ) : (
                <div className="space-y-2.5">
                  {canOfferDeposit && (
                    <button
                      type="submit"
                      onClick={() => { submitPaymentModeRef.current = 'deposit'; }}
                      disabled={isProcessingPayment || voucherLoading || (!isAdmin && !cgvAccepted)}
                      className="w-full py-3.5 text-xs font-bold rounded-xl transition-all cursor-pointer uppercase tracking-wider disabled:opacity-45 disabled:cursor-not-allowed"
                      style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: !isAdmin && !cgvAccepted ? 'none' : '0 0 25px var(--accent-glow)' }}
                    >
                      {submittingMode === 'deposit'
                        ? 'Redirection Stripe...'
                        : `Payer l'acompte (${formatEuro(depositAmountTtc)})`}
                    </button>
                  )}
                  <button
                    type="submit"
                    onClick={() => { submitPaymentModeRef.current = 'full'; }}
                    disabled={isProcessingPayment || voucherLoading || (!isAdmin && !cgvAccepted)}
                    className="w-full py-3.5 text-xs font-bold rounded-xl transition-all cursor-pointer uppercase tracking-wider disabled:opacity-45 disabled:cursor-not-allowed"
                    style={
                      canOfferDeposit
                        ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)', border: '1px solid var(--border-focus)' }
                        : { backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: !isAdmin && !cgvAccepted ? 'none' : '0 0 25px var(--accent-glow)' }
                    }
                  >
                    {submittingMode === 'full'
                      ? 'Redirection Stripe...'
                      : `Payer la totalité (${formatEuro(finalTotalTtc)})`}
                  </button>
                </div>
              )}
            </div>
          </div>
        </form>
      )}

      {/* ÉTAPE 5 : Confirmation */}
      {step === 5 && completedBooking && (
        <div className="space-y-6 max-w-2xl mx-auto text-center">
          {/* Règles CSS pour masquer le site et imprimer uniquement le ticket */}
          <style>{`
            @media print {
              body * { visibility: hidden; }
              .print-ticket, .print-ticket * { visibility: visible; }
              .print-ticket { 
                position: absolute; left: 0; top: 0; width: 100%; 
                background: white !important; color: black !important;
                box-shadow: none !important; border: 2px solid #ccc !important;
              }
              .print-ticket .text-zinc-400 { color: #666 !important; }
              .print-ticket .bg-zinc-950 { background: transparent !important; }
              .print-ticket .text-red-500, .print-ticket [style*="color: #ef4444"] { color: #dc2626 !important; border-color: #dc2626 !important; }
              .print-hide { display: none !important; }
            }
          `}</style>

          <div className="print-hide p-3 rounded-full w-14 h-14 mx-auto flex items-center justify-center" style={{ backgroundColor: 'rgba(34, 197, 94, 0.15)', color: '#4ade80' }}><CheckCircle2 className="w-8 h-8" /></div>
          <div className="print-hide"><h2 className="text-2xl font-black tracking-tight" style={{ color: 'var(--text-primary)' }}>Mission Validée !</h2></div>
          
          <div className="print-ticket p-6 rounded-3xl border text-left space-y-5 relative overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-focus)', boxShadow: '0 0 35px var(--accent-glow)' }}>
            <div className="flex items-center justify-between pb-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <div><span className="text-[10px] font-mono uppercase font-bold" style={{ color: 'var(--accent-primary)' }}>PASS OFFICIEL</span><div className="text-xl font-black font-mono tracking-tight" style={{ color: 'var(--text-primary)' }}>{completedBooking.bookingRef}</div></div>
              {completedBooking.stripeCardBrand === 'Sur place' && (
                 <span className="text-xs px-2.5 py-1 rounded font-semibold bg-amber-500/15 text-amber-400">À payer sur place</span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="p-3 rounded-2xl bg-white border shrink-0 text-center shadow-lg"><div className="w-32 h-32 flex flex-col items-center justify-center bg-zinc-950 p-2 rounded-xl border border-red-500/40"><QrCode className="w-20 h-20 text-red-500" /><span className="text-[9px] font-mono text-zinc-400 mt-1">CHECK-IN QR</span></div></div>
              
              <div className="space-y-3 text-xs flex-1">
                <div>
                  <div className="text-[10px] uppercase font-semibold" style={{ color: 'var(--text-muted)' }}>Date & Horaire</div>
                  <div className="font-mono font-bold text-sm" style={{ color: 'var(--accent-primary)' }}>{completedBooking.date} à {completedBooking.timeSlot}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-semibold" style={{ color: 'var(--text-muted)' }}>Formule</div>
                  <div className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>{completedBooking.formulaName} ({completedBooking.playersCount} joueurs)</div>
                </div>
                
                {/* Mention d'arrivée en avance */}
                <div className="flex items-start gap-2 p-2.5 rounded-lg border mt-2" style={{ backgroundColor: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.2)', color: '#ef4444' }}>
                  <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="text-[11px] font-bold leading-snug">
                    Important : Présentez-vous à l'accueil 15 minutes avant l'heure indiquée pour le briefing et l'équipement.
                  </span>
                </div>
              </div>

            </div>
          </div>
          
          <div className="print-hide flex flex-wrap justify-center gap-3">
            <button onClick={() => window.print()} className="flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-xl border cursor-pointer w-full sm:w-auto" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}><Printer className="w-4 h-4" />Imprimer le Pass</button>
            <button onClick={() => alert('Technique : La génération de vrais pass Apple/Google Wallet (.pkpass) nécessite un serveur backend pour signer cryptographiquement le fichier. Le bouton est prêt pour la future connexion API.')} className="flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-xl border cursor-pointer w-full sm:w-auto bg-zinc-900 text-white border-zinc-700 hover:bg-black">Ajouter au Wallet</button>
            <button onClick={handleReset} className="px-6 py-2.5 text-xs font-bold rounded-xl uppercase tracking-wider cursor-pointer w-full sm:w-auto" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)' }}>Nouvelle Réservation</button>
          </div>
        </div>
      )}
    </div>
  );
};