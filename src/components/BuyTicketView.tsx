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
  ExternalLink,
  Lock,
  ShieldCheck,
  Ticket as TicketIcon,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_DRAW_STATE,
  DrawState,
  Ticket,
  UserProfile,
} from '../types';

interface BuyTicketViewProps {
  profile: UserProfile;
  drawState: DrawState;
  initialPendingTickets?: Ticket[];
  onBack: () => void;
  onPaymentCompleted: () => void;
  onViewAccount: () => void;
}

const QUANTITY_OPTIONS = [
  { qty: 1, price: '500 FCFA', amount: 500, label: '1 Ticket' },
  { qty: 2, price: '1.000 FCFA', amount: 1000, label: '2 Tickets' },
  { qty: 5, price: '2.500 FCFA', amount: 2500, label: '5 Tickets' },
] as const;

export const BuyTicketView: React.FC<BuyTicketViewProps> = ({
  profile,
  drawState,
  initialPendingTickets = [],
  onBack,
  onPaymentCompleted,
  onViewAccount,
}) => {
  const [quantity, setQuantity] = useState<1 | 2 | 5>(1);
  const [pendingTickets, setPendingTickets] = useState<Ticket[]>(initialPendingTickets);
  const [step, setStep] = useState<'select' | 'wave'>(
    initialPendingTickets.length > 0 ? 'wave' : 'select'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const remaining = Math.max(0, drawState.maxTickets - drawState.soldCount);
  const selectedOption =
    QUANTITY_OPTIONS.find((o) => o.qty === quantity) || QUANTITY_OPTIONS[0];

  const formatTicketCode = (num: number) => `#${String(num).padStart(3, '0')}`;

  const handleCreatePendingAndOpenWave = async () => {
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
      setPendingTickets(created);
      setStep('wave');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'tickets');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmWavePayment = async () => {
    if (pendingTickets.length === 0) return;
    setError('');
    setLoading(true);

    try {
      const batch = writeBatch(db);
      for (const t of pendingTickets) {
        batch.update(doc(db, 'tickets', t.ticketId), {
          status: 'paid',
          paidAt: serverTimestamp(),
          waveReference: t.waveReference,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      setLoading(false);
      handleFirestoreError(err, OperationType.UPDATE, 'tickets');
    }

    // Atomically increment soldCount within maxTickets
    try {
      const drawRef = doc(db, 'draws', 'current');
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(drawRef);
        if (snap.exists()) {
          const data = snap.data() as DrawState;
          const nextSold = Math.min(data.maxTickets, (data.soldCount || 12) + pendingTickets.length);
          if (nextSold > (data.soldCount || 0)) {
            tx.update(drawRef, {
              soldCount: nextSold,
              updatedAt: serverTimestamp(),
            });
          }
        }
      });
    } catch (err) {
      setLoading(false);
      handleFirestoreError(err, OperationType.UPDATE, 'draws/current');
    }

    setLoading(false);
    onPaymentCompleted();
  };

  const totalPendingAmount = pendingTickets.length * 500;
  const baseWaveUrl =
    drawState.waveMerchantUrl?.trim() || DEFAULT_DRAW_STATE.waveMerchantUrl;
  const waveExternalLink = `${baseWaveUrl}${
    baseWaveUrl.includes('?') ? '&' : '?'
  }amount=${totalPendingAmount}&ref=${encodeURIComponent(
    pendingTickets[0]?.waveReference || 'SUNULOTO'
  )}`;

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
            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <span className="text-gray-200 font-semibold">Total à payer</span>
              <span className="text-xl font-extrabold text-[#FFD700] tabular-nums">
                {selectedOption.price}
              </span>
            </div>
          </div>

          {/* Sécurité Wave */}
          <div className="rounded-2xl bg-sky-500/10 border border-sky-400/30 p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-sky-300 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-sky-100 space-y-1">
              <p className="font-bold">
                🔒 Paiement 100% sécurisé par Wave - SUNU LOTO ne voit jamais ton code secret
              </p>
              <p className="text-sky-200/80">
                Le paiement se fait sur la page officielle de Wave, jamais sur notre site, on ne stocke jamais le code secret Wave.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading || remaining <= 0}
            onClick={handleCreatePendingAndOpenWave}
            className="w-full min-h-[60px] rounded-2xl bg-[#1DC8FF] text-[#061826] font-extrabold text-base sm:text-lg px-6 py-4 hover:brightness-105 active:scale-[0.99] disabled:opacity-50 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-5 h-5" />
            <span>
              {loading ? 'Préparation du ticket...' : 'PAYER AVEC WAVE - SÉCURISÉ 🔒'}
            </span>
          </button>
        </div>
      ) : (
        <div className="rounded-3xl border-2 border-[#1DC8FF]/60 bg-[#161627] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-amber-300">
                Statut actuel : En attente 🟡
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
                Finalise ton paiement Wave Business
              </h1>
            </div>
            <TicketIcon className="w-8 h-8 text-[#FFD700] shrink-0" />
          </div>

          {error && (
            <div className="rounded-2xl bg-red-500/15 border border-red-500/50 p-4 flex items-start gap-2.5 text-sm text-red-200 font-semibold">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Tickets réservés */}
          <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-4 space-y-3">
            <p className="text-xs font-semibold text-gray-400">
              Tes numéros réservés ({pendingTickets.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {pendingTickets.map((t) => (
                <span
                  key={t.ticketId}
                  className="px-3.5 py-1.5 rounded-xl bg-[#FFD700]/15 border border-[#FFD700]/50 text-[#FFD700] font-mono font-extrabold text-sm tabular-nums"
                >
                  TICKET {t.ticketCode}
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

          {/* Notice sécurité */}
          <div className="rounded-2xl bg-sky-500/10 border border-sky-400/30 p-4 text-xs sm:text-sm text-sky-100 font-semibold">
            🔒 Paiement 100% sécurisé par Wave - SUNU LOTO ne voit jamais ton code secret
          </div>

          {/* Étapes paiement officiel Wave */}
          <div className="space-y-3">
            <a
              href={waveExternalLink}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[56px] rounded-2xl bg-[#1DC8FF] text-[#061826] font-extrabold text-base px-6 py-4 hover:brightness-105 transition-all flex items-center justify-center gap-2"
            >
              <span>1. Ouvrir la page officielle Wave 🔒</span>
              <ExternalLink className="w-4 h-4" />
            </a>

            <button
              type="button"
              disabled={loading}
              onClick={handleConfirmWavePayment}
              className="w-full min-h-[56px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-base px-6 py-4 hover:bg-[#ffe138] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>
                {loading
                  ? 'Validation en cours...'
                  : "2. J'ai payé sur Wave — Activer mon ticket ✅"}
              </span>
            </button>

            <button
              type="button"
              onClick={onViewAccount}
              className="w-full min-h-[44px] rounded-2xl bg-white/5 border border-white/10 text-gray-300 hover:text-white text-sm font-semibold px-4 py-2.5 transition-colors cursor-pointer"
            >
              Voir mes tickets dans Mon Compte (En attente 🟡)
            </button>
          </div>
        </div>
      )}
    </main>
  );
};
