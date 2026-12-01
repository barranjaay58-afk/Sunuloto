import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Une erreur est survenue.' };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('SUNU LOTO ErrorBoundary:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0f0f1a] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl border border-[#FFD700]/30 bg-[#171728] p-8 text-center">
            <p className="text-3xl mb-3">🎟️</p>
            <h1 className="text-xl font-bold text-[#FFD700] mb-2">
              Oups, une erreur s’est produite
            </h1>
            <p className="text-sm text-gray-300 mb-6 leading-relaxed">
              Recharge la page pour continuer sur SUNU LOTO. Tes tickets enregistrés restent en sécurité.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-bold px-6 py-3 hover:bg-[#ffe138] transition-colors cursor-pointer"
            >
              Recharger la page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
