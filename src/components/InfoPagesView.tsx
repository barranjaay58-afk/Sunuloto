import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Globe2,
  Lock,
  Radio,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AppView } from '../types';

interface InfoPagesViewProps {
  mode: 'about' | 'terms';
  onSwitch: (mode: 'about' | 'terms') => void;
  onNavigate: (view: AppView) => void;
  onBuyClick: () => void;
}

export const InfoPagesView: React.FC<InfoPagesViewProps> = ({
  mode,
  onSwitch,
  onNavigate,
  onBuyClick,
}) => {
  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="min-h-[44px] inline-flex items-center gap-2 text-sm font-semibold text-gray-300 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour à l&apos;accueil</span>
        </button>

        {/* Onglets À propos / Conditions */}
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[#161627] border border-white/10">
          <button
            type="button"
            onClick={() => onSwitch('about')}
            className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              mode === 'about'
                ? 'bg-[#FFD700] text-[#0f0f1a]'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            À propos de nous
          </button>
          <button
            type="button"
            onClick={() => onSwitch('terms')}
            className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              mode === 'terms'
                ? 'bg-[#FFD700] text-[#0f0f1a]'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            Conditions Générales
          </button>
        </div>
      </div>

      {mode === 'about' ? (
        <article className="space-y-8">
          <section className="rounded-3xl border border-[#FFD700]/40 bg-[#161627] p-6 sm:p-8 space-y-4">
            <p className="text-xs sm:text-sm font-extrabold text-[#FF6B00]">
              🌍 TOMBOLA PANAFRICAINE • BASÉE AU SÉNÉGAL 🇸🇳
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
              À propos de <span className="text-[#FFD700]">SUNU LOTO</span>
            </h1>
            <p className="text-sm sm:text-base text-gray-200 leading-relaxed">
              <strong>SUNU LOTO</strong> est une plateforme de tombola communautaire opérée par{' '}
              <strong className="text-white">HOFF TECH GROUPE</strong>, basée au Sénégal et ouverte à toute l&apos;Afrique. Notre ambition est simple : proposer un tirage hebdomadaire accessible à{' '}
              <strong className="text-[#FFD700]">500 FCFA</strong>, transparent, tiré automatiquement chaque dimanche à 20h GMT sur le site et doté de gains immédiats allant jusqu&apos;à{' '}
              <strong className="text-[#FFD700]">20.000 FCFA</strong>.
            </p>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-3xl border border-white/10 bg-[#161627] p-6 space-y-3">
              <Radio className="w-7 h-7 text-[#FF6B00]" />
              <h2 className="text-lg font-extrabold text-white">Tirage 100% automatique</h2>
              <p className="text-sm text-gray-300 leading-relaxed">
                Chaque dimanche à 20h GMT, le système exécute automatiquement le tirage aléatoire sur le site parmi tous les tickets payés, sans intervention humaine, et avertit les gagnants sur WhatsApp.
              </p>
            </div>

            <div className="rounded-3xl border border-white/10 bg-[#161627] p-6 space-y-3">
              <Lock className="w-7 h-7 text-[#1DC8FF]" />
              <h2 className="text-lg font-extrabold text-white">Paiement Wave officiel</h2>
              <p className="text-sm text-gray-300 leading-relaxed">
                Les règlements passent uniquement par le lien sécurisé Wave Business (bénéficiaire{' '}
                <strong className="text-white">HOFF TECH GROUPE</strong>). SUNU LOTO ne demande jamais et ne voit jamais votre code secret Wave.
              </p>
            </div>

            <div className="rounded-3xl border border-white/10 bg-[#161627] p-6 space-y-3">
              <Globe2 className="w-7 h-7 text-[#FFD700]" />
              <h2 className="text-lg font-extrabold text-white">Ouvert à toute l&apos;Afrique</h2>
              <p className="text-sm text-gray-300 leading-relaxed">
                Sénégal, Côte d&apos;Ivoire, Mali, Guinée, Burkina Faso, Togo, Bénin et Cameroun : dès que vous disposez d&apos;un compte Wave et d&apos;un numéro WhatsApp, vous pouvez participer.
              </p>
            </div>
          </section>

          <section className="rounded-3xl border border-white/15 bg-[#161627] p-6 sm:p-8 space-y-4">
            <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-[#FFD700]" />
              <span>Pourquoi les joueurs nous font confiance</span>
            </h2>
            <ul className="space-y-3 text-sm sm:text-base text-gray-200">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Maximum <strong>100 tickets</strong> par tirage hebdomadaire pour garder de vraies chances de gagner.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Tickets disponibles à vie dans votre espace <strong>Mon Compte</strong> et téléchargeables en image officielle.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Paiement des gagnants effectué par Wave en moins de 5 minutes après la fin du live.
                </span>
              </li>
            </ul>
          </section>
        </article>
      ) : (
        <article className="space-y-6">
          <section className="rounded-3xl border border-[#FFD700]/40 bg-[#161627] p-6 sm:p-8 space-y-3">
            <div className="flex items-center gap-2 text-[#FFD700]">
              <FileText className="w-6 h-6" />
              <span className="text-xs sm:text-sm font-extrabold">
                RÈGLEMENT OFFICIEL • HOFF TECH GROUPE
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
              Conditions Générales d&apos;Utilisation
            </h1>
            <p className="text-xs sm:text-sm text-gray-400">
              Dernière mise à jour : 2026 • Applicable à tous les participants SUNU LOTO
            </p>
          </section>

          <section className="rounded-3xl border border-white/15 bg-[#161627] p-6 sm:p-8 space-y-6 text-sm sm:text-base text-gray-200 leading-relaxed">
            <div className="space-y-2">
              <h2 className="text-lg font-extrabold text-[#FFD700]">
                1. Organisateur et Objet
              </h2>
              <p>
                La plateforme <strong>SUNU LOTO</strong> est éditée et gérée par{' '}
                <strong>HOFF TECH GROUPE</strong>, basée au Sénégal. Elle organise une tombola hebdomadaire en ligne ouverte aux participants majeurs résidant au Sénégal, en Côte d&apos;Ivoire, au Mali, en Guinée, au Burkina Faso, au Togo, au Bénin et au Cameroun.
              </p>
            </div>

            <div className="space-y-2 pt-4 border-t border-white/10">
              <h2 className="text-lg font-extrabold text-[#FFD700]">
                2. Conditions d&apos;éligibilité (18 ans +)
              </h2>
              <p>
                La participation est strictement réservée aux personnes âgées de{' '}
                <strong>18 ans et plus</strong>. Chaque joueur doit créer un compte avec des informations exactes, notamment un <strong>numéro WhatsApp valide</strong> (obligatoire pour la vérification et le transfert des gains) et une adresse email active.
              </p>
            </div>

            <div className="space-y-2 pt-4 border-t border-white/10">
              <h2 className="text-lg font-extrabold text-[#FFD700]">
                3. Prix des tickets et Répartition des gains
              </h2>
              <p>
                Chaque ticket coûte <strong>500 FCFA</strong>. Le tirage hebdomadaire est plafonné à <strong>100 tickets</strong> maximum. Trois gagnants sont tirés au sort chaque dimanche à 20h GMT :
              </p>
              <ul className="list-disc pl-5 space-y-1 text-gray-300">
                <li>1er Gagnant : <strong>20.000 FCFA</strong></li>
                <li>2ème Gagnant : <strong>5.000 FCFA</strong></li>
                <li>3ème Gagnant : <strong>2.000 FCFA</strong></li>
              </ul>
            </div>

            <div className="space-y-2 pt-4 border-t border-white/10">
              <h2 className="text-lg font-extrabold text-[#FFD700]">
                4. Paiement Wave Business et Validation des tickets
              </h2>
              <p>
                Le paiement s&apos;effectue exclusivement via les liens officiels Wave Business au bénéfice de{' '}
                <strong>HOFF TECH GROUPE</strong> (500 FCFA pour 1 ticket, 1.000 FCFA pour 2 tickets, 2.500 FCFA pour 5 tickets). SUNU LOTO ne collecte ni ne stocke aucun code secret Wave. Seuls les tickets présentant le statut{' '}
                <strong>Payé ✅</strong> avant la clôture du tirage participent au tirage au sort. Les tickets restés en statut <strong>En attente 🟡</strong> et non réglés avant le tirage ne sont pas pris en compte.
              </p>
            </div>

            <div className="space-y-2 pt-4 border-t border-white/10">
              <h2 className="text-lg font-extrabold text-[#FFD700]">
                5. Tirage au sort et Versement des gains
              </h2>
              <p>
                Le tirage est exécuté automatiquement par le système de manière aléatoire parmi l&apos;ensemble des tickets payés chaque dimanche à 20h GMT directement sur le site. Les gagnants sont notifiés automatiquement par WhatsApp et reçoivent leur gain par Wave sous 5 minutes après la proclamation des résultats.
              </p>
            </div>

            <div className="space-y-2 pt-4 border-t border-white/10">
              <h2 className="text-lg font-extrabold text-[#FFD700]">
                6. Protection des données personnelles
              </h2>
              <p>
                Vos coordonnées (nom complet, pays, email, numéro WhatsApp) servent uniquement à la gestion de vos tickets, à l&apos;envoi des rappels liés au tirage et au versement des gains. Seuls votre prénom suivi de l&apos;initiale de votre nom, votre pays et votre numéro de ticket gagnant peuvent être affichés publiquement dans le palmarès.
              </p>
            </div>

            <div className="space-y-2 pt-4 border-t border-white/10">
              <h2 className="text-lg font-extrabold text-[#FFD700]">
                7. Jeu responsable
              </h2>
              <p>
                SUNU LOTO est un jeu de hasard et de divertissement. Jouez de manière responsable et uniquement avec des montants adaptés à votre budget.
              </p>
            </div>
          </section>
        </article>
      )}

      {/* CTA bas de page */}
      <section className="rounded-3xl border border-[#FFD700]/30 bg-[#161627] p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-6 h-6 text-[#FFD700] shrink-0" />
          <p className="text-sm font-semibold text-gray-200">
            Prêt à tenter ta chance pour le tirage de dimanche 20h GMT ?
          </p>
        </div>
        <button
          type="button"
          onClick={onBuyClick}
          className="min-h-[48px] w-full sm:w-auto rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-sm px-6 py-3 hover:bg-[#ffe138] transition-colors whitespace-nowrap cursor-pointer"
        >
          🎟️ ACHETER MON TICKET - 500 FCFA
        </button>
      </section>
    </main>
  );
};
