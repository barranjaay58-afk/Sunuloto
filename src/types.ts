export type Country =
  | 'Sénégal'
  | "Côte d'Ivoire"
  | 'Mali'
  | 'Guinée'
  | 'Burkina Faso'
  | 'Togo'
  | 'Bénin'
  | 'Cameroun';

export interface CountryOption {
  name: Country;
  shortName: string;
  flag: string;
  dialPrefix: string;
}

export const COUNTRIES: CountryOption[] = [
  { name: 'Sénégal', shortName: 'Sénégal', flag: '🇸🇳', dialPrefix: '+221' },
  { name: "Côte d'Ivoire", shortName: "Côte d'Ivoire", flag: '🇨🇮', dialPrefix: '+225' },
  { name: 'Mali', shortName: 'Mali', flag: '🇲🇱', dialPrefix: '+223' },
  { name: 'Guinée', shortName: 'Guinée', flag: '🇬🇳', dialPrefix: '+224' },
  { name: 'Burkina Faso', shortName: 'Burkina', flag: '🇧🇫', dialPrefix: '+226' },
  { name: 'Togo', shortName: 'Togo', flag: '🇹🇬', dialPrefix: '+228' },
  { name: 'Bénin', shortName: 'Bénin', flag: '🇧🇯', dialPrefix: '+229' },
  { name: 'Cameroun', shortName: 'Cameroun', flag: '🇨🇲', dialPrefix: '+237' },
];

export function getCountryFlag(country: string): string {
  const found = COUNTRIES.find((c) => c.name === country || c.shortName === country);
  return found ? found.flag : '🌍';
}

export interface ReferralHistoryItem {
  id: string;
  amountFcfa: number;
  message: string;
  createdAtIso: string;
}

export interface UserProfile {
  uid: string;
  fullName: string;
  country: Country;
  whatsapp: string;
  email: string;
  balanceFcfa?: number;
  referralCode?: string;
  referredByUid?: string | null;
  referredByCode?: string | null;
  referralProgress?: number;
  totalReferrals?: number;
  referralCreditAwarded?: boolean;
  referralHistory?: ReferralHistoryItem[];
  loyaltyCount?: number;
  freeTicketsAvailable?: number;
  lastBalanceTicketId?: string | null;
  lastLoyaltyTicketId?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function generateReferralCode(uid: string): string {
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hashPart = (hash >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
  const prefix = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4).padEnd(4, 'X');
  return `SUNU${prefix}${hashPart}`;
}

export type TicketStatus = 'pending' | 'verifying' | 'paid' | 'rejected';

export interface Ticket {
  ticketId: string;
  ticketNumber: number;
  ticketCode: string;
  userId: string;
  ownerName: string;
  ownerCountry: Country;
  ownerWhatsapp: string;
  ownerEmail: string;
  drawId: string;
  drawLabel: string;
  priceFcfa: number;
  batchSize?: number;
  batchTotalFcfa?: number;
  status: TicketStatus;
  paymentMethod: 'wave' | 'balance' | 'loyalty';
  waveReference: string;
  winnerRank: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  paymentClaimedAt?: unknown;
  paidAt?: unknown;
}

export interface LastDrawWinner {
  name: string;
  cityOrCountry: string;
  flag: string;
  prizeFcfa: string;
  ticketCode: string;
}

export interface DrawState {
  drawId: string;
  title: string;
  drawSchedule: string;
  soldCount: number;
  nextTicketNumber: number;
  maxTickets: number;
  waveMerchantUrl: string;
  lastDrawWinners: LastDrawWinner[];
  updatedAt?: unknown;
}

export type AppView = 'home' | 'login' | 'register' | 'account' | 'buy' | 'admin' | 'about' | 'terms';

export const DEFAULT_DRAW_STATE: DrawState = {
  drawId: 'current',
  title: 'GROS LOTO DE DIMANCHE',
  drawSchedule: 'Dimanche à 20h GMT',
  soldCount: 12,
  nextTicketNumber: 13,
  maxTickets: 100,
  waveMerchantUrl: 'https://pay.wave.com/m/M_sn_Fkrgzf7FfKZ4/c/sn/',
  lastDrawWinners: [
    {
      name: 'Awa D.',
      cityOrCountry: 'Dakar',
      flag: '🇸🇳',
      prizeFcfa: '20.000 FCFA',
      ticketCode: '#041',
    },
    {
      name: 'Yao K.',
      cityOrCountry: 'Abidjan',
      flag: '🇨🇮',
      prizeFcfa: '5.000 FCFA',
      ticketCode: '#012',
    },
    {
      name: 'Aminata C.',
      cityOrCountry: 'Bamako',
      flag: '🇲🇱',
      prizeFcfa: '2.000 FCFA',
      ticketCode: '#078',
    },
  ],
};

export const ADMIN_EMAIL = 'barranjaay58@gmail.com';
