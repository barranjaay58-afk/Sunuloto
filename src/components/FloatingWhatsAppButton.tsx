import React from 'react';
import { buildSupportFloatingUrl } from '../utils/whatsapp';

export const FloatingWhatsAppButton: React.FC = () => {
  return (
    <div className="fixed bottom-5 right-5 z-40 group flex items-center gap-2.5">
      <span
        role="tooltip"
        className="pointer-events-none hidden sm:inline-block opacity-0 group-hover:opacity-100 translate-x-2 group-hover:translate-x-0 transition-all duration-200 rounded-xl bg-[#161627] border border-[#25D366]/50 text-white text-xs font-bold px-3.5 py-2 shadow-xl whitespace-nowrap"
      >
        Besoin d&apos;aide ? WhatsApp 769768785
      </span>

      <a
        href={buildSupportFloatingUrl()}
        target="_blank"
        rel="noopener noreferrer"
        title="Besoin d'aide ? WhatsApp 769768785"
        aria-label="Besoin d'aide ? WhatsApp 769768785"
        className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#25D366] text-white shadow-2xl shadow-[#25D366]/35 border-2 border-white/20 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform"
      >
        <svg
          className="w-8 h-8 sm:w-9 sm:h-9 fill-current"
          viewBox="0 0 32 32"
          aria-hidden="true"
        >
          <path d="M16.004 3.2c-7.058 0-12.8 5.742-12.8 12.8 0 2.256.59 4.462 1.712 6.404L3.1 28.98l6.736-1.766a12.74 12.74 0 0 0 6.168 1.586h.006c7.058 0 12.794-5.742 12.794-12.8 0-3.42-1.332-6.634-3.75-9.052A12.716 12.716 0 0 0 16.004 3.2zm7.454 18.212c-.312.88-1.822 1.682-2.518 1.786-.646.096-1.464.136-2.362-.148-.544-.172-1.244-.404-2.14-.79-3.764-1.624-6.222-5.412-6.41-5.664-.188-.25-1.53-2.038-1.53-3.888s.968-2.758 1.312-3.134c.344-.376.75-.47 1-.47s.5.004.718.014c.23.012.538-.088.842.642.312.752 1.062 2.598 1.156 2.786.094.188.156.408.032.658-.126.25-.188.408-.376.626-.188.22-.394.49-.562.658-.188.188-.384.392-.164.768.218.376.97 1.6 2.084 2.592 1.432 1.276 2.638 1.672 3.014 1.86.376.188.594.156.814-.094.218-.25.938-1.096 1.188-1.472.25-.376.5-.314.844-.188.344.126 2.188 1.032 2.562 1.22.376.188.626.282.72.438.092.156.092.906-.22 1.786z" />
        </svg>
      </a>
    </div>
  );
};
