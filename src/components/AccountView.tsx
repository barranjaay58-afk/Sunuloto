import React, { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Check, Clock, Copy, Edit3, Gift, Phone, Ticket as TicketIcon, Users, Wallet } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { COUNTRIES, Country, generateReferralCode, getCountryFlag, Ticket, UserProfile } from '../types';
import { buildReferralShareWhatsAppUrl } from '../utils/whatsapp';
import { TicketCard } from './TicketCard';

interface AccountViewProps {
  profile: UserProfile;
  tickets: Ticket[];
  loadingTickets: boolean;
  justPaidBanner: boolean;
  onBuyNewTicket: () => void;
  onResumeWavePayment: (ticket: Ticket) => void;
  onProfileUpdated: (updated: UserProfile) => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  profile,
  tickets,
  loadingTickets,
  justPaidBanner,
  onBuyNewTicket,
  onResumeWavePayment,
  onProfileUpdated,
}) => {
  const [filter, setFilter] = useState<'all' | 'paid' | 'pending' | 'rejected'>('all');
  const [editingProfile, setEditingProfile] = useState(false);
  const [editWhatsapp, setEditWhatsapp] = useState(profile.whatsapp);
  const [editCountry, setEditCountry] = useState<Country>(profile.country);
  const [saving, setSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  const firstName = profile.fullName.trim().split(/\s+/)[0] || profile.fullName;
  const balanceFcfa = profile.balanceFcfa || 0;
  const loyaltyCount = profile.loyaltyCount || 0;
  const freeTicketsAvailable = profile.freeTicketsAvailable || 0;
  const hasFreeTicket = freeTicketsAvailable >= 1;
  const filledLoyaltySlots = hasFreeTicket
    ? 5
    : Math.min(5, Math.max(0, loyaltyCount));
  const remainingForFree = Math.max(0, 5 - filledLoyaltySlots);

  const referralCode = profile.referralCode || generateReferralCode(profile.uid);
  const referralProgress = Math.min(3, Math.max(0, profile.referralProgress || 0));
  const totalReferrals = profile.totalReferrals || 0;
  const referralHistory = profile.referralHistory || [];
  const siteOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://sunuloto.sn';
  const referralLink = `${siteOrigin}/?parrain=${referralCode}`;

  const handleCopy = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const filteredTickets = tickets.filter((t) => {
    if (filter === 'all') return true;
    if (filter === 'pending') return t.status === 'pending' || t.status === 'verifying';
    return t.status === filter;
  });

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    const digits = editWhatsapp.replace(/\D/g, '').length;
    if (digits < 9) {
      setProfileError("Entre ton vrai numéro WhatsApp, c'est obligatoire pour recevoir ton gain");
      return;
    }

    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        whatsapp: editWhatsapp.trim().slice(0, 25),
        country: editCountry,
        updatedAt: serverTimestamp(),
      });
      onProfileUpdated({
        ...profile,
        whatsapp: editWhatsapp.trim().slice(0, 25),
        country: editCountry,
      });
      setEditingProfile(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {justPaidBanner && (
        <div className="rounded-3xl border border-amber-400/50 bg-amber-500/15 p-5 flex items-start gap-3">
          <Clock className="w-6 h-6 text-amber-300 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold text-amber-200">
              🟡 EN ATTENTE DE VÉRIFICATION - L&apos;admin vérifie ton paiement Wave
            </p>
            <p className="text-xs sm:text-sm text-amber-100/90 mt-1">
              Merci ! On vérifie ton paiement Wave HOFF TECH GROUPE dans quelques minutes. Ton ticket passera en Payé ✅ dès que c&apos;est confirmé. Ne paie pas 2 fois.
            </p>
          </div>
        </div>
      )}

      {/* Salutation & Infos joueur */}
      <section className="rounded-3xl border border-[#FFD700]/35 bg-[#161627] p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
            Salam, {firstName} 👋
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-300">
            <span>
              {getCountryFlag(profile.country)} {profile.country}
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Phone className="w-3.5 h-3.5 text-[#FFD700]" />
              {profile.whatsapp}
            </span>
            <span className="text-gray-400">{profile.email}</span>
          </div>

          <button
            type="button"
            onClick={() => setEditingProfile(!editingProfile)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FFD700] hover:underline pt-1 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{editingProfile ? 'Fermer' : 'Modifier mon WhatsApp / Pays'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onBuyNewTicket}
          className="min-h-[56px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-base px-6 py-3.5 hover:bg-[#ffe138] transition-colors whitespace-nowrap cursor-pointer"
        >
          🎟️ ACHETER UN TICKET - 500 FCFA
        </button>
      </section>

      {/* MON SOLDE + PARRAINAGE (150 FCFA pour 3 amis) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* SOLDE */}
        <div className="lg:col-span-5 rounded-3xl border-2 border-[#FFD700]/60 bg-gradient-to-br from-[#1a1828] to-[#131322] p-6 flex flex-col justify-between gap-5 shadow-xl">
          <div className="space-y-2">
            <p className="text-xs font-extrabold tracking-wide text-[#FFD700] flex items-center gap-1.5">
              <Wallet className="w-4 h-4" />
              <span>PORTEFEUILLE SUNU LOTO</span>
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
              💰 MON SOLDE : <span className="text-[#FFD700]">{balanceFcfa.toLocaleString('fr-FR')} FCFA</span>
            </h2>
            <p className="text-xs sm:text-sm text-gray-300">
              {balanceFcfa >= 500
                ? 'Ton solde est suffisant pour acheter un ticket directement sans passer par Wave !'
                : `Encore ${(500 - balanceFcfa).toLocaleString('fr-FR')} FCFA pour payer un ticket de 500 FCFA avec ton solde.`}
            </p>
          </div>

          {balanceFcfa >= 500 ? (
            <button
              type="button"
              onClick={onBuyNewTicket}
              className="w-full min-h-[52px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-sm sm:text-base px-5 py-3 hover:bg-[#ffe138] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>PAYER AVEC MON SOLDE 💰</span>
            </button>
          ) : (
            <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 px-4 py-3 text-xs text-gray-400">
              1 ticket = 500 FCFA • Gagne +150 FCFA à chaque palier de 3 amis parrainés qui paient leur 1er ticket.
            </div>
          )}
        </div>

        {/* PARRAINAGE */}
        <div className="lg:col-span-7 rounded-3xl border border-[#25D366]/45 bg-[#161627] p-6 space-y-5 shadow-xl">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
                <Gift className="w-6 h-6 text-[#FFD700] shrink-0" />
                <span>🎁 INVITE 3 AMIS, GAGNE 150 FCFA</span>
              </h2>
              <p className="text-xs sm:text-sm text-gray-300 mt-1.5">
                Invite 3 amis qui paient leur 1er ticket, tu reçois 150 FCFA dans ton Solde !
              </p>
            </div>
            <span className="px-3 py-1 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-gray-200 tabular-nums inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#25D366]" />
              <span>Total : {totalReferrals} ami(s)</span>
            </span>
          </div>

          {/* Barre de progression [0/3] - [1/3] - [2/3] - [3/3] ✅ */}
          <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-extrabold">
              <span className="text-white">
                👥 Amis parrainés :{' '}
                {[0, 1, 2, 3].map((stepIdx, i) => (
                  <React.Fragment key={stepIdx}>
                    {i > 0 && <span className="text-gray-500"> - </span>}
                    <span
                      className={
                        referralProgress === stepIdx
                          ? 'text-[#FFD700] underline underline-offset-4'
                          : referralProgress > stepIdx
                          ? 'text-emerald-400'
                          : 'text-gray-400'
                      }
                    >
                      [{stepIdx}/3]{stepIdx === 3 ? ' ✅' : ''}
                    </span>
                  </React.Fragment>
                ))}
              </span>
              <span className="text-[#FFD700] tabular-nums">{referralProgress}/3</span>
            </div>

            <div className="w-full h-3.5 rounded-full bg-[#161627] border border-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#25D366] to-[#FFD700] transition-all duration-500"
                style={{ width: `${Math.max(4, Math.round((referralProgress / 3) * 100))}%` }}
              />
            </div>

            <p className="text-[11px] sm:text-xs text-gray-400">
              Validé uniquement quand ton ami a son 1er ticket en <strong>Payé ✅</strong>. À 3 amis validés, tu reçois +150 FCFA et le compteur repart à 0 !
            </p>
          </div>

          {/* Code Parrain & Lien */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-gray-400">Mon Code Parrain</p>
                <p className="font-mono font-extrabold text-base text-[#FFD700] truncate">
                  {referralCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(referralCode, 'code')}
                className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedType === 'code' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copié</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copier</span>
                  </>
                )}
              </button>
            </div>

            <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-gray-400">Mon Lien Parrainage</p>
                <p className="text-xs font-semibold text-gray-200 truncate">
                  {referralLink}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(referralLink, 'link')}
                className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedType === 'link' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copié</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Lien</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <a
            href={buildReferralShareWhatsAppUrl(referralCode, referralLink)}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[52px] rounded-2xl bg-[#25D366] text-[#072613] font-extrabold text-sm sm:text-base px-6 py-3 hover:brightness-105 transition-all flex items-center justify-center gap-2"
          >
            <span>📲 Partager mon code sur WhatsApp</span>
          </a>

          {/* Historique des bonus */}
          <div className="pt-2 border-t border-white/10 space-y-2">
            <p className="text-xs font-bold text-gray-300">Historique des gains parrainage</p>
            {referralHistory.length === 0 ? (
              <p className="text-xs text-gray-400">
                Aucun bonus encore. Partage ton code à tes amis pour gagner tes premiers +150 FCFA !
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {referralHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#0f0f1a] border border-emerald-500/30 px-3.5 py-2 text-xs font-semibold text-emerald-200"
                  >
                    {item.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* MA CARTE FIDÉLITÉ (5 tickets achetés = 6ème ticket GRATUIT) */}
      <section aria-label="Carte Fidélité">
        <div
          className={`rounded-3xl border-2 p-6 sm:p-7 space-y-5 shadow-xl transition-all ${
            hasFreeTicket
              ? 'border-[#FFD700] bg-gradient-to-br from-[#2d240f] via-[#1c1816] to-[#131322] shadow-[#FFD700]/15'
              : 'border-emerald-500/40 bg-[#161627]'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                🎟️ MA CARTE FIDÉLITÉ
              </h2>
              <p className="text-xs sm:text-sm text-gray-300 mt-1">
                5 tickets payés (Wave ou Solde) = le 6ème ticket GRATUIT !
              </p>
            </div>
            <span
              className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold border self-start tabular-nums ${
                hasFreeTicket
                  ? 'bg-[#FFD700] text-[#0f0f1a] border-[#FFD700]'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
              }`}
            >
              {filledLoyaltySlots} / 5 {hasFreeTicket ? '✅' : ''}
            </span>
          </div>

          {/* 5 cases [🎟️] + [🎁 GRATUIT] */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 sm:gap-3">
            {[0, 1, 2, 3, 4].map((slotIdx) => {
              const isFilled = slotIdx < filledLoyaltySlots;
              return (
                <div
                  key={slotIdx}
                  className={`min-h-[68px] rounded-2xl border-2 flex flex-col items-center justify-center gap-1 p-2 transition-all ${
                    hasFreeTicket
                      ? 'border-[#FFD700] bg-[#FFD700]/20 text-[#FFD700]'
                      : isFilled
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                      : 'border-white/15 bg-[#0f0f1a] text-gray-500 opacity-70'
                  }`}
                >
                  <span className="text-xl sm:text-2xl">🎟️</span>
                  <span className="text-[11px] font-extrabold tabular-nums">
                    {isFilled ? 'Payé ✅' : `Ticket ${slotIdx + 1}`}
                  </span>
                </div>
              );
            })}

            <div
              className={`min-h-[68px] rounded-2xl border-2 flex flex-col items-center justify-center gap-1 p-2 transition-all ${
                hasFreeTicket
                  ? 'border-[#FFD700] bg-[#FFD700] text-[#0f0f1a] shadow-lg shadow-[#FFD700]/25'
                  : 'border-dashed border-white/25 bg-[#0f0f1a] text-gray-400'
              }`}
            >
              <span className="text-xl sm:text-2xl">🎁</span>
              <span className="text-[11px] font-extrabold">GRATUIT</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            {hasFreeTicket ? (
              <div className="space-y-1">
                <p className="text-base sm:text-lg font-extrabold text-[#FFD700]">
                  🎉 TU AS GAGNÉ 1 TICKET GRATUIT !
                </p>
                {freeTicketsAvailable > 1 && (
                  <p className="text-xs font-bold text-amber-200">
                    Tu as {freeTicketsAvailable} tickets gratuits en attente d&apos;utilisation.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm sm:text-base font-bold text-emerald-300">
                Il te reste {remainingForFree} ticket{remainingForFree > 1 ? 's' : ''} pour avoir ton ticket GRATUIT !
              </p>
            )}

            {hasFreeTicket && (
              <button
                type="button"
                onClick={onBuyNewTicket}
                className="min-h-[50px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-sm sm:text-base px-6 py-3 hover:bg-[#ffe138] transition-colors whitespace-nowrap cursor-pointer"
              >
                🎁 UTILISER MON TICKET GRATUIT
              </button>
            )}
          </div>
        </div>
      </section>

      {editingProfile && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-3xl border border-white/15 bg-[#161627] p-6 space-y-4"
        >
          <h2 className="text-lg font-bold text-white">Mettre à jour mes coordonnées</h2>
          {profileError && (
            <p className="text-sm font-semibold text-red-300">{profileError}</p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                Pays
              </label>
              <select
                value={editCountry}
                onChange={(e) => setEditCountry(e.target.value as Country)}
                className="w-full min-h-[46px] rounded-xl bg-[#0f0f1a] border border-white/15 px-3.5 text-white"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                Numéro WhatsApp *
              </label>
              <input
                type="tel"
                value={editWhatsapp}
                onChange={(e) => setEditWhatsapp(e.target.value)}
                className="w-full min-h-[46px] rounded-xl bg-[#0f0f1a] border border-white/15 px-3.5 text-white"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[46px] rounded-xl bg-[#FF6B00] text-white font-bold px-5 py-2.5 hover:bg-[#ff7f24] cursor-pointer"
          >
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </form>
      )}

      {/* Mes Tickets */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-xl sm:text-2xl font-extrabold text-white tabular-nums">
            Mes Tickets ({tickets.length})
          </h2>

          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-[#161627] border border-white/10 self-start">
            {(
              [
                { id: 'all', label: 'Tous' },
                { id: 'paid', label: 'Payés ✅' },
                { id: 'pending', label: 'En attente 🟡' },
                { id: 'rejected', label: 'Annulés ❌' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#FFD700] text-[#0f0f1a]'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loadingTickets ? (
          <div className="rounded-3xl border border-white/10 bg-[#161627] p-10 text-center text-gray-300">
            Chargement de tes tickets...
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="rounded-3xl border border-white/10 bg-[#161627] p-8 sm:p-12 text-center space-y-4">
            <TicketIcon className="w-12 h-12 text-[#FFD700] mx-auto" />
            <p className="text-lg font-bold text-white">
              {tickets.length === 0
                ? "Tu n'as pas encore de ticket pour ce tirage."
                : 'Aucun ticket dans cette catégorie.'}
            </p>
            <p className="text-sm text-gray-400 max-w-md mx-auto">
              Achète ton ticket à 500 FCFA maintenant pour participer au tirage de dimanche 20h GMT et tenter de gagner 20.000 FCFA.
            </p>
            <button
              type="button"
              onClick={onBuyNewTicket}
              className="min-h-[52px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold px-6 py-3 hover:bg-[#ffe138] transition-colors cursor-pointer"
            >
              🎟️ ACHETER MON TICKET - 500 FCFA
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {filteredTickets.map((ticket) => (
              <TicketCard
                key={ticket.ticketId}
                ticket={ticket}
                onCompletePayment={onResumeWavePayment}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
};
