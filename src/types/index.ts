export type FormulaType = 'session' | 'birthday';
export type PricingType = 'per_player' | 'flat_pack';
export type OptionPricingMode = 'flat' | 'per_player';
export type OptionVatRate = 20 | 10 | 5.5;

export interface BookingOption {
  id: string;
  name: string;
  description?: string;
  priceTtc: number; // 0 autorisé pour les options incluses sans supplément
  pricingMode: OptionPricingMode; // forfait global ou multiplié par le nombre de joueurs
  vatRate: OptionVatRate; // taux de TVA pour ventilation comptable Hiboutik NF525
  hiboutikProductId?: string;
  defaultSelected?: boolean; // coché par défaut à l'ouverture de la formule
  allowQuantity?: boolean; // permet de choisir une quantité > 1 côté client/tél.
  maxQuantity?: number; // ex. 5 par défaut si allowQuantity est vrai
  active: boolean;
}

export interface LaserFormula {
  id: string;
  stripePriceId?: string;
  name: string;
  tagline: string;
  type: FormulaType;
  pricingType?: PricingType;
  gamesCount: number;
  pricePerPlayer: number; // Prix par joueur (si 'per_player') ou Prix global du forfait (si 'flat_pack')
  includedPlayers?: number; // Nombre de joueurs inclus dans le forfait (si 'flat_pack')
  extraPlayerPrice?: number; // Prix par joueur supplémentaire au-delà de includedPlayers (si 'flat_pack')
  minPlayers: number;
  includesTable: boolean;
  tableDurationMinutes: number;
  description: string;
  perks: string[];
  availableOptionIds?: string[];
  isActive?: boolean;
  // Restrictions temporelles (Happy Hour / Offres spéciales)
  hasTimeRestriction?: boolean;
  allowedDaysOfWeek?: number[]; // 0 = Dimanche à 6 = Samedi (vide = tous les jours)
  allowedStartTime?: string; // ex: "18:00"
  allowedEndTime?: string; // ex: "22:00"
  validFromDate?: string; // YYYY-MM-DD
  validUntilDate?: string; // YYYY-MM-DD
}

export type Formula = LaserFormula;

export interface TimeSlot {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  durationMinutes: number;
  maxVests: number;
  bookedVests: number;
  totalBirthdayTables: number;
  bookedBirthdayTables: number;
  status: 'available' | 'almost_full' | 'full' | 'closed';
}

export interface BookingAddon {
  id: string;
  name: string;
  price: number;
  description: string;
}

export interface BookingAddonSelection {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  vatRate?: number;
  hiboutikProductId?: string | null;
}

export type CustomerType = 'b2c' | 'b2b';
export type AgeGroup = 'kids' | 'teens' | 'adults' | 'mixed';
export type PaymentStatus =
  | 'unpaid'
  | 'pending_payment'
  | 'pending_link'
  | 'deposit_paid'
  | 'paid'
  | 'cancelled';
export type BookingSource = 'online' | 'phone';
export type VoucherType = 'gift_card' | 'credit_note' | 'promo_code';
export type VoucherStatus = 'active' | 'used' | 'expired';
export type VoucherKind = 'gift_voucher' | 'promo_fixed' | 'promo_percent' | 'ce_voucher';
/**
 * Régime TVA France pour les bons et remises :
 * - 'buu' : Bon à usage unique (TVA exigible à l'émission)
 * - 'bum' : Bon à usage multiple (TVA exigible à l'utilisation)
 * - 'commercial_discount' : Remise commerciale (réduction de la base imposable TTC -> HT = TTC / (1 + TVA/100))
 * Paramétrage fiscal/Hiboutik définitif à faire valider par l'expert-comptable.
 */
export type VoucherVatRegime = 'bum' | 'buu' | 'commercial_discount';
export type VoucherDiscountType = 'fixed_ttc' | 'percent';

export type HiboutikSyncStatus = 'pending' | 'synced' | 'skipped' | 'failed';

export interface VatBreakdownLine {
  vatRate: OptionVatRate;
  totalTtc: number;
  totalHt: number;
  totalVat: number;
  itemCount: number;
}

export interface VatBreakdownSummary {
  lines: VatBreakdownLine[];
  totalTtc: number;
  totalHt: number;
  totalVat: number;
}

export interface HiboutikSyncResult {
  status: 'synced' | 'skipped' | 'failed';
  hiboutikSaleId?: string;
  reason?: string;
  error?: string;
}

export interface Customer {
  id?: string;
  customerType: CustomerType;
  fullName: string;
  phone: string;
  email?: string;
  companyName?: string | null;
  siret?: string | null;
  marketingOptIn: boolean;
  marketingOptInAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomerDetails {
  fullName: string;
  email: string;
  phone: string;
  notes?: string;
  childName?: string;
  childAge?: number;
  customerType?: CustomerType;
  companyName?: string | null;
  siret?: string | null;
  marketingOptIn?: boolean;
  marketingOptInAt?: string | null;
}

export interface BookingItem {
  id?: string;
  bookingId?: string;
  label: string;
  quantity: number;
  unitPriceTtc: number;
  vatRate: number; // ex: 20.0, 10.0, 5.5
  hiboutikProductId?: string | null;
}

export interface Voucher {
  id: string;
  code: string;
  type: VoucherType;
  customerId?: string | null;
  initialAmountTtc: number;
  remainingAmountTtc: number;
  expiresAt?: string | null;
  status: VoucherStatus;
  createdAt: string;
}

export interface VoucherRecord {
  id: string;
  code: string;
  type?: VoucherType;
  label?: string | null;
  voucherKind: VoucherKind;
  vatRegime: VoucherVatRegime;
  discountType: VoucherDiscountType;
  discountValue: number; // Montant TTC (si fixed_ttc) ou pourcentage 0-100 (si percent)
  initialAmountTtc: number;
  remainingAmountTtc: number;
  maxUses: number;
  usesCount: number;
  minOrderTtc: number;
  validFrom?: string | null;
  expiresAt?: string | null;
  isActive: boolean;
  recipientName?: string | null;
  notes?: string | null;
  customerId?: string | null;
  status?: VoucherStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface VoucherValidationRequest {
  code: string;
  orderTotalTtc: number;
}

export interface VoucherValidationResult {
  valid: boolean;
  code: string;
  label?: string;
  voucherKind?: VoucherKind;
  appliedAmountTtc: number;
  finalTotalTtc: number;
  remainingAfterUseTtc?: number;
  message: string;
}

export interface CreateVoucherPayload {
  code?: string;
  label?: string | null;
  voucherKind: VoucherKind;
  vatRegime?: VoucherVatRegime;
  discountType?: VoucherDiscountType;
  discountValue?: number;
  initialAmountTtc?: number;
  maxUses?: number;
  minOrderTtc?: number;
  validFrom?: string | null;
  expiresAt?: string | null;
  isActive?: boolean;
  recipientName?: string | null;
  notes?: string | null;
  customerId?: string | null;
}

export interface UpdateVoucherPayload {
  id?: string;
  code?: string;
  isActive?: boolean;
  expiresAt?: string | null;
  maxUses?: number;
  notes?: string | null;
  patch?: {
    isActive?: boolean;
    is_active?: boolean;
    expiresAt?: string | null;
    expires_at?: string | null;
    maxUses?: number;
    max_uses?: number;
    notes?: string | null;
  };
}

export interface CreateBookingInput {
  formula: LaserFormula;
  date: string;
  timeSlot: string;
  playersCount: number;
  customer: CustomerDetails;
  addons: BookingAddonSelection[];
  totalAmount: number;
  depositAmount?: number;
  paidAmount?: number;
  paymentStatus?: PaymentStatus;
  source?: BookingSource;
  isExclusive?: boolean;
  ageGroup?: AgeGroup;
  charterDiscountPercent?: number;
  expiresAt?: string | null;
  stripeSessionId?: string | null;
  items?: BookingItem[];
  voucherCode?: string | null;
  cardBrand: string;
  last4: string;
  stripePaymentId?: string;
}

export interface BookingRecord {
  id: string;
  bookingRef: string; // Format LQT-XXXX
  customerId?: string;
  formulaId: string;
  formulaName: string;
  date: string;
  timeSlot: string;
  durationTotalMinutes: number;
  playersCount: number;
  isExclusive?: boolean;
  ageGroup?: AgeGroup;
  charterDiscountPercent?: number;
  customer: CustomerDetails;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  addons: BookingAddonSelection[];
  items?: BookingItem[];
  totalAmount: number;
  depositAmount: number;
  paidAmount: number;
  paidAmountTtc?: number;
  voucherCode?: string | null;
  voucherKind?: VoucherKind | null;
  voucherVatRegime?: VoucherVatRegime | null;
  subtotalAmountTtc?: number;
  voucherDiscountTtc?: number;
  voucherRedeemedAt?: string | null;
  paymentStatus: PaymentStatus;
  source: BookingSource;
  expiresAt?: string | null;
  stripeSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  stripePaymentId: string;
  stripeCardBrand: string;
  stripeLast4: string;
  hiboutikSaleId?: string | null;
  hiboutikSyncStatus?: HiboutikSyncStatus;
  hiboutikSyncedAt?: string | null;
  hiboutikLastError?: string | null;
  rescheduleCount?: number;
  originalStartTime?: string | null;
  rescheduledAt?: string | null;
  rescheduleReason?: string | null;
  checkInStatus: 'pending' | 'checked_in';
  checkInTime?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
  assignedTable?: string;
}

export interface ArenaConfig {
  gameDurationMinutes: number; // ex: 15, 20, 25, 30
  bufferDurationMinutes: number; // ex: 5, 10, 15
  openingHour: string; // "14:00"
  closingHour: string; // "23:00"
  maxVests: number; // 30
  totalBirthdayTables: number; // 4
}

export interface ScheduleSettings {
  gameDurationMinutes: number;
  bufferDurationMinutes: number;
  openingHour: string;
  closingHour: string;
}

export interface ScheduleOverride extends ScheduleSettings {
  id: string;
  label?: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export type BlockedSlotsMap = Record<string, string[]>; // { "YYYY-MM-DD": ["14:00", "14:30"] }

export interface ThemeVariables {
  bgMain: string;
  bgSurface: string;
  bgElevated: string;
  borderSubtle: string;
  borderFocus: string;
  textPrimary: string;
  textMuted: string;
  accentPrimary: string;
  accentHover: string;
  accentGlow: string;
  accentContrast: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  variables: ThemeVariables;
}

export type AdminRole = 'admin' | 'staff';

export interface AdminUserProfile {
  id: string;
  email: string;
  role: AdminRole;
}

export interface AdminAuthCheckResult {
  authenticated: boolean;
  isAdmin: boolean;
  user?: AdminUserProfile;
  error?: string;
}

export interface ReschedulePolicyConfig {
  minHoursBefore: number;
  maxReschedules: number;
}

export interface RescheduleEligibilityResult {
  eligible: boolean;
  reason?: string;
  deadlineIso?: string;
  remainingReschedules: number;
}

export interface RescheduleBookingPayload {
  bookingCode: string;
  customerEmail: string;
  newDate: string; // YYYY-MM-DD
  newStartTime: string; // HH:mm
  reason?: string;
}

export type CharterChannel = 'email' | 'sms' | 'both';
export type CharterOptInSource = 'web_form' | 'booking_checkout' | 'admin_manual';
export type CharterCampaignStatus = 'draft' | 'ready' | 'sent' | 'cancelled';

export interface CharterSubscriberRecord {
  id: string;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  preferredChannels: Array<'email' | 'sms'>;
  preferredDays: string[];
  isSubscribed: boolean;
  optInAt: string;
  optInSource: CharterOptInSource;
  unsubscribedAt: string | null;
  unsubscribeToken?: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CharterSubscribePayload {
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  preferredChannels?: Array<'email' | 'sms'>;
  preferredDays?: string[];
  optInSource?: CharterOptInSource;
  consentAccepted: boolean;
}

export interface CharterLowOccupancySlot {
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  bookedPlayers: number;
  remainingSpots: number;
  occupancyPercent: number;
}

export interface CharterCampaignRecord {
  id: string;
  title: string;
  targetDate: string; // YYYY-MM-DD
  targetStartTime: string; // HH:mm
  targetEndTime: string | null; // HH:mm
  availableSpots: number;
  promoCode: string | null;
  offerPriceTtc: number | null; // TTC (HT = TTC / (1 + TVA/100))
  messageTemplate: string;
  channel: CharterChannel;
  recipientsCount: number;
  status: CharterCampaignStatus;
  sentAt: string | null;
  createdByEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCharterCampaignPayload {
  title?: string;
  targetDate: string; // YYYY-MM-DD
  targetStartTime: string; // HH:mm
  targetEndTime?: string | null; // HH:mm
  availableSpots?: number;
  promoCode?: string | null;
  offerPriceTtc?: number | null; // TTC
  messageTemplate?: string;
  channel?: CharterChannel;
  status?: 'draft' | 'ready';
}

