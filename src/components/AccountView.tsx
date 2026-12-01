import React, { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { CheckCircle2, Edit3, Phone, Ticket as TicketIcon } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { COUNTRIES, Country, getCountryFlag, Ticket, UserProfile } from '../types';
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
  const [filter, setFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [editingProfile, setEditingProfile] = useState(false);
  const [editWhatsapp, setEditWhatsapp] = useState(profile.whatsapp);
  const [editCountry, setEditCountry] = useState<Country>(profile.country);
  const [saving, setSaving] = useState(false);
  const [profileError, setProfileError] = useState('');

  const firstName = profile.fullName.trim().split(/\s+/)[0] || profile.fullName;

  const filteredTickets = tickets.filter((t) => {
    if (filter === 'all') return true;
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
        <div className="rounded-3xl border border-emerald-500/50 bg-emerald-500/15 p-5 flex items-center gap-3">
          <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
          <div>
            <p className="font-extrabold text-emerald-200">
              Paiement Wave validé ! Tes tickets sont prêts ✅
            </p>
            <p className="text-xs sm:text-sm text-emerald-100/80">
              Tes tickets restent toujours visibles ici sur le site. Tu peux aussi les télécharger.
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

          <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[#161627] border border-white/10 self-start">
            {(
              [
                { id: 'all', label: 'Tous' },
                { id: 'paid', label: 'Payés ✅' },
                { id: 'pending', label: 'En attente 🟡' },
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
