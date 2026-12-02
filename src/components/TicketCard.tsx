import React from 'react';
import { Clock, Download, Lock, XCircle } from 'lucide-react';
import { getCountryFlag, Ticket } from '../types';
import { downloadTicketAsPng } from '../utils/ticketDownload';
import { buildPaymentProofWhatsAppUrl } from '../utils/whatsapp';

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
  const isVerifying = ticket.status === 'verifying';
  const isRejected = ticket.status === 'rejected';
  const isPending = ticket.status === 'pending';
  const flag = getCountryFlag(ticket.ownerCountry);

  return (
    <article
      className={`ticket-notch-left ticket-notch-right rounded-3xl border-2 p-5 sm:p-7 shadow-lg shadow-black/40 ${
        isRejected
          ? 'border-red-500/40 bg-gradient-to-br from-[#23151b] to-[#15121c]'
          : 'border-[#FFD700]/70 bg-gradient-to-br from-[#18182b] to-[#121221]'
      }`}
    >
      {/* Top Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-dashed border-[#FFD700]/35">
        <div>
          <p className="text-base sm:text-lg font-extrabold tracking-tight text-[#FFD700]">
            🎟️ SUNU LOTO
          </p>
          <p className="text-xs text-gray-400">Tombola Africaine • Sénégal 🇸🇳</p>
        </div>

        <div
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${
            isPaid
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
              : isRejected
              ? 'bg-red-500/15 text-red-300 border-red-400/40'
              : 'bg-amber-500/15 text-amber-300 border-amber-400/40'
          }`}
        >
          {isPaid
            ? 'Statut : Payé ✅'
            : isRejected
            ? '❌ Paiement refusé — Ticket annulé'
            : isVerifying
            ? "🟡 EN ATTENTE DE VÉRIFICATION - L'admin vérifie ton paiement Wave"
            : 'Statut : En attente 🟡'}
        </div>
      </div>

      {/* Reassurance message for verifying tickets */}
      {isVerifying && (
        <div className="mt-4 rounded-2xl bg-amber-500/10 border border-amber-400/40 p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-amber-100">
          <Clock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <p className="font-medium leading-relaxed">
            Merci ! On vérifie ton paiement Wave <strong>HOFF TECH GROUPE</strong> dans quelques minutes. Ton ticket passera en <strong>Payé ✅</strong> dès que c&apos;est confirmé. <strong>Ne paie pas 2 fois.</strong>
          </p>
        </div>
      )}

      {/* Notice for rejected tickets */}
      {isRejected && (
        <div className="mt-4 rounded-2xl bg-red-500/10 border border-red-400/40 p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-red-200">
          <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <p className="font-medium">
            Paiement non reçu sur Wave Business HOFF TECH GROUPE. Ce ticket a été annulé et ne participe pas au tirage.
          </p>
        </div>
      )}

      {/* Winner Banner if drawn */}
      {ticket.winnerRank > 0 && isPaid && (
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
        <p className="text-sm font-bold text-[#FF6B00] tabular-nums">
          {ticket.paymentMethod === 'loyalty' || ticket.priceFcfa === 0
            ? '0 FCFA • GRATUIT (Fidélité 🎁)'
            : '500 FCFA'}
        </p>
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
      <div className="mt-5 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3">
        {!isRejected && (
          <button
            type="button"
            onClick={() => downloadTicketAsPng(ticket)}
            className="min-h-[48px] flex-1 rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-sm px-5 py-3 hover:bg-[#ffe138] active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>TÉLÉCHARGER MON TICKET</span>
          </button>
        )}

        {(isPending || isVerifying) && (
          <a
            href={buildPaymentProofWhatsAppUrl(
              ticket.ticketCode,
              ticket.batchTotalFcfa || ticket.priceFcfa
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] rounded-2xl bg-[#25D366] text-[#072613] font-extrabold text-sm px-5 py-3 hover:brightness-105 transition-all flex items-center justify-center gap-2"
          >
            <span>📲 Envoyer preuve sur WhatsApp</span>
          </a>
        )}

        {isPending && onCompletePayment && (
          <button
            type="button"
            disabled={completingId === ticket.ticketId}
            onClick={() => onCompletePayment(ticket)}
            className="min-h-[48px] rounded-2xl bg-[#FF6B00] text-white font-bold text-sm px-5 py-3 hover:bg-[#ff7f24] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>
              {completingId === ticket.ticketId
                ? 'Chargement...'
                : 'Payer / Confirmer Wave 🔒'}
            </span>
          </button>
        )}
      </div>
    </article>
  );
};
