import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, ShieldCheck, Sparkles, Ticket } from 'lucide-react';
import { COUNTRIES, DrawState, LastDrawWinner } from '../types';
import { buildInviteFriendWhatsAppUrl } from '../utils/whatsapp';

interface AutoDrawStatus {
  scheduledDrawIso: string;
  msUntilDraw: number;
  paidPoolCount: number;
  lastAutoDrawAtIso: string | null;
  latestWinners: LastDrawWinner[];
}

interface HomePageProps {
  drawState: DrawState;
  isSignedIn: boolean;
  onBuyClick: () => void;
}

const HOW_TO_PLAY_STEPS = [
  { num: 1, text: 'Crée ton compte avec ton WhatsApp' },
  { num: 2, text: 'Achète ton ticket sur le site' },
  { num: 3, text: 'Paie 500 FCFA avec Wave Business sécurisé' },
  { num: 4, text: 'Tu reçois ton ticket direct sur le site' },
  { num: 5, text: 'Dimanche 20h GMT, tirage automatique sur le site' },
  { num: 6, text: 'Si tu gagnes, tu reçois ton argent direct' },
];

const FAQ_ITEMS = [
  {
    q: "Est-ce que c'est vrai ?",
    a: 'Oui, le tirage se fait automatiquement sur le site chaque dimanche à 20h GMT parmi les tickets payés, et le paiement du gagnant est envoyé sous 5 minutes.',
  },
  {
    q: 'Comment je paie ?',
    a: 'Direct sur le site avec Wave Business (HOFF TECH GROUPE), sécurisé par Wave.',
  },
  {
    q: 'Je suis hors Sénégal, je peux jouer ?',
    a: 'Oui, si tu as Wave, tu peux jouer.',
  },
  {
    q: 'Quand je reçois mon argent ?',
    a: 'Le soir même du tirage, en 5 minutes.',
  },
];

function formatLiveCountdown(ms: number): string {
  if (ms <= 0) return 'Tirage automatique en cours...';
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) return `${days}j ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  return `${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
}

export const HomePage: React.FC<HomePageProps> = ({
  drawState,
  isSignedIn,
  onBuyClick,
}) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [imgError, setImgError] = useState(false);
  const [autoStatus, setAutoStatus] = useState<AutoDrawStatus | null>(null);
  const [msLeft, setMsLeft] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const loadAutoStatus = async () => {
      try {
        const res = await fetch('/api/draw/auto-status');
        if (!res.ok) return;
        const data = (await res.json()) as AutoDrawStatus;
        if (active) {
          setAutoStatus(data);
          setMsLeft(data.msUntilDraw);
        }
      } catch {
        // Ignore transient network errors
      }
    };

    void loadAutoStatus();
    const pollId = setInterval(loadAutoStatus, 30_000);
    return () => {
      active = false;
      clearInterval(pollId);
    };
  }, []);

  useEffect(() => {
    if (msLeft === null) return;
    const timer = setInterval(() => {
      setMsLeft((prev) => (prev !== null ? Math.max(0, prev - 1000) : null));
    }, 1000);
    return () => clearInterval(timer);
  }, [msLeft !== null]);

  const sold = Math.min(drawState.soldCount, drawState.maxTickets);
  const remaining = Math.max(0, drawState.maxTickets - sold);
  const percent = Math.min(100, Math.round((sold / drawState.maxTickets) * 100));

  const displayedWinners =
    autoStatus?.latestWinners && autoStatus.latestWinners.length > 0
      ? autoStatus.latestWinners
      : drawState.lastDrawWinners;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-16 space-y-10 sm:space-y-14">
      {/* 2. HERO */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-6 py-2">
          <div className="space-y-4">
            <p className="text-sm sm:text-base font-extrabold tracking-wide text-[#FF6B00]">
              {drawState.title || 'GROS LOTO DE DIMANCHE'}
            </p>

            <h1 className="text-4xl sm:text-6xl lg:text-[4rem] font-extrabold leading-[1.03] tracking-tight text-white [text-wrap:balance] tabular-nums">
              <span className="text-[#FFD700]">20.000 FCFA</span> À GAGNER
            </h1>

            <p className="text-base sm:text-xl text-gray-200 font-medium leading-relaxed max-w-2xl">
              Tirage automatique Dimanche à 20h GMT directement sur le site
            </p>

            {msLeft !== null && (
              <div className="inline-flex items-center gap-2.5 rounded-2xl bg-[#161627] border border-[#FFD700]/40 px-4 py-2.5 text-sm font-bold text-[#FFD700] tabular-nums">
                <Clock className="w-4 h-4 text-[#FF6B00] shrink-0" />
                <span>Prochain tirage auto : {formatLiveCountdown(msLeft)}</span>
              </div>
            )}
          </div>

          {/* Badges pays */}
          <div className="flex flex-wrap gap-2 pt-1">
            {COUNTRIES.map((country) => (
              <span
                key={country.name}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs sm:text-sm font-medium text-gray-100"
              >
                <span>{country.flag}</span>
                <span>{country.shortName}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Hero Visual */}
        <div className="lg:col-span-5 rounded-3xl overflow-hidden border border-[#FFD700]/30 bg-[#171728] relative min-h-[220px] lg:min-h-[300px]">
          {!imgError ? (
            <img
              src="/src/assets/images/hero_sunu_loto_1796142999132.jpg"
              alt="Tickets dorés SUNU LOTO et sphère de tirage"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full min-h-[220px] flex flex-col items-center justify-center bg-gradient-to-br from-[#1b1b30] via-[#131322] to-[#0f0f1a] p-6 text-center">
              <Ticket className="w-14 h-14 text-[#FFD700] mb-3" />
              <p className="text-xl font-extrabold text-[#FFD700]">SUNU LOTO</p>
              <p className="text-xs text-gray-300 mt-1">
                Tirage automatique chaque dimanche 20h GMT sur le site
              </p>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0f0f1a]/85 via-transparent to-transparent pointer-events-none" />
          <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs sm:text-sm font-semibold text-white">
            <span>Ticket officiel 500 FCFA</span>
            <span className="text-[#FFD700] tabular-nums">100 tickets max</span>
          </div>
        </div>
      </section>

      {/* 3. COMPTEUR */}
      <section aria-label="Compteur de tickets">
        <div className="rounded-3xl border-2 border-[#FFD700] bg-[#161627] p-5 sm:p-7 shadow-xl shadow-black/30">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <h2 className="text-lg sm:text-2xl font-extrabold text-white tabular-nums">
              Tickets vendus : <span className="text-[#FFD700]">{sold}</span> /{' '}
              {drawState.maxTickets}
            </h2>
            <span className="text-sm sm:text-base font-extrabold text-[#FFD700] tabular-nums">
              {percent}%
            </span>
          </div>

          <div
            className="w-full h-4 sm:h-5 rounded-full bg-[#0f0f1a] border border-white/10 overflow-hidden"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#FF6B00] to-[#FFD700] transition-all duration-500"
              style={{ width: `${Math.max(percent, 4)}%` }}
            />
          </div>

          <p className="mt-4 text-sm sm:text-base font-bold text-[#FF6B00] tabular-nums">
            {remaining > 0
              ? `Plus que ${remaining} tickets ! Dépêche-toi`
              : 'Tirage complet ! Tirage automatique dimanche à 20h GMT'}
          </p>
        </div>

        <div className="mt-4 flex justify-center">
          <a
            href={buildInviteFriendWhatsAppUrl(
              typeof window !== 'undefined' ? window.location.origin : 'https://sunuloto.sn'
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto min-h-[52px] rounded-2xl bg-[#25D366] text-[#072613] font-extrabold text-sm sm:text-base px-6 py-3 hover:brightness-105 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 shadow-lg shadow-[#25D366]/20"
          >
            <span>📲 Inviter un ami sur WhatsApp</span>
          </a>
        </div>
      </section>

      {/* 4. PRIX */}
      <section aria-label="Prix et gains">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-3xl border border-white/15 bg-[#161627] p-5 flex flex-col justify-between">
            <p className="text-xs font-semibold text-gray-400">Prix du ticket</p>
            <p className="text-xl sm:text-2xl font-extrabold text-white mt-2 tabular-nums">
              Ticket : 500 FCFA seulement
            </p>
          </div>

          <div className="rounded-3xl border border-[#FFD700]/60 bg-[#1a1826] p-5 flex flex-col justify-between">
            <p className="text-xs font-semibold text-[#FFD700]">Grand Prix</p>
            <p className="text-xl sm:text-2xl font-extrabold text-[#FFD700] mt-2 tabular-nums">
              1er Gagnant : 20.000 FCFA
            </p>
          </div>

          <div className="rounded-3xl border border-[#FF6B00]/40 bg-[#161627] p-5 flex flex-col justify-between">
            <p className="text-xs font-semibold text-[#FF6B00]">2ème Prix</p>
            <p className="text-xl sm:text-2xl font-extrabold text-white mt-2 tabular-nums">
              2ème Gagnant : 5.000 FCFA
            </p>
          </div>

          <div className="rounded-3xl border border-white/15 bg-[#161627] p-5 flex flex-col justify-between">
            <p className="text-xs font-semibold text-gray-300">3ème Prix</p>
            <p className="text-xl sm:text-2xl font-extrabold text-white mt-2 tabular-nums">
              3ème Gagnant : 2.000 FCFA
            </p>
          </div>
        </div>
      </section>

      {/* 5. BOUTON PRINCIPAL */}
      <section className="text-center space-y-3">
        <button
          type="button"
          onClick={onBuyClick}
          className="w-full min-h-[68px] sm:min-h-[76px] rounded-3xl bg-gradient-to-r from-[#FFD700] via-[#ffdf2b] to-[#FF6B00] text-[#0f0f1a] font-extrabold text-lg sm:text-2xl px-6 py-4 shadow-xl shadow-[#FF6B00]/20 hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer"
        >
          🎟️ ACHETER MON TICKET - 500 FCFA
        </button>
        <p className="text-xs sm:text-sm text-gray-300 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#FFD700] shrink-0" />
          <span>
            {isSignedIn
              ? 'Paiement sécurisé via Wave Business • Ticket immédiat sur le site'
              : 'Connecte-toi ou crée ton compte en 30 secondes pour acheter ton ticket'}
          </span>
        </p>
      </section>

      {/* 6. COMMENT JOUER ? */}
      <section className="space-y-5">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
          COMMENT JOUER ?
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {HOW_TO_PLAY_STEPS.map((step) => (
            <div
              key={step.num}
              className="rounded-3xl border border-white/10 bg-[#161627] p-5 flex items-start gap-4"
            >
              <span className="w-10 h-10 rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-lg flex items-center justify-center shrink-0 tabular-nums">
                {step.num}
              </span>
              <p className="text-base font-semibold text-gray-100 leading-snug pt-1.5">
                {step.text}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 7. GAGNANTS SEMAINE DERNIÈRE / DERNIER TIRAGE AUTOMATIQUE */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            {autoStatus?.lastAutoDrawAtIso
              ? 'GAGNANTS DU DERNIER TIRAGE AUTOMATIQUE'
              : 'GAGNANTS SEMAINE DERNIÈRE'}
          </h2>
          {autoStatus?.lastAutoDrawAtIso && (
            <span className="text-xs font-semibold text-emerald-300">
              Tiré automatiquement sur le site
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {displayedWinners.map((winner, idx) => (
            <div
              key={`${winner.ticketCode}-${idx}`}
              className="rounded-3xl border border-emerald-500/30 bg-[#161627] p-5 space-y-2"
            >
              <p className="text-base sm:text-lg font-bold text-white leading-snug">
                ✅ {winner.name} - {winner.cityOrCountry} {winner.flag}
              </p>
              <div className="flex items-center justify-between pt-2 border-t border-white/10 text-sm">
                <span className="font-extrabold text-[#FFD700] tabular-nums">
                  {winner.prizeFcfa}
                </span>
                <span className="font-mono font-bold text-gray-300 tabular-nums">
                  Ticket {winner.ticketCode}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 8. BANNIÈRE TIRAGE AUTOMATIQUE */}
      <section>
        <div className="rounded-3xl border border-[#FFD700]/45 bg-gradient-to-r from-[#FF6B00]/20 via-[#1b1525] to-[#FFD700]/15 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-center gap-3 text-center">
          <Sparkles className="w-6 h-6 text-[#FFD700] shrink-0" />
          <p className="text-base sm:text-xl font-extrabold text-white">
            ⚡ TIRAGE AUTOMATIQUE DIMANCHE 20H GMT - Directement sur le site, 100% automatique
          </p>
        </div>
      </section>

      {/* 9. FAQ */}
      <section className="space-y-5">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
          QUESTIONS FRÉQUENTES (FAQ)
        </h2>
        <div className="space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="rounded-3xl border border-white/10 bg-[#161627] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full min-h-[56px] px-5 py-4 flex items-center justify-between gap-4 text-left font-bold text-base sm:text-lg text-white hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <span>{item.q}</span>
                  {isOpen ? (
                    <ChevronUp className="w-5 h-5 text-[#FFD700] shrink-0" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-gray-400 shrink-0" />
                  )}
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 text-sm sm:text-base text-gray-300 leading-relaxed border-t border-white/5 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Second Conversion CTA at bottom of page */}
      <section className="pt-2">
        <button
          type="button"
          onClick={onBuyClick}
          className="w-full min-h-[64px] rounded-3xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-lg sm:text-xl px-6 py-4 hover:bg-[#ffe138] active:scale-[0.99] transition-all cursor-pointer"
        >
          🎟️ ACHETER MON TICKET - 500 FCFA
        </button>
      </section>
    </main>
  );
};
