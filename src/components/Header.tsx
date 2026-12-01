import React from 'react';
import { LogOut, ShieldCheck, Ticket, User } from 'lucide-react';
import { AppView } from '../types';

interface HeaderProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  isSignedIn: boolean;
  firstName: string;
  isAdmin: boolean;
  onLogout: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  onNavigate,
  isSignedIn,
  firstName,
  isAdmin,
  onLogout,
}) => {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0f0f1a]/95 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Logo + Sous-titre */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-[#FFD700] rounded-xl"
        >
          <div className="flex items-center gap-2">
            <span className="text-xl sm:text-2xl font-extrabold tracking-tight text-white group-hover:text-[#FFD700] transition-colors whitespace-nowrap">
              🎟️ SUNU LOTO
            </span>
          </div>
          <p className="text-[11px] sm:text-xs text-gray-300 mt-0.5 leading-tight">
            🌍 Pour toute l&apos;Afrique • Basé au Sénégal 🇸🇳
          </p>
        </button>

        {/* Boutons à droite */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {!isSignedIn ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className={`min-h-[44px] px-4 py-2 rounded-2xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currentView === 'login'
                    ? 'bg-white/15 text-[#FFD700] border border-[#FFD700]/40'
                    : 'bg-white/5 text-white border border-white/15 hover:bg-white/10'
                }`}
              >
                Se Connecter
              </button>
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className={`min-h-[44px] px-4 py-2 rounded-2xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currentView === 'register'
                    ? 'bg-[#FF6B00] text-white'
                    : 'bg-[#FFD700] text-[#0f0f1a] hover:bg-[#ffe138]'
                }`}
              >
                Créer un compte
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
              <span className="text-sm font-semibold text-[#FFD700] px-2 whitespace-nowrap">
                Salam, {firstName} 👋
              </span>

              <button
                type="button"
                onClick={() => onNavigate('account')}
                className={`min-h-[44px] px-3.5 py-2 rounded-2xl text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currentView === 'account'
                    ? 'bg-[#FFD700] text-[#0f0f1a]'
                    : 'bg-white/10 text-white hover:bg-white/15 border border-white/15'
                }`}
              >
                <User className="w-4 h-4" />
                <span>Mon Compte</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('buy')}
                className={`min-h-[44px] px-3.5 py-2 rounded-2xl text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  currentView === 'buy'
                    ? 'bg-[#FF6B00] text-white'
                    : 'bg-[#FFD700]/15 text-[#FFD700] border border-[#FFD700]/40 hover:bg-[#FFD700]/25'
                }`}
              >
                <Ticket className="w-4 h-4" />
                <span className="hidden sm:inline">Acheter</span>
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className={`min-h-[44px] px-3.5 py-2 rounded-2xl text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    currentView === 'admin'
                      ? 'bg-[#FF6B00] text-white'
                      : 'bg-[#FF6B00]/20 text-[#FF6B00] border border-[#FF6B00]/40 hover:bg-[#FF6B00]/30'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Admin</span>
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                className="min-h-[44px] px-3 py-2 rounded-2xl text-sm font-medium text-gray-300 hover:text-white hover:bg-white/10 border border-white/10 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Déconnexion"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Déconnexion</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
