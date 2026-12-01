import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  CheckSquare,
  Dices,
  ExternalLink,
  Search,
  Settings,
  ShieldAlert,
  Square,
  Trophy,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DrawState,
  getCountryFlag,
  LastDrawWinner,
  Ticket,
} from '../types';

interface AdminViewProps {
  drawState: DrawState;
  isVerifiedAdmin: boolean;
  userEmail: string | null;
  emailVerified: boolean;
}

export const AdminView: React.FC<AdminViewProps> = ({
  drawState,
  isVerifiedAdmin,
  userEmail,
  emailVerified,
}) => {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [drawnWinners, setDrawnWinners] = useState<Ticket[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [savingWinners, setSavingWinners] = useState(false);
  const [waveUrlInput, setWaveUrlInput] = useState(drawState.waveMerchantUrl || '');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    setWaveUrlInput(drawState.waveMerchantUrl || '');
  }, [drawState.waveMerchantUrl]);

  useEffect(() => {
    if (!isVerifiedAdmin) {
      setLoading(false);
      return;
    }

    const q = collection(db, 'tickets');
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => d.data() as Ticket)
          .sort((a, b) => b.ticketNumber - a.ticketNumber);
        setTickets(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'tickets');
      }
    );

    return () => unsub();
  }, [isVerifiedAdmin]);

  if (!isVerifiedAdmin) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-12">
        <div className="rounded-3xl border border-red-500/40 bg-[#161627] p-7 text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-red-400 mx-auto" />
          <h1 className="text-xl font-extrabold text-white">Accès Administrateur requis</h1>
          <p className="text-sm text-gray-300">
            {userEmail === 'barranjaay58@gmail.com' && !emailVerified
              ? 'Ton compte admin doit être connecté avec Google (email vérifié) pour accéder au tableau de bord.'
              : 'Cette page est réservée à l’administrateur SUNU LOTO.'}
          </p>
        </div>
      </main>
    );
  }

  const paidTickets = tickets.filter((t) => t.status === 'paid');
  const pendingTickets = tickets.filter((t) => t.status === 'pending');

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      t.ownerName.toLowerCase().includes(q) ||
      t.ticketCode.toLowerCase().includes(q) ||
      t.ownerWhatsapp.toLowerCase().includes(q) ||
      t.ownerCountry.toLowerCase().includes(q)
    );
  });

  const handleTogglePaid = async (ticket: Ticket) => {
    const nextStatus = ticket.status === 'paid' ? 'pending' : 'paid';
    try {
      await updateDoc(doc(db, 'tickets', ticket.ticketId), {
        status: nextStatus,
        paidAt: nextStatus === 'paid' ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });

      const delta = nextStatus === 'paid' ? 1 : -1;
      const nextSold = Math.max(0, Math.min(drawState.maxTickets, (drawState.soldCount || 12) + delta));
      await setDoc(
        doc(db, 'draws', 'current'),
        {
          drawId: 'current',
          title: drawState.title,
          drawSchedule: drawState.drawSchedule,
          soldCount: nextSold,
          nextTicketNumber: drawState.nextTicketNumber,
          maxTickets: drawState.maxTickets,
          waveMerchantUrl: drawState.waveMerchantUrl,
          lastDrawWinners: drawState.lastDrawWinners,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tickets/${ticket.ticketId}`);
    }
  };

  const handleRandomDraw = () => {
    if (paidTickets.length === 0) {
      setStatusMessage('Aucun ticket payé disponible pour lancer le tirage.');
      return;
    }
    setStatusMessage('');
    setDrawing(true);

    // Cryptographic Fisher-Yates shuffle on paid tickets
    const pool = [...paidTickets];
    for (let i = pool.length - 1; i > 0; i--) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      const j = buf[0] % (i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const winners = pool.slice(0, Math.min(3, pool.length));
    setTimeout(() => {
      setDrawnWinners(winners);
      setDrawing(false);
    }, 600);
  };

  const handlePublishWinners = async () => {
    if (drawnWinners.length === 0) return;
    setSavingWinners(true);
    setStatusMessage('');

    const prizes = ['20.000 FCFA', '5.000 FCFA', '2.000 FCFA'];
    const publicWinners: LastDrawWinner[] = drawnWinners.map((w, idx) => {
      const parts = w.ownerName.trim().split(/\s+/);
      const shortName =
        parts.length > 1
          ? `${parts[0]} ${parts[1][0]?.toUpperCase() || ''}.`
          : w.ownerName;
      return {
        name: shortName,
        cityOrCountry: w.ownerCountry,
        flag: getCountryFlag(w.ownerCountry),
        prizeFcfa: prizes[idx] || '2.000 FCFA',
        ticketCode: w.ticketCode,
      };
    });

    try {
      const batch = writeBatch(db);
      drawnWinners.forEach((w, idx) => {
        batch.update(doc(db, 'tickets', w.ticketId), {
          winnerRank: idx + 1,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();

      await setDoc(doc(db, 'draws', 'current'), {
        drawId: 'current',
        title: drawState.title,
        drawSchedule: drawState.drawSchedule,
        soldCount: drawState.soldCount,
        nextTicketNumber: drawState.nextTicketNumber,
        maxTickets: drawState.maxTickets,
        waveMerchantUrl: drawState.waveMerchantUrl,
        lastDrawWinners: publicWinners,
        updatedAt: serverTimestamp(),
      });

      setStatusMessage("Gagnants enregistrés et publiés sur la page d'accueil !");
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'draws/current');
    } finally {
      setSavingWinners(false);
    }
  };

  const handleSaveWaveUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage('');
    try {
      await setDoc(doc(db, 'draws', 'current'), {
        drawId: 'current',
        title: drawState.title,
        drawSchedule: drawState.drawSchedule,
        soldCount: drawState.soldCount,
        nextTicketNumber: drawState.nextTicketNumber,
        maxTickets: drawState.maxTickets,
        waveMerchantUrl: waveUrlInput.trim().slice(0, 300),
        lastDrawWinners: drawState.lastDrawWinners,
        updatedAt: serverTimestamp(),
      });
      setStatusMessage('Lien Wave Business mis à jour.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'draws/current');
    }
  };

  const formatWhatsappHref = (phone: string) => {
    const cleaned = phone.replace(/[^\d]/g, '');
    return `https://wa.me/${cleaned}`;
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#FFD700]">
            Administration SUNU LOTO
          </h1>
          <p className="text-sm text-gray-300 mt-1">
            Gère tous les tickets, vérifie les paiements Wave et lance le tirage au sort.
          </p>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 text-sm font-semibold text-emerald-200">
          {statusMessage}
        </div>
      )}

      {/* KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-3xl border border-white/10 bg-[#161627] p-5">
          <p className="text-xs text-gray-400">Tickets enregistrés</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-white mt-1 tabular-nums">
            {tickets.length}
          </p>
        </div>
        <div className="rounded-3xl border border-emerald-500/30 bg-[#161627] p-5">
          <p className="text-xs text-emerald-300">Tickets Payés ✅</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-emerald-300 mt-1 tabular-nums">
            {paidTickets.length}
          </p>
        </div>
        <div className="rounded-3xl border border-amber-500/30 bg-[#161627] p-5">
          <p className="text-xs text-amber-300">En attente 🟡</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-amber-300 mt-1 tabular-nums">
            {pendingTickets.length}
          </p>
        </div>
        <div className="rounded-3xl border border-[#FFD700]/40 bg-[#161627] p-5">
          <p className="text-xs text-[#FFD700]">Recette Payée</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#FFD700] mt-1 tabular-nums">
            {(paidTickets.length * 500).toLocaleString('fr-FR')} FCFA
          </p>
        </div>
      </section>

      {/* Tirage au hasard */}
      <section className="rounded-3xl border-2 border-[#FFD700]/60 bg-[#161627] p-6 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
              <Trophy className="w-6 h-6 text-[#FFD700]" />
              <span>Tirage au hasard (Tickets Payés uniquement)</span>
            </h2>
            <p className="text-sm text-gray-300 mt-1">
              Tirage cryptographique aléatoire parmi les {paidTickets.length} ticket(s) payé(s).
            </p>
          </div>

          <button
            type="button"
            disabled={drawing || paidTickets.length === 0}
            onClick={handleRandomDraw}
            className="min-h-[54px] rounded-2xl bg-gradient-to-r from-[#FFD700] to-[#FF6B00] text-[#0f0f1a] font-extrabold text-base px-6 py-3 hover:brightness-105 disabled:opacity-50 transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Dices className="w-5 h-5" />
            <span>
              {drawing ? 'Tirage en cours...' : '🎲 LANCER LE TIRAGE AU HASARD'}
            </span>
          </button>
        </div>

        {drawnWinners.length > 0 && (
          <div className="space-y-4 pt-3 border-t border-white/10">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {drawnWinners.map((winner, idx) => {
                const prizeLabel =
                  idx === 0
                    ? '1er Gagnant — 20.000 FCFA'
                    : idx === 1
                    ? '2ème Gagnant — 5.000 FCFA'
                    : '3ème Gagnant — 2.000 FCFA';
                return (
                  <div
                    key={winner.ticketId}
                    className="rounded-2xl border border-[#FFD700]/50 bg-[#0f0f1a] p-4 space-y-2"
                  >
                    <p className="text-xs font-extrabold text-[#FF6B00]">{prizeLabel}</p>
                    <p className="text-xl font-mono font-extrabold text-[#FFD700] tabular-nums">
                      TICKET {winner.ticketCode}
                    </p>
                    <p className="text-base font-bold text-white">{winner.ownerName}</p>
                    <p className="text-xs text-gray-300">
                      {getCountryFlag(winner.ownerCountry)} {winner.ownerCountry}
                    </p>
                    <a
                      href={formatWhatsappHref(winner.ownerWhatsapp)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300 hover:underline pt-1"
                    >
                      <span>WhatsApp : {winner.ownerWhatsapp}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={savingWinners}
              onClick={handlePublishWinners}
              className="min-h-[48px] rounded-2xl bg-emerald-500 text-[#0f0f1a] font-extrabold text-sm px-5 py-3 hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {savingWinners
                ? 'Publication...'
                : "✅ Valider et afficher ces gagnants sur la page d'accueil"}
            </button>
          </div>
        )}
      </section>

      {/* Liste de tous les tickets & joueurs */}
      <section className="rounded-3xl border border-white/15 bg-[#161627] p-5 sm:p-7 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <h2 className="text-xl font-extrabold text-white">
            Tous les tickets et joueurs ({filteredTickets.length})
          </h2>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Nom, #ticket, WhatsApp..."
                className="min-h-[44px] w-full sm:w-64 rounded-xl bg-[#0f0f1a] border border-white/15 pl-10 pr-4 text-sm text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0f0f1a] border border-white/10">
              {(
                [
                  { id: 'all', label: 'Tous' },
                  { id: 'paid', label: 'Payés' },
                  { id: 'pending', label: 'En attente' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-[#FFD700] text-[#0f0f1a]'
                      : 'text-gray-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">
            Chargement des tickets...
          </p>
        ) : filteredTickets.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">
            Aucun ticket trouvé.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredTickets.map((ticket) => {
              const isPaid = ticket.status === 'paid';
              return (
                <div
                  key={ticket.ticketId}
                  className="rounded-2xl border border-white/10 bg-[#0f0f1a] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
                    <div>
                      <p className="font-mono font-extrabold text-base text-[#FFD700] tabular-nums">
                        {ticket.ticketCode}
                      </p>
                      <p className="text-xs text-gray-400 font-mono">
                        {ticket.waveReference}
                      </p>
                    </div>

                    <div>
                      <p className="font-bold text-white text-sm">{ticket.ownerName}</p>
                      <p className="text-xs text-gray-400">
                        {getCountryFlag(ticket.ownerCountry)} {ticket.ownerCountry}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">WhatsApp</p>
                      <a
                        href={formatWhatsappHref(ticket.ownerWhatsapp)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-bold text-emerald-300 hover:underline tabular-nums inline-flex items-center gap-1"
                      >
                        <span>{ticket.ownerWhatsapp}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">Email</p>
                      <p className="text-xs text-gray-200 truncate">{ticket.ownerEmail}</p>
                    </div>
                  </div>

                  {/* Cocher Payé Oui / Non */}
                  <button
                    type="button"
                    onClick={() => handleTogglePaid(ticket)}
                    className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-2 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isPaid
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-amber-500/15 border-amber-500/50 text-amber-300 hover:bg-amber-500/25'
                    }`}
                  >
                    {isPaid ? (
                      <>
                        <CheckSquare className="w-4 h-4" />
                        <span>Payé : OUI ✅</span>
                      </>
                    ) : (
                      <>
                        <Square className="w-4 h-4" />
                        <span>Payé : NON 🟡</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Paramètres Wave Business */}
      <section className="rounded-3xl border border-white/15 bg-[#161627] p-6 space-y-4">
        <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
          <Settings className="w-5 h-5 text-[#FFD700]" />
          <span>Lien officiel Wave Business</span>
        </h2>
        <form onSubmit={handleSaveWaveUrl} className="flex flex-col sm:flex-row gap-3">
          <input
            type="url"
            value={waveUrlInput}
            onChange={(e) => setWaveUrlInput(e.target.value)}
            placeholder="https://pay.wave.com/m/..."
            className="flex-1 min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 px-4 text-sm text-white focus:border-[#FFD700] focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-[48px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-sm px-6 py-3 hover:bg-[#ffe138] transition-colors whitespace-nowrap cursor-pointer"
          >
            Enregistrer le lien Wave
          </button>
        </form>
      </section>
    </main>
  );
};
