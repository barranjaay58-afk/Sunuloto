import React, { useState } from 'react';
import {
  doc,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gift,
  Lock,
  ShieldCheck,
  Ticket as TicketIcon,
  Wallet,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_DRAW_STATE,
  DrawState,
  Ticket,
  UserProfile,
} from '../types';
import { buildPaymentProofWhatsAppUrl } from '../utils/whatsapp';

interface BuyTicketViewProps {
  profile: UserProfile;
  drawState: DrawState;
  initialPendingTickets?: Ticket[];
  onBack: () => void;
  onPaymentCompleted: () => void;
  onViewAccount: () => void;
}

const WAVE_PAYMENT_LINKS: Record<1 | 2 | 5, string> = {
  1: 'https://pay.wave.com/m/M_sn_Fkrgzf7FfKZ4/c/sn/?amount=500',
  2: 'https://pay.wave.com/m/M_sn_Fkrgzf7FfKZ4/c/sn/?amount=1000',
  5: 'https://pay.wave.com/m/M_sn_Fkrgzf7FfKZ4/c/sn/?amount=2500',
};

const QUANTITY_OPTIONS = [
  {
    qty: 1 as const,
    price: '500 FCFA',
    amount: 500,
    label: '1 Ticket',
    buttonText: 'PAYER 500 FCFA AVEC WAVE 🔒',
    waveUrl: WAVE_PAYMENT_LINKS[1],
  },
  {
    qty: 2 as const,
    price: '1.000 FCFA',
    amount: 1000,
    label: '2 Tickets',
    buttonText: 'PAYER 1.000 FCFA AVEC WAVE 🔒',
    waveUrl: WAVE_PAYMENT_LINKS[2],
  },
  {
    qty: 5 as const,
    price: '2.500 FCFA',
    amount: 2500,
    label: '5 Tickets',
    buttonText: 'PAYER 2.500 FCFA AVEC WAVE 🔒',
    waveUrl: WAVE_PAYMENT_LINKS[5],
  },
];

function getWaveUrlForCount(count: number): string {
  if (count === 2) return WAVE_PAYMENT_LINKS[2];
  if (count === 5) return WAVE_PAYMENT_LINKS[5];
  if (count === 1) return WAVE_PAYMENT_LINKS[1];
  return `https://pay.wave.com/m/M_sn_Fkrgzf7FfKZ4/c/sn/?amount=${count * 500}`;
}

function getWaveButtonTextForCount(count: number): string {
  const formatted = (count * 500).toLocaleString('fr-FR').replace(/\s/g, '.');
  return `PAYER ${formatted} FCFA AVEC WAVE 🔒`;
}

export const BuyTicketView: React.FC<BuyTicketViewProps> = ({
  profile,
  drawState,
  initialPendingTickets = [],
  onBack,
  onViewAccount,
}) => {
  const [quantity, setQuantity] = useState<1 | 2 | 5>(1);
  const [pendingTickets, setPendingTickets] = useState<Ticket[]>(initialPendingTickets);
  const [paidWithBalanceTickets, setPaidWithBalanceTickets] = useState<Ticket[]>([]);
  const [freeRedeemedTicket, setFreeRedeemedTicket] = useState<Ticket | null>(null);
  const [step, setStep] = useState<
    'select' | 'wave' | 'submitted' | 'balance_paid' | 'loyalty_confirm' | 'loyalty_paid'
  >(initialPendingTickets.length > 0 ? 'wave' : 'select');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const balanceFcfa = profile.balanceFcfa || 0;
  const freeTicketsAvailable = profile.freeTicketsAvailable || 0;
  const remaining = Math.max(0, drawState.maxTickets - drawState.soldCount);
  const selectedOption =
    QUANTITY_OPTIONS.find((o) => o.qty === quantity) || QUANTITY_OPTIONS[0];
  const cannotBuySelected = loading || remaining <= 0 || quantity > remaining;
  const canPayWithBalance = !cannotBuySelected && balanceFcfa >= selectedOption.amount;
  const canRedeemFreeTicket = !loading && remaining > 0 && freeTicketsAvailable >= 1;

  const formatTicketCode = (num: number) => `#${String(num).padStart(3, '0')}`;

  const handleCreatePendingOnWaveOpen = async () => {
    setError('');
    if (remaining <= 0) {
      setError('Tous les tickets de ce tirage ont déjà été vendus.');
      return;
    }
    if (quantity > remaining) {
      setError(`Il ne reste que ${remaining} ticket(s) disponible(s) pour ce tirage.`);
      return;
    }

    setLoading(true);
    const drawRef = doc(db, 'draws', 'current');
    let startNumber = 13;

    try {
      startNumber = await runTransaction(db, async (tx) => {
        const snap = await tx.get(drawRef);
        if (!snap.exists()) {
          const baseNext = DEFAULT_DRAW_STATE.nextTicketNumber;
          tx.set(drawRef, {
            drawId: 'current',
            title: DEFAULT_DRAW_STATE.title,
            drawSchedule: DEFAULT_DRAW_STATE.drawSchedule,
            soldCount: DEFAULT_DRAW_STATE.soldCount,
            nextTicketNumber: baseNext + quantity,
            maxTickets: DEFAULT_DRAW_STATE.maxTickets,
            waveMerchantUrl: DEFAULT_DRAW_STATE.waveMerchantUrl,
            lastDrawWinners: DEFAULT_DRAW_STATE.lastDrawWinners,
            updatedAt: serverTimestamp(),
          });
          return baseNext;
        } else {
          const currentData = snap.data() as DrawState;
          const nextNum = currentData.nextTicketNumber || 13;
          tx.update(drawRef, {
            nextTicketNumber: nextNum + quantity,
            updatedAt: serverTimestamp(),
          });
          return nextNum;
        }
      });
    } catch (err) {
      setLoading(false);
      handleFirestoreError(err, OperationType.WRITE, 'draws/current');
    }

    const batch = writeBatch(db);
    const created: Ticket[] = [];
    const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
    const waveRefCode = `WAVE-SL-${startNumber}-${suffix}`;

    for (let i = 0; i < quantity; i++) {
      const ticketNumber = startNumber + i;
      const ticketCode = formatTicketCode(ticketNumber);
      const ticketId = `ticket_${ticketNumber}_${Date.now()}_${i}`;
      const newTicket: Ticket = {
        ticketId,
        ticketNumber,
        ticketCode,
        userId: profile.uid,
        ownerName: profile.fullName.slice(0, 100),
        ownerCountry: profile.country,
        ownerWhatsapp: profile.whatsapp.slice(0, 25),
        ownerEmail: profile.email.slice(0, 150),
        drawId: 'current',
        drawLabel: 'Tirage Dimanche 20h',
        priceFcfa: 500,
        batchSize: quantity,
        batchTotalFcfa: quantity * 500,
        status: 'pending',
        paymentMethod: 'wave',
        waveReference: waveRefCode,
        winnerRank: 0,
      };

      batch.set(doc(db, 'tickets', ticketId), {
        ...newTicket,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push(newTicket);
    }

    try {
      await batch.commit();
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (idToken) {
          await fetch('/api/whatsapp/register-pending', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              tickets: created.map((t) => ({
                ticketId: t.ticketId,
                ticketCode: t.ticketCode,
                ownerName: t.ownerName,
                ownerCountry: t.ownerCountry,
                ownerWhatsapp: t.ownerWhatsapp,
              })),
            }),
          });
        }
      } catch {
        // Non-blocking sync for server reminder scheduler
      }
      setPendingTickets(created);
      setStep('wave');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'tickets');
    } finally {
      setLoading(false);
    }
  };

  // Anti-Fraud: Clicking "J'AI PAYÉ" NEVER marks as 'paid'. It sets status = 'verifying' for Admin check!
  const handleMarkPaymentClaimed = async () => {
    if (pendingTickets.length === 0) return;
    setError('');
    setLoading(true);

    try {
      const batch = writeBatch(db);
      for (const t of pendingTickets) {
        batch.update(doc(db, 'tickets', t.ticketId), {
          status: 'verifying',
          paymentClaimedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setStep('submitted');
    } catch (err) {
      setLoading(false);
      handleFirestoreError(err, OperationType.UPDATE, 'tickets');
    } finally {
      setLoading(false);
    }
  };

  // Pay directly with referral wallet balance (500 FCFA per ticket, enforced 1-to-1 in firestore.rules)
  const handlePayWithBalance = async () => {
    setError('');
    if (remaining <= 0 || quantity > remaining) {
      setError('Plus assez de tickets disponibles pour ce tirage.');
      return;
    }
    if (balanceFcfa < selectedOption.amount) {
      setError('Solde insuffisant pour acheter ce nombre de tickets.');
      return;
    }

    setLoading(true);
    const createdPaid: Ticket[] = [];
    const drawRef = doc(db, 'draws', 'current');
    const userRef = doc(db, 'users', profile.uid);

    try {
      for (let i = 0; i < quantity; i++) {
        const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
        const createdTicket = await runTransaction(db, async (tx) => {
          const drawSnap = await tx.get(drawRef);
          const userSnap = await tx.get(userRef);

          if (!userSnap.exists()) {
            throw new Error('Profil utilisateur introuvable.');
          }
          const currentBalance = (userSnap.data().balanceFcfa as number) || 0;
          if (currentBalance < 500) {
            throw new Error('Solde insuffisant (minimum 500 FCFA par ticket).');
          }

          const currentDraw = drawSnap.exists()
            ? (drawSnap.data() as DrawState)
            : DEFAULT_DRAW_STATE;
          const ticketNumber = currentDraw.nextTicketNumber || 13;
          const ticketCode = formatTicketCode(ticketNumber);
          const ticketId = `ticket_${ticketNumber}_${Date.now()}_${i}`;
          const refCode = `BAL-SL-${ticketNumber}-${suffix}`;

          const ticketObj: Ticket = {
            ticketId,
            ticketNumber,
            ticketCode,
            userId: profile.uid,
            ownerName: profile.fullName.slice(0, 100),
            ownerCountry: profile.country,
            ownerWhatsapp: profile.whatsapp.slice(0, 25),
            ownerEmail: profile.email.slice(0, 150),
            drawId: 'current',
            drawLabel: 'Tirage Dimanche 20h',
            priceFcfa: 500,
            batchSize: 1,
            batchTotalFcfa: 500,
            status: 'paid',
            paymentMethod: 'balance',
            waveReference: refCode,
            winnerRank: 0,
          };

          tx.set(doc(db, 'tickets', ticketId), {
            ...ticketObj,
            paidAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const currentLoyalty = (userSnap.data().loyaltyCount as number) || 0;
          const currentFree = (userSnap.data().freeTicketsAvailable as number) || 0;
          const nextLoyalty = currentLoyalty < 4 ? currentLoyalty + 1 : 0;
          const nextFree = currentLoyalty >= 4 ? currentFree + 1 : currentFree;

          tx.update(userRef, {
            balanceFcfa: currentBalance - 500,
            loyaltyCount: nextLoyalty,
            freeTicketsAvailable: nextFree,
            lastBalanceTicketId: ticketId,
            updatedAt: serverTimestamp(),
          });

          if (!drawSnap.exists()) {
            tx.set(drawRef, {
              drawId: 'current',
              title: DEFAULT_DRAW_STATE.title,
              drawSchedule: DEFAULT_DRAW_STATE.drawSchedule,
              soldCount: DEFAULT_DRAW_STATE.soldCount,
              nextTicketNumber: ticketNumber + 1,
              maxTickets: DEFAULT_DRAW_STATE.maxTickets,
              waveMerchantUrl: DEFAULT_DRAW_STATE.waveMerchantUrl,
              lastDrawWinners: DEFAULT_DRAW_STATE.lastDrawWinners,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.update(drawRef, {
              soldCount: Math.min(
                currentDraw.maxTickets,
                (currentDraw.soldCount || 12) + 1
              ),
              nextTicketNumber: ticketNumber + 1,
              updatedAt: serverTimestamp(),
            });
          }

          return ticketObj;
        });

        createdPaid.push(createdTicket);
      }

      setPaidWithBalanceTickets(createdPaid);
      setStep('balance_paid');
    } catch (err) {
      if (err instanceof Error && err.message.includes('Solde insuffisant')) {
        setError(err.message);
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'tickets');
      }
    } finally {
      setLoading(false);
    }
  };

  // Redeem 1 free loyalty ticket (price = 0 FCFA, directly status = 'paid')
  const handleRedeemFreeTicket = async () => {
    setError('');
    if (remaining <= 0) {
      setError('Plus de tickets disponibles pour ce tirage.');
      return;
    }
    if (freeTicketsAvailable < 1) {
      setError('Aucun ticket gratuit Fidélité disponible.');
      return;
    }

    setLoading(true);
    const drawRef = doc(db, 'draws', 'current');
    const userRef = doc(db, 'users', profile.uid);
    const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();

    try {
      const redeemedTicket = await runTransaction(db, async (tx) => {
        const drawSnap = await tx.get(drawRef);
        const userSnap = await tx.get(userRef);

        if (!userSnap.exists()) {
          throw new Error('Profil utilisateur introuvable.');
        }
        const currentFree = (userSnap.data().freeTicketsAvailable as number) || 0;
        if (currentFree < 1) {
          throw new Error('Aucun ticket gratuit Fidélité disponible.');
        }

        const currentDraw = drawSnap.exists()
          ? (drawSnap.data() as DrawState)
          : DEFAULT_DRAW_STATE;
        const ticketNumber = currentDraw.nextTicketNumber || 13;
        const ticketCode = formatTicketCode(ticketNumber);
        const ticketId = `ticket_${ticketNumber}_${Date.now()}_FID`;
        const refCode = `FID-SL-${ticketNumber}-${suffix}`;

        const ticketObj: Ticket = {
          ticketId,
          ticketNumber,
          ticketCode,
          userId: profile.uid,
          ownerName: profile.fullName.slice(0, 100),
          ownerCountry: profile.country,
          ownerWhatsapp: profile.whatsapp.slice(0, 25),
          ownerEmail: profile.email.slice(0, 150),
          drawId: 'current',
          drawLabel: 'Tirage Dimanche 20h',
          priceFcfa: 0,
          batchSize: 1,
          batchTotalFcfa: 0,
          status: 'paid',
          paymentMethod: 'loyalty',
          waveReference: refCode,
          winnerRank: 0,
        };

        tx.set(doc(db, 'tickets', ticketId), {
          ...ticketObj,
          paidAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.update(userRef, {
          freeTicketsAvailable: currentFree - 1,
          lastLoyaltyTicketId: ticketId,
          updatedAt: serverTimestamp(),
        });

        if (!drawSnap.exists()) {
          tx.set(drawRef, {
            drawId: 'current',
            title: DEFAULT_DRAW_STATE.title,
            drawSchedule: DEFAULT_DRAW_STATE.drawSchedule,
            soldCount: DEFAULT_DRAW_STATE.soldCount,
            nextTicketNumber: ticketNumber + 1,
            maxTickets: DEFAULT_DRAW_STATE.maxTickets,
            waveMerchantUrl: DEFAULT_DRAW_STATE.waveMerchantUrl,
            lastDrawWinners: DEFAULT_DRAW_STATE.lastDrawWinners,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(drawRef, {
            soldCount: Math.min(
              currentDraw.maxTickets,
              (currentDraw.soldCount || 12) + 1
            ),
            nextTicketNumber: ticketNumber + 1,
            updatedAt: serverTimestamp(),
          });
        }

        return ticketObj;
      });

      setFreeRedeemedTicket(redeemedTicket);
      setStep('loyalty_paid');
    } catch (err) {
      if (err instanceof Error && err.message.includes('Aucun ticket gratuit')) {
        setError(err.message);
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'tickets');
      }
    } finally {
      setLoading(false);
    }
  };

  const totalPendingAmount = pendingTickets.length * 500;
  const pendingWaveUrl = getWaveUrlForCount(pendingTickets.length);
  const pendingWaveButtonText = getWaveButtonTextForCount(pendingTickets.length);

  return (
    <main className="max-w-2xl mx-auto px-4 py-8 sm:py-12">
      <button
        type="button"
        onClick={onBack}
        className="min-h-[44px] inline-flex items-center gap-2 text-sm font-semibold text-gray-300 hover:text-white mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Retour</span>
      </button>

      {step === 'select' ? (
        <div className="rounded-3xl border-2 border-[#FFD700]/50 bg-[#161627] p-6 sm:p-8 shadow-2xl space-y-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              🎟️ Choisis tes tickets
            </h1>
            <p className="text-sm text-gray-300 mt-1.5">
              Plus tu as de tickets, plus tu augmentes tes chances de gagner 20.000 FCFA ce dimanche.
            </p>
          </div>

          {error && (
            <div className="rounded-2xl bg-red-500/15 border border-red-500/50 p-4 flex items-start gap-2.5 text-sm text-red-200 font-semibold">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Choix 1, 2, 5 */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {QUANTITY_OPTIONS.map((opt) => {
              const active = quantity === opt.qty;
              const disabled = opt.qty > remaining && remaining > 0;
              return (
                <button
                  key={opt.qty}
                  type="button"
                  disabled={disabled}
                  onClick={() => setQuantity(opt.qty)}
                  className={`min-h-[88px] rounded-2xl p-4 text-left border-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    active
                      ? 'border-[#FFD700] bg-[#FFD700]/15 text-white'
                      : 'border-white/15 bg-[#0f0f1a] text-gray-200 hover:border-white/30'
                  }`}
                >
                  <p className="text-base font-extrabold text-white">{opt.label}</p>
                  <p className="text-xl font-extrabold text-[#FFD700] mt-1 tabular-nums">
                    {opt.price}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Récapitulatif */}
          <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-4 space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-gray-400">Joueur</span>
              <span className="font-bold text-white">{profile.fullName}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">WhatsApp pour le gain</span>
              <span className="font-bold text-white tabular-nums">{profile.whatsapp}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">💰 Mon Solde</span>
              <span className="font-extrabold text-emerald-300 tabular-nums">
                {balanceFcfa.toLocaleString('fr-FR')} FCFA
              </span>
            </div>
            {freeTicketsAvailable > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-gray-400">🎁 Fidélité</span>
                <span className="font-extrabold text-[#FFD700] tabular-nums">
                  {freeTicketsAvailable} ticket(s) GRATUIT(S) disponible(s)
                </span>
              </div>
            )}
            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <span className="text-gray-200 font-semibold">Total à payer</span>
              <span className="text-xl font-extrabold text-[#FFD700] tabular-nums">
                {selectedOption.price}
              </span>
            </div>
          </div>

          {/* Bouton Ticket Gratuit Fidélité + Bouton Solde + Bouton Wave Business */}
          <div className="space-y-3">
            {canRedeemFreeTicket && (
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setError('');
                  setStep('loyalty_confirm');
                }}
                className="w-full min-h-[60px] rounded-2xl bg-gradient-to-r from-[#25D366] via-[#34d399] to-[#FFD700] text-[#072613] font-extrabold text-base sm:text-lg px-6 py-4 hover:brightness-105 disabled:opacity-60 transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#25D366]/20 cursor-pointer"
              >
                <Gift className="w-5 h-5 shrink-0" />
                <span>🎁 UTILISER MON TICKET GRATUIT</span>
              </button>
            )}

            {canPayWithBalance && (
              <button
                type="button"
                disabled={loading}
                onClick={handlePayWithBalance}
                className="w-full min-h-[60px] rounded-2xl bg-gradient-to-r from-[#FFD700] to-[#ffdf2b] text-[#0f0f1a] font-extrabold text-base sm:text-lg px-6 py-4 hover:brightness-105 disabled:opacity-60 transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#FFD700]/20 cursor-pointer"
              >
                <Wallet className="w-5 h-5 shrink-0" />
                <span>
                  {loading
                    ? 'Paiement en cours...'
                    : 'PAYER AVEC MON SOLDE 💰'}
                </span>
              </button>
            )}

            {cannotBuySelected ? (
              <button
                type="button"
                disabled
                className="w-full min-h-[60px] rounded-2xl bg-[#1DC8FF] text-[#061826] font-extrabold text-base sm:text-lg px-6 py-4 opacity-50 cursor-not-allowed flex items-center justify-center gap-2"
              >
                <Lock className="w-5 h-5" />
                <span>
                  {loading ? 'Préparation du ticket...' : selectedOption.buttonText}
                </span>
              </button>
            ) : (
              <a
                href={selectedOption.waveUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  void handleCreatePendingOnWaveOpen();
                }}
                className="w-full min-h-[60px] rounded-2xl bg-[#1DC8FF] text-[#061826] font-extrabold text-base sm:text-lg px-6 py-4 hover:brightness-105 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-5 h-5 shrink-0" />
                <span>{selectedOption.buttonText}</span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </a>
            )}

            <p className="text-center text-xs sm:text-sm font-bold text-sky-200 flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#1DC8FF] shrink-0" />
              <span>🔒 Paiement sécurisé par Wave - Bénéficiaire : HOFF TECH GROUPE</span>
            </p>
          </div>
        </div>
      ) : step === 'wave' ? (
        <div className="rounded-3xl border-2 border-[#1DC8FF]/60 bg-[#161627] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-amber-300">
                Statut actuel : En attente 🟡
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
                Finalise ton paiement Wave
              </h1>
              <p className="text-xs sm:text-sm text-gray-300 mt-1">
                Une fois le paiement effectué sur Wave (HOFF TECH GROUPE), reviens ici et clique sur « J&apos;AI PAYÉ ».
              </p>
            </div>
            <TicketIcon className="w-8 h-8 text-[#FFD700] shrink-0" />
          </div>

          {error && (
            <div className="rounded-2xl bg-red-500/15 border border-red-500/50 p-4 flex items-start gap-2.5 text-sm text-red-200 font-semibold">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Tickets en attente */}
          <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-4 space-y-3">
            <p className="text-xs font-semibold text-gray-400">
              Ticket(s) réservé(s) ({pendingTickets.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {pendingTickets.map((t) => (
                <span
                  key={t.ticketId}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/50 text-amber-300 font-mono font-extrabold text-sm tabular-nums"
                >
                  TICKET {t.ticketCode} • En attente 🟡
                </span>
              ))}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-white/10 text-sm">
              <span className="text-gray-300">Montant Wave à régler</span>
              <span className="text-xl font-extrabold text-[#FFD700] tabular-nums">
                {totalPendingAmount.toLocaleString('fr-FR')} FCFA
              </span>
            </div>
            <p className="text-xs text-gray-400 font-mono">
              Référence : {pendingTickets[0]?.waveReference}
            </p>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={handleMarkPaymentClaimed}
              className="w-full min-h-[60px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-base sm:text-lg px-6 py-4 hover:bg-[#ffe138] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Clock className="w-5 h-5" />
              <span>{loading ? 'Envoi en cours...' : "J'AI PAYÉ"}</span>
            </button>

            <a
              href={pendingWaveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[52px] rounded-2xl bg-[#1DC8FF] text-[#061826] font-extrabold text-sm sm:text-base px-6 py-3 hover:brightness-105 transition-all flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>{pendingWaveButtonText}</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>

            <p className="text-center text-xs sm:text-sm font-bold text-sky-200">
              🔒 Paiement sécurisé par Wave - Bénéficiaire : HOFF TECH GROUPE
            </p>

            <button
              type="button"
              onClick={onViewAccount}
              className="w-full min-h-[44px] rounded-2xl bg-white/5 border border-white/10 text-gray-300 hover:text-white text-sm font-semibold px-4 py-2.5 transition-colors cursor-pointer"
            >
              Voir mes tickets dans Mon Compte
            </button>
          </div>
        </div>
      ) : step === 'loyalty_confirm' ? (
        <div className="rounded-3xl border-2 border-[#FFD700] bg-[#161627] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#FFD700]/15 border border-[#FFD700]/50 text-[#FFD700] text-xs sm:text-sm font-extrabold">
            <Gift className="w-4 h-4 shrink-0" />
            <span>CARTE FIDÉLITÉ 5/5 — TICKET CADEAU</span>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              🎁 Confirme ton ticket gratuit
            </h1>
            <p className="text-sm text-gray-300 mt-1.5">
              Aucun paiement Wave requis. Ton ticket passe directement en Payé ✅ pour le tirage de dimanche 20h GMT !
            </p>
          </div>

          {error && (
            <div className="rounded-2xl bg-red-500/15 border border-red-500/50 p-4 flex items-start gap-2.5 text-sm text-red-200 font-semibold">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-5 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-gray-400">Joueur</span>
              <span className="font-bold text-white">{profile.fullName}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-gray-400">Numéro attribué</span>
              <span className="font-mono font-extrabold text-lg text-[#FFD700] tabular-nums">
                TICKET {formatTicketCode(drawState.nextTicketNumber || 13)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <span className="text-gray-200 font-semibold">Prix à payer</span>
              <span className="text-xl font-extrabold text-emerald-300 tabular-nums">
                0 FCFA (GRATUIT 🎁)
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={handleRedeemFreeTicket}
              className="w-full min-h-[60px] rounded-2xl bg-gradient-to-r from-[#FFD700] to-[#ffdf2b] text-[#0f0f1a] font-extrabold text-base sm:text-lg px-6 py-4 hover:brightness-105 disabled:opacity-60 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Gift className="w-5 h-5 shrink-0" />
              <span>
                {loading
                  ? 'Validation en cours...'
                  : 'CONFIRMER MON TICKET GRATUIT (0 FCFA) 🎁'}
              </span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => setStep('select')}
              className="w-full min-h-[46px] rounded-2xl bg-white/5 border border-white/10 text-gray-300 hover:text-white text-sm font-semibold px-4 py-2.5 transition-colors cursor-pointer"
            >
              Retour aux choix de paiement
            </button>
          </div>
        </div>
      ) : step === 'loyalty_paid' && freeRedeemedTicket ? (
        <div className="rounded-3xl border-2 border-[#FFD700] bg-gradient-to-br from-[#2a220e] via-[#18182b] to-[#121221] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 text-xs sm:text-sm font-extrabold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Ticket Fidélité GRATUIT (0 FCFA) — Payé ✅</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#FFD700]">
            🎉 Ton ticket gratuit est validé !
          </h1>

          <div className="rounded-2xl bg-[#0f0f1a] border border-[#FFD700]/40 p-5 space-y-2">
            <p className="text-xs font-semibold text-gray-400">Ton ticket cadeau validé pour le tirage :</p>
            <div className="flex items-center justify-between">
              <span className="px-4 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-mono font-extrabold text-lg">
                TICKET {freeRedeemedTicket.ticketCode} ✅
              </span>
              <span className="text-sm font-extrabold text-[#FFD700]">0 FCFA 🎁</span>
            </div>
            <p className="text-xs text-gray-300 pt-2">
              Ton compteur Fidélité repart maintenant pour le prochain ticket gratuit !
            </p>
          </div>

          <button
            type="button"
            onClick={onViewAccount}
            className="w-full min-h-[56px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-base px-6 py-4 hover:bg-[#ffe138] transition-colors cursor-pointer"
          >
            Voir mes tickets dans Mon Compte
          </button>
        </div>
      ) : step === 'balance_paid' ? (
        <div className="rounded-3xl border-2 border-emerald-500/60 bg-[#161627] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 text-xs sm:text-sm font-extrabold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Payé avec ton Solde ✅ — Ticket(s) validé(s) pour le tirage !</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            Félicitations ! Ton ticket est validé ✅
          </h1>

          <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-4 space-y-2">
            <p className="text-xs font-semibold text-gray-400">Tickets payés avec ton Solde :</p>
            <div className="flex flex-wrap gap-2">
              {paidWithBalanceTickets.map((t) => (
                <span
                  key={t.ticketId}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-mono font-extrabold text-sm"
                >
                  TICKET {t.ticketCode} ✅
                </span>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onViewAccount}
            className="w-full min-h-[56px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-base px-6 py-4 hover:bg-[#ffe138] transition-colors cursor-pointer"
          >
            Voir mes tickets dans Mon Compte
          </button>
        </div>
      ) : (
        /* Step 3: Anti-fraud confirmation message (NEVER auto-paid) */
        <div className="rounded-3xl border-2 border-amber-400/60 bg-[#161627] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-amber-500/15 border border-amber-400/50 text-amber-300 text-xs sm:text-sm font-extrabold">
            <span>🟡 EN ATTENTE DE VÉRIFICATION - L&apos;admin vérifie ton paiement Wave</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            Demande de vérification envoyée !
          </h1>

          <div className="rounded-2xl bg-amber-500/10 border border-amber-400/40 p-5 text-sm sm:text-base text-amber-100 leading-relaxed font-medium">
            Merci ! On vérifie ton paiement Wave <strong>HOFF TECH GROUPE</strong> dans quelques minutes. Ton ticket passera en <strong>Payé ✅</strong> dès que c&apos;est confirmé. <strong>Ne paie pas 2 fois.</strong>
          </div>

          <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-4 space-y-2">
            <p className="text-xs font-semibold text-gray-400">Tickets concernés :</p>
            <div className="flex flex-wrap gap-2">
              {pendingTickets.map((t) => (
                <span
                  key={t.ticketId}
                  className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono font-bold text-sm"
                >
                  TICKET {t.ticketCode}
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <a
              href={buildPaymentProofWhatsAppUrl(
                pendingTickets.map((t) => t.ticketCode),
                totalPendingAmount
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[56px] rounded-2xl bg-[#25D366] text-[#072613] font-extrabold text-base px-6 py-3.5 hover:brightness-105 transition-all flex items-center justify-center gap-2"
            >
              <span>📲 Envoyer preuve sur WhatsApp</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>

            <button
              type="button"
              onClick={onViewAccount}
              className="w-full min-h-[56px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-base px-6 py-4 hover:bg-[#ffe138] transition-colors cursor-pointer"
            >
              Voir mes tickets dans Mon Compte
            </button>
          </div>
        </div>
      )}
    </main>
  );
};
