import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  PhoneCall, X, Calendar, Users, CreditCard, CheckCircle2,
  Copy, Check, MessageSquare, Link2, Sparkles, AlertCircle, Plus, Minus
} from 'lucide-react';
import type { ArenaConfig, BookingOption, BookingRecord, LaserFormula, PaymentStatus, TimeSlot } from '../types';
import {
  laserStore,
  generateDailySlots,
  getTodayString,
  formatEuro,
  calculateFormulaCost,
  getPaymentPath,
  getPaymentUrl,
  buildBookingSmsHref,
  getFormulaAvailableOptions,
  getDefaultOptionSelections,
  buildBookingItemsWithOptions,
} from '../services/store';

type PhonePaymentMode = 'on_site' | 'deposit_link' | 'full_link';

interface PhoneBookingModalProps {
  isOpen: boolean;
  initialDate: string;
  initialTimeSlot?: string | null;
  onClose: () => void;
  onCreated?: (booking: BookingRecord) => void;
}

const getTomorrowString = (): string => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const PhoneBookingModal: React.FC<PhoneBookingModalProps> = ({
  isOpen,
  initialDate,
  initialTimeSlot,
  onClose,
  onCreated,
}) => {
  const [formulas, setFormulas] = useState<LaserFormula[]>(() =>
    laserStore.getFormulas().filter((f) => f.isActive !== false)
  );
  const [config, setConfig] = useState<ArenaConfig>(() => laserStore.getArenaConfig());
  const [bookings, setBookings] = useState<BookingRecord[]>(() => laserStore.getBookings());
  const [blockedDates, setBlockedDates] = useState<string[]>(() => laserStore.getBlockedDates());
  const [allOptions, setAllOptions] = useState<BookingOption[]>(() => laserStore.getOptions());

  const [date, setDate] = useState<string>(initialDate || getTodayString());
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<string>(initialTimeSlot || '');
  const [selectedFormulaId, setSelectedFormulaId] = useState<string>(
    () => formulas[1]?.id || formulas[0]?.id || ''
  );
  const [playersCount, setPlayersCount] = useState<number>(4);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerEmail, setCustomerEmail] = useState<string>('');

  const [paymentMode, setPaymentMode] = useState<PhonePaymentMode>('deposit_link');
  const [customDepositAmount, setCustomDepositAmount] = useState<string>('');
  const [depositTouched, setDepositTouched] = useState<boolean>(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [createdBooking, setCreatedBooking] = useState<BookingRecord | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);
  const wasOpenRef = useRef<boolean>(false);

  useEffect(() => {
    const unsub = laserStore.subscribe(() => {
      setFormulas(laserStore.getFormulas().filter((f) => f.isActive !== false));
      setConfig(laserStore.getArenaConfig());
      setBookings(laserStore.getBookings());
      setBlockedDates(laserStore.getBlockedDates());
      setAllOptions(laserStore.getOptions());
    });
    return unsub;
  }, []);

  // Initialise / réinitialise la modale UNIQUEMENT à l'ouverture (false -> true),
  // jamais lorsqu'un parent met à jour initialDate (ex. onCreated -> setSelectedDate(b.date)).
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setDate(initialDate || getTodayString());
      setSelectedTimeSlot(initialTimeSlot || '');
      setCreatedBooking(null);
      setFormError(null);
      setCopied(false);
      setDepositTouched(false);
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialDate, initialTimeSlot]);

  const selectedFormula = useMemo(
    () => formulas.find((f) => f.id === selectedFormulaId) || formulas[0],
    [formulas, selectedFormulaId]
  );

  const dailySlots: TimeSlot[] = useMemo(() => {
    const blockedSlotsForDate = laserStore.getBlockedSlotsForDate(date);
    const isDayBlocked = blockedDates.includes(date);
    return generateDailySlots(date, config, bookings, blockedSlotsForDate, isDayBlocked);
  }, [date, config, bookings, blockedDates]);

  useEffect(() => {
    if (!isOpen || createdBooking) return;
    if (selectedTimeSlot && dailySlots.some((s) => s.startTime === selectedTimeSlot)) return;
    const firstOpen = dailySlots.find((s) => s.status !== 'closed' && s.bookedVests < s.maxVests);
    setSelectedTimeSlot(firstOpen ? firstOpen.startTime : dailySlots[0]?.startTime || '');
  }, [dailySlots, selectedTimeSlot, isOpen, createdBooking]);

  useEffect(() => {
    if (selectedFormula && playersCount < selectedFormula.minPlayers) {
      setPlayersCount(selectedFormula.minPlayers);
    }
  }, [selectedFormula, playersCount]);

  const formulaOptions = useMemo(
    () => getFormulaAvailableOptions(selectedFormula, allOptions),
    [selectedFormula, allOptions]
  );

  useEffect(() => {
    if (isOpen) {
      setSelectedOptions(getDefaultOptionSelections(formulaOptions));
    }
  }, [isOpen, selectedFormula?.id]);

  const { items: bookingItemsPayload, addons: addonsPayload, optionsTotal } = useMemo(() => {
    if (!selectedFormula) return { items: [], addons: [], optionsTotal: 0 };
    return buildBookingItemsWithOptions(selectedFormula, playersCount, formulaOptions, selectedOptions);
  }, [selectedFormula, playersCount, formulaOptions, selectedOptions]);

  const totalAmount = useMemo(() => {
    if (!selectedFormula) return 0;
    return Math.round((calculateFormulaCost(selectedFormula, playersCount) + optionsTotal) * 100) / 100;
  }, [selectedFormula, playersCount, optionsTotal]);

  const handleToggleOption = (option: BookingOption) => {
    setSelectedOptions((prev) => ({
      ...prev,
      [option.id]: (prev[option.id] || 0) > 0 ? 0 : 1,
    }));
  };

  const handleOptionQty = (option: BookingOption, delta: number) => {
    const maxQty = option.allowQuantity ? Math.max(1, option.maxQuantity ?? 5) : 1;
    setSelectedOptions((prev) => ({
      ...prev,
      [option.id]: Math.max(0, Math.min(maxQty, (prev[option.id] || 0) + delta)),
    }));
  };

  const defaultDeposit = useMemo(() => Math.max(1, Math.round(totalAmount * 0.3)), [totalAmount]);

  useEffect(() => {
    if (!depositTouched) {
      setCustomDepositAmount(String(defaultDeposit));
    }
  }, [defaultDeposit, depositTouched]);

  if (!isOpen) return null;

  const parsedDeposit = Math.max(
    0,
    Math.min(totalAmount, Number(customDepositAmount.replace(',', '.')) || 0)
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || isSubmitting || createdBooking) return;
    setFormError(null);

    if (!selectedFormula) {
      setFormError('Veuillez sélectionner une formule.');
      return;
    }
    if (!date) {
      setFormError('Veuillez choisir une date.');
      return;
    }
    if (!selectedTimeSlot) {
      setFormError('Veuillez choisir un créneau horaire.');
      return;
    }
    if (!customerName.trim()) {
      setFormError('Veuillez saisir le nom du client.');
      return;
    }
    if (!customerPhone.trim()) {
      setFormError('Veuillez saisir le numéro de téléphone du client.');
      return;
    }
    if (paymentMode === 'deposit_link' && (parsedDeposit <= 0 || parsedDeposit > totalAmount)) {
      setFormError(`L'acompte doit être compris entre 1 € et ${formatEuro(totalAmount)}.`);
      return;
    }

    // Verrou synchrone anti-double-soumission (double-clic / double-tap)
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    let paymentStatus: PaymentStatus = 'unpaid';
    let depositAmount = 0;
    let cardBrand = 'Sur place';

    if (paymentMode === 'deposit_link') {
      paymentStatus = 'pending_link';
      depositAmount = parsedDeposit;
      cardBrand = 'Lien acompte';
    } else if (paymentMode === 'full_link') {
      paymentStatus = 'pending_link';
      depositAmount = 0;
      cardBrand = 'Lien paiement';
    }

    try {
      const created = laserStore.addBooking({
        formula: selectedFormula,
        date,
        timeSlot: selectedTimeSlot,
        playersCount,
        customer: {
          fullName: customerName.trim(),
          phone: customerPhone.trim(),
          email: customerEmail.trim(),
        },
        addons: addonsPayload,
        items: bookingItemsPayload,
        totalAmount,
        depositAmount,
        paidAmount: 0,
        paymentStatus,
        source: 'phone',
        cardBrand,
        last4: '---',
      });

      setCreatedBooking(created);
      if (onCreated) onCreated(created);
    } catch (err) {
      console.error('[PhoneBookingModal] Erreur création réservation:', err);
      setFormError('Impossible de créer la réservation. Veuillez réessayer.');
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleCopyLink = async () => {
    if (!createdBooking) return;
    const url = getPaymentUrl(createdBooking.bookingRef);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = url;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleResetForNew = () => {
    setCreatedBooking(null);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setSelectedOptions(getDefaultOptionSelections(formulaOptions));
    setDepositTouched(false);
    setFormError(null);
    setCopied(false);
    setIsSubmitting(false);
    isSubmittingRef.current = false;
  };

  const todayStr = getTodayString();
  const tomorrowStr = getTomorrowString();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Nouvelle réservation téléphonique"
    >
      <div
        className="w-full sm:max-w-xl max-h-[94dvh] sm:max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl border overflow-hidden shadow-2xl"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        {/* Header fixe */}
        <div
          className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b shrink-0"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'rgba(239, 68, 68, 0.15)', color: 'var(--accent-primary)' }}
            >
              <PhoneCall className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                {createdBooking ? 'Réservation enregistrée !' : 'Résa téléphonique rapide'}
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {createdBooking
                  ? `Code ${createdBooking.bookingRef} prêt à envoyer`
                  : 'Saisie express · Lien de paiement instantané'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-zinc-700/50 transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corps scrollable */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-5 flex-1">
          {createdBooking ? (
            <div className="space-y-4">
              <div className="p-4 sm:p-5 rounded-2xl border space-y-4" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-focus)', boxShadow: '0 0 24px var(--accent-glow)' }}>
                <div className="flex items-start justify-between gap-3 pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--accent-primary)' }}>Code de réservation</div>
                    <div className="text-2xl sm:text-3xl font-black font-mono tracking-wider mt-0.5" style={{ color: 'var(--text-primary)' }}>{createdBooking.bookingRef}</div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0" style={{ backgroundColor: createdBooking.paymentStatus === 'pending_link' ? 'rgba(56,189,248,0.16)' : 'rgba(245,158,11,0.16)', color: createdBooking.paymentStatus === 'pending_link' ? '#38bdf8' : '#fbbf24' }}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {createdBooking.paymentStatus === 'pending_link' ? 'Lien prêt' : 'Sur place'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-[10px] uppercase font-semibold" style={{ color: 'var(--text-muted)' }}>Client</div>
                    <div className="font-bold truncate" style={{ color: 'var(--text-primary)' }}>{createdBooking.customerName}</div>
                    <div className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>{createdBooking.customerPhone}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase font-semibold" style={{ color: 'var(--text-muted)' }}>Session</div>
                    <div className="font-mono font-bold" style={{ color: 'var(--accent-primary)' }}>{createdBooking.date} · {createdBooking.timeSlot}</div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-primary)' }}>{createdBooking.formulaName} ({createdBooking.playersCount} j.)</div>
                  </div>
                </div>
                <div className="p-3 rounded-xl border flex items-center justify-between gap-2" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
                  <div>
                    <div className="text-[10px] uppercase font-semibold" style={{ color: 'var(--text-muted)' }}>
                      {createdBooking.paymentStatus === 'pending_link' && createdBooking.depositAmount > 0 ? 'Acompte en ligne' : createdBooking.paymentStatus === 'pending_link' ? 'Paiement total en ligne' : 'À régler sur place'}
                    </div>
                    {createdBooking.depositAmount > 0 && (
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Total {formatEuro(createdBooking.totalAmount)} · Solde {formatEuro(Math.max(0, createdBooking.totalAmount - createdBooking.depositAmount))}
                      </div>
                    )}
                  </div>
                  <div className="text-xl font-black font-mono shrink-0" style={{ color: 'var(--text-primary)' }}>
                    {formatEuro(createdBooking.depositAmount > 0 ? createdBooking.depositAmount : createdBooking.totalAmount)}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                    <Link2 className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                    <span>URL de paiement</span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl border font-mono text-xs break-all select-all" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
                    {getPaymentPath(createdBooking.bookingRef)}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button type="button" onClick={handleCopyLink} className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-wider border cursor-pointer" style={{ backgroundColor: copied ? 'rgba(34,197,94,0.18)' : 'var(--bg-surface)', borderColor: copied ? 'rgba(34,197,94,0.5)' : 'var(--border-subtle)', color: copied ? '#4ade80' : 'var(--text-primary)' }}>
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'Lien copié !' : 'Copier le lien'}
                  </button>
                  <a href={buildBookingSmsHref(createdBooking)} className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-bold uppercase tracking-wider" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-contrast)', boxShadow: '0 0 18px var(--accent-glow)' }}>
                    <MessageSquare className="w-4 h-4" />
                    Envoyer par SMS
                  </a>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button type="button" onClick={handleResetForNew} className="flex-1 py-2.5 px-4 rounded-xl border text-xs font-semibold cursor-pointer" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>+ Nouvelle résa tél.</button>
                <button type="button" onClick={onClose} className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer bg-zinc-800 text-zinc-100 hover:bg-zinc-700">Retour au planning</button>
              </div>
            </div>
          ) : (
            <form id="phone-booking-form" onSubmit={handleSubmit} className="space-y-4">
              {/* 1. Date & Créneau */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                    <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                    1. Date & Créneau
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDate(todayStr)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border"
                      style={{
                        backgroundColor: date === todayStr ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                        borderColor: date === todayStr ? 'var(--accent-primary)' : 'var(--border-subtle)',
                        color: date === todayStr ? 'var(--accent-contrast)' : 'var(--text-muted)',
                      }}
                    >
                      Auj.
                    </button>
                    <button
                      type="button"
                      onClick={() => setDate(tomorrowStr)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border"
                      style={{
                        backgroundColor: date === tomorrowStr ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                        borderColor: date === tomorrowStr ? 'var(--accent-primary)' : 'var(--border-subtle)',
                        color: date === tomorrowStr ? 'var(--accent-contrast)' : 'var(--text-muted)',
                      }}
                    >
                      Demain
                    </button>
                  </div>
                </div>

                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => { setDate(e.target.value); setSelectedTimeSlot(''); }}
                  className="w-full px-3 py-2.5 text-sm font-mono rounded-xl border"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                />

                {dailySlots.length === 0 ? (
                  <div className="p-3 rounded-xl border text-xs text-amber-400 bg-amber-500/10 border-amber-500/30">
                    Aucun créneau généré pour cette date.
                  </div>
                ) : (
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
                    {dailySlots.map((slot) => {
                      const isSelected = selectedTimeSlot === slot.startTime;
                      const remainingVests = Math.max(0, slot.maxVests - slot.bookedVests);
                      const isClosed = slot.status === 'closed';
                      const isFull = remainingVests <= 0;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setSelectedTimeSlot(slot.startTime)}
                          className="py-2 px-1.5 rounded-xl border text-center transition-all cursor-pointer"
                          style={{
                            backgroundColor: isSelected ? 'var(--accent-primary)' : isClosed ? 'rgba(239,68,68,0.08)' : 'var(--bg-elevated)',
                            borderColor: isSelected ? 'var(--accent-primary)' : isClosed ? 'rgba(239,68,68,0.35)' : 'var(--border-subtle)',
                            color: isSelected ? 'var(--accent-contrast)' : 'var(--text-primary)',
                          }}
                        >
                          <div className="text-xs font-mono font-bold leading-none">{slot.startTime}</div>
                          <div className="text-[10px] mt-1 font-mono leading-none" style={{ color: isSelected ? 'var(--accent-contrast)' : isClosed || isFull ? '#f87171' : 'var(--text-muted)' }}>
                            {isClosed ? 'Fermé' : `${remainingVests} pl.`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 2. Formule & Joueurs */}
              <div className="space-y-2.5">
                <label className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                  <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                  2. Formule & Joueurs
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {formulas.map((f) => {
                    const active = selectedFormula?.id === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFormulaId(f.id)}
                        className="p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2"
                        style={{
                          backgroundColor: active ? 'rgba(239,68,68,0.12)' : 'var(--bg-elevated)',
                          borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>{f.name}</div>
                          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            {f.gamesCount} partie{f.gamesCount > 1 ? 's' : ''} · min {f.minPlayers} j.
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-extrabold" style={{ color: active ? 'var(--accent-primary)' : 'var(--text-primary)' }}>{formatEuro(f.pricePerPlayer)}</div>
                          <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>{f.pricingType === 'flat_pack' ? 'forfait' : '/pers'}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                  <div className="flex items-center justify-between sm:justify-start gap-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      <Users className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                      <span>Joueurs</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setPlayersCount((p) => Math.max(selectedFormula?.minPlayers || 1, p - 1))} className="w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} aria-label="Retirer un joueur">
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-9 text-center text-lg font-black font-mono" style={{ color: 'var(--text-primary)' }}>{playersCount}</span>
                      <button type="button" onClick={() => setPlayersCount((p) => Math.min(config.maxVests, p + 1))} className="w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} aria-label="Ajouter un joueur">
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-1.5">
                    {[2, 4, 6, 8, 10].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={selectedFormula ? preset < selectedFormula.minPlayers : false}
                        onClick={() => setPlayersCount(preset)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold border cursor-pointer disabled:opacity-30"
                        style={{
                          backgroundColor: playersCount === preset ? 'var(--accent-primary)' : 'var(--bg-surface)',
                          borderColor: playersCount === preset ? 'var(--accent-primary)' : 'var(--border-subtle)',
                          color: playersCount === preset ? 'var(--accent-contrast)' : 'var(--text-muted)',
                        }}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {formulaOptions.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      <span>Options ({formulaOptions.length})</span>
                      {optionsTotal > 0 && <span className="font-mono" style={{ color: 'var(--accent-primary)' }}>+{formatEuro(optionsTotal)}</span>}
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {formulaOptions.map((option) => {
                        const qty = selectedOptions[option.id] || 0;
                        const isChecked = qty > 0;
                        const maxQty = option.allowQuantity ? Math.max(1, option.maxQuantity ?? 5) : 1;
                        return (
                          <div
                            key={option.id}
                            onClick={!option.allowQuantity ? () => handleToggleOption(option) : undefined}
                            className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition-all ${!option.allowQuantity ? 'cursor-pointer' : ''}`}
                            style={{ backgroundColor: isChecked ? 'rgba(239,68,68,0.10)' : 'var(--bg-elevated)', borderColor: isChecked ? 'var(--accent-primary)' : 'var(--border-subtle)' }}
                          >
                            <div className="min-w-0 flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>{option.name}</span>
                              {option.priceTtc === 0 ? (
                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-400">Inclus</span>
                              ) : (
                                <span className="text-[11px] font-mono font-bold" style={{ color: 'var(--accent-primary)' }}>
                                  +{formatEuro(option.priceTtc)}{option.pricingMode === 'per_player' ? '/j.' : ''}
                                </span>
                              )}
                            </div>
                            {option.allowQuantity ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button type="button" onClick={() => handleOptionQty(option, -1)} disabled={qty <= 0} className="w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-30" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}><Minus className="w-3 h-3" /></button>
                                <span className="w-5 text-center text-xs font-mono font-bold" style={{ color: 'var(--text-primary)' }}>{qty}</span>
                                <button type="button" onClick={() => handleOptionQty(option, 1)} disabled={qty >= maxQty} className="w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer disabled:opacity-30" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}><Plus className="w-3 h-3" /></button>
                              </div>
                            ) : (
                              <div className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0" style={{ backgroundColor: isChecked ? 'var(--accent-primary)' : 'var(--bg-surface)', borderColor: isChecked ? 'var(--accent-primary)' : 'var(--border-subtle)', color: 'var(--accent-contrast)' }}>
                                {isChecked && <Check className="w-3 h-3" />}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Client */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                  <PhoneCall className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                  3. Client
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input type="text" required placeholder="Nom & Prénom *" value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="w-full px-3 py-2.5 text-sm rounded-xl border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
                  <input type="tel" inputMode="tel" required placeholder="Téléphone * (06...)" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="w-full px-3 py-2.5 text-sm font-mono rounded-xl border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
                </div>
                <input type="email" inputMode="email" placeholder="Email (optionnel)" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} className="w-full px-3 py-2 text-xs rounded-xl border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
              </div>

              {/* 4. Choix du règlement */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                    <CreditCard className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                    4. Règlement
                  </label>
                  <span className="text-sm font-black font-mono" style={{ color: 'var(--text-primary)' }}>Total : {formatEuro(totalAmount)}</span>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <button type="button" onClick={() => setPaymentMode('on_site')} className="p-3 rounded-xl border text-left cursor-pointer flex items-center justify-between gap-2" style={{ backgroundColor: paymentMode === 'on_site' ? 'rgba(245,158,11,0.12)' : 'var(--bg-elevated)', borderColor: paymentMode === 'on_site' ? '#f59e0b' : 'var(--border-subtle)' }}>
                    <div>
                      <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>Paiement sur place</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Aucun acompte · Statut « Non payé »</div>
                    </div>
                    <span className="text-xs font-mono font-bold text-amber-400 shrink-0">{formatEuro(totalAmount)}</span>
                  </button>

                  <div onClick={() => setPaymentMode('deposit_link')} className="p-3 rounded-xl border text-left cursor-pointer space-y-2.5" style={{ backgroundColor: paymentMode === 'deposit_link' ? 'rgba(56,189,248,0.12)' : 'var(--bg-elevated)', borderColor: paymentMode === 'deposit_link' ? '#38bdf8' : 'var(--border-subtle)' }}>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>Demander un acompte en ligne</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Calcul auto 30% modifiable · Lien /reservation/LQT-XXXX</div>
                      </div>
                      <span className="text-xs font-mono font-bold text-sky-400 shrink-0">{formatEuro(parsedDeposit)}</span>
                    </div>
                    {paymentMode === 'deposit_link' && (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }} onClick={(e) => e.stopPropagation()}>
                        <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>Acompte (€) :</span>
                        <div className="flex items-center gap-2">
                          <input type="number" inputMode="decimal" min={1} max={totalAmount} step="1" value={customDepositAmount} onChange={(e) => { setDepositTouched(true); setCustomDepositAmount(e.target.value); }} className="w-24 px-2.5 py-1.5 text-sm font-mono font-bold rounded-lg border text-right" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }} />
                          <button type="button" onClick={() => { setDepositTouched(false); setCustomDepositAmount(String(defaultDeposit)); }} className="px-2 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>30%</button>
                        </div>
                      </div>
                    )}
                  </div>

                  <button type="button" onClick={() => setPaymentMode('full_link')} className="p-3 rounded-xl border text-left cursor-pointer flex items-center justify-between gap-2" style={{ backgroundColor: paymentMode === 'full_link' ? 'rgba(56,189,248,0.12)' : 'var(--bg-elevated)', borderColor: paymentMode === 'full_link' ? '#38bdf8' : 'var(--border-subtle)' }}>
                    <div>
                      <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>Demander le paiement total en ligne</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>100% en ligne via le lien /reservation/LQT-XXXX</div>
                    </div>
                    <span className="text-xs font-mono font-bold text-sky-400 shrink-0">{formatEuro(totalAmount)}</span>
                  </button>
                </div>
              </div>

              {formError && (
                <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-red-400 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
            </form>
          )}
        </div>

        {!createdBooking && (
          <div
            className="px-4 sm:px-5 py-3.5 border-t flex items-center justify-between gap-3 shrink-0"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="min-w-0">
              <div className="text-[10px] uppercase font-semibold truncate" style={{ color: 'var(--text-muted)' }}>
                {selectedTimeSlot ? `${date} · ${selectedTimeSlot}` : 'Choisir un créneau'}
              </div>
              <div className="text-base font-black font-mono" style={{ color: 'var(--text-primary)' }}>
                {formatEuro(totalAmount)}
                {paymentMode === 'deposit_link' && (
                  <span className="text-[11px] font-semibold text-sky-400 ml-1.5">
                    (ac. {formatEuro(parsedDeposit)})
                  </span>
                )}
              </div>
            </div>
            <button
              type="submit"
              form="phone-booking-form"
              disabled={isSubmitting}
              className="px-5 py-3 rounded-xl text-xs font-extrabold uppercase tracking-wider cursor-pointer shrink-0 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
                boxShadow: '0 0 18px var(--accent-glow)',
              }}
            >
              {isSubmitting ? 'Enregistrement...' : 'Valider la résa'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
