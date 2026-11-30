export type FormulaType = 'session' | 'birthday';
export type PricingType = 'per_player' | 'flat_pack';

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
  isActive?: boolean;
  // Restrictions temporelles (Happy Hour / Offres spéciales)
  hasTimeRestriction?: boolean;
  allowedDaysOfWeek?: number[]; // 0 = Dimanche à 6 = Samedi (vide = tous les jours)
  allowedStartTime?: string; // ex: "18:00"
  allowedEndTime?: string; // ex: "22:00"
  validFromDate?: string; // YYYY-MM-DD
  validUntilDate?: string; // YYYY-MM-DD
}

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
}

export interface CustomerDetails {
  fullName: string;
  email: string;
  phone: string;
  notes?: string;
  childName?: string;
  childAge?: number;
}

export type PaymentStatus = 'unpaid' | 'pending_link' | 'deposit_paid' | 'paid';
export type BookingSource = 'online' | 'phone';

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
  cardBrand: string;
  last4: string;
  stripePaymentId?: string;
}

export interface BookingRecord {
  id: string;
  bookingRef: string; // Format LQT-XXXX
  formulaId: string;
  formulaName: string;
  date: string;
  timeSlot: string;
  durationTotalMinutes: number;
  playersCount: number;
  customer: CustomerDetails;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  addons: BookingAddonSelection[];
  totalAmount: number;
  depositAmount: number;
  paidAmount: number;
  paymentStatus: PaymentStatus;
  source: BookingSource;
  stripePaymentId: string;
  stripeCardBrand: string;
  stripeLast4: string;
  checkInStatus: 'pending' | 'checked_in';
  checkInTime?: string;
  createdAt: string;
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

