import React from 'react';
import { Download, Lock } from 'lucide-react';
import { getCountryFlag, Ticket } from '../types';
import { downloadTicketAsPng } from '../utils/ticketDownload';

interface TicketCardProps {
  ticket: Ticket;
  onCompletePayment?: (ticket: Ticket) => void;
  completingId?: string | null;
}

export const TicketCard: React.FC<TicketCardProps> = ({
  ticket,
  onCompletePayment,
  completingId,
}) => {
  const isPaid = ticket.status === 'paid';
  const flag = getCountryFlag(ticket.ownerCountry);

  return (
    <article className="ticket-notch-left ticket-notch-right rounded-3xl border-2 border-[#FFD700]/70 bg-gradient-to-br from-[#18182b] to-[#121221] p-5 sm:p-7 shadow-lg shadow-black/40">
      {/* Top Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-dashed border-[#FFD700]/35">
        <div>
          <p className="text-base sm:text-lg font-extrabold tracking-tight text-[#FFD700]">
            🎟️ SUNU LOTO
          </p>
          <p className="text-xs text-gray-400">Tombola Africaine • Sénégal 🇸🇳</p>
        </div>

        <div
          className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold border ${
            isPaid
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
              : 'bg-amber-500/15 text-amber-300 border-amber-400/40'
          }`}
        >
          {isPaid ? 'Statut : Payé ✅' : 'Statut : En attente 🟡'}
        </div>
      </div>

      {/* Winner Banner if drawn */}
      {ticket.winnerRank > 0 && (
        <div className="mt-4 rounded-2xl bg-[#FFD700]/15 border border-[#FFD700]/60 px-4 py-2.5 text-center">
          <p className="text-sm font-extrabold text-[#FFD700]">
            🏆 TICKET GAGNANT —{' '}
            {ticket.winnerRank === 1
              ? '1er Prix : 20.000 FCFA'
              : ticket.winnerRank === 2
              ? '2ème Prix : 5.000 FCFA'
              : '3ème Prix : 2.000 FCFA'}
          </p>
        </div>
      )}

      {/* Big Ticket Number */}
      <div className="my-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <p className="text-xs text-gray-400 font-medium">Numéro officiel</p>
          <p className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums tracking-tight text-white">
            TICKET {ticket.ticketCode}
          </p>
        </div>
        <p className="text-sm font-bold text-[#FF6B00] tabular-nums">500 FCFA</p>
      </div>

      {/* Ticket Metadata Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-y border-dashed border-[#FFD700]/30 text-sm">
        <div>
          <p className="text-xs text-gray-400">Nom</p>
          <p className="font-bold text-white mt-0.5 truncate">{ticket.ownerName}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400">Pays</p>
          <p className="font-bold text-white mt-0.5">
            {flag} {ticket.ownerCountry}
          </p>
        </div>
        <div>
          <p className="text-xs text-gray-400">Tirage</p>
          <p className="font-bold text-[#FFD700] mt-0.5">
            {ticket.drawLabel || 'Tirage Dimanche 20h'}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => downloadTicketAsPng(ticket)}
          className="min-h-[48px] flex-1 rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-sm px-5 py-3 hover:bg-[#ffe138] active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>TÉLÉCHARGER MON TICKET</span>
        </button>

        {!isPaid && onCompletePayment && (
          <button
            type="button"
            disabled={completingId === ticket.ticketId}
            onClick={() => onCompletePayment(ticket)}
            className="min-h-[48px] rounded-2xl bg-[#FF6B00] text-white font-bold text-sm px-5 py-3 hover:bg-[#ff7f24] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>
              {completingId === ticket.ticketId
                ? 'Validation...'
                : 'Finaliser Wave 🔒'}
            </span>
          </button>
        )}
      </div>
    </article>
  );
};
