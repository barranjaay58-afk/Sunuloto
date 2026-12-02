import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  ADMIN_EMAIL,
  AppView,
  DEFAULT_DRAW_STATE,
  DrawState,
  generateReferralCode,
  Ticket,
  UserProfile,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { AuthView } from './components/AuthView';
import { BuyTicketView } from './components/BuyTicketView';
import { AccountView } from './components/AccountView';
import { AdminView } from './components/AdminView';
import { InfoPagesView } from './components/InfoPagesView';
import { FloatingWhatsAppButton } from './components/FloatingWhatsAppButton';
import { buildDirectSupportUrl, SUPPORT_WHATSAPP_DISPLAY } from './utils/whatsapp';

function AppContent() {
  const [view, setView] = useState<AppView>('home');
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [needsProfileCompletion, setNeedsProfileCompletion] = useState(false);
  const [isAdminDoc, setIsAdminDoc] = useState(false);
  const [drawState, setDrawState] = useState<DrawState>(DEFAULT_DRAW_STATE);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [intendedBuyAfterAuth, setIntendedBuyAfterAuth] = useState(false);
  const [resumePendingTickets, setResumePendingTickets] = useState<Ticket[]>([]);
  const [justPaidBanner, setJustPaidBanner] = useState(false);
  const [initialReferralCode, setInitialReferralCode] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = (params.get('parrain') || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 24);
      if (fromUrl) {
        window.sessionStorage.setItem('sunu_loto_parrain', fromUrl);
        return fromUrl;
      }
      return window.sessionStorage.getItem('sunu_loto_parrain') || '';
    } catch {
      return '';
    }
  });

  const isAdmin =
    !!firebaseUser &&
    ((firebaseUser.email === ADMIN_EMAIL && firebaseUser.emailVerified) ||
      isAdminDoc);

  // Listen to public draw state (zero PII)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'draws', 'current'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as DrawState;
          setDrawState({
            ...DEFAULT_DRAW_STATE,
            ...data,
            lastDrawWinners:
              data.lastDrawWinners && data.lastDrawWinners.length > 0
                ? data.lastDrawWinners
                : DEFAULT_DRAW_STATE.lastDrawWinners,
          });
        }
      },
      (err) => {
        console.warn('Draw state listener:', err.message);
      }
    );
    return () => unsub();
  }, []);

  // Listen to Firebase Auth state & real-time user profile
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setNeedsProfileCompletion(false);
        setIsAdminDoc(false);
        setTickets([]);
        setAuthReady(true);
        return;
      }

      try {
        const adminSnap = await getDoc(doc(db, 'admins', user.uid));
        setIsAdminDoc(adminSnap.exists());
      } catch {
        setIsAdminDoc(false);
      }

      unsubProfile = onSnapshot(
        doc(db, 'users', user.uid),
        async (userSnap) => {
          if (userSnap.exists()) {
            const data = userSnap.data() as UserProfile;
            setProfile(data);
            setNeedsProfileCompletion(false);

            // One-time initialization for legacy profiles created prior to referral/loyalty system
            if (!data.referralCode) {
              const code = generateReferralCode(user.uid);
              try {
                await setDoc(
                  doc(db, 'referralCodes', code),
                  {
                    code,
                    ownerUid: user.uid,
                    createdAt: serverTimestamp(),
                  },
                  { merge: false }
                ).catch(() => undefined);

                await updateDoc(doc(db, 'users', user.uid), {
                  referralCode: code,
                  balanceFcfa: 0,
                  referralProgress: 0,
                  totalReferrals: 0,
                  referralCreditAwarded: false,
                  referralHistory: [],
                  loyaltyCount: 0,
                  freeTicketsAvailable: 0,
                  updatedAt: serverTimestamp(),
                });
              } catch {
                // Non-blocking if already initialized
              }
            } else {
              if (typeof data.loyaltyCount !== 'number') {
                try {
                  await updateDoc(doc(db, 'users', user.uid), {
                    loyaltyCount: 0,
                    freeTicketsAvailable: 0,
                    updatedAt: serverTimestamp(),
                  });
                } catch {
                  // Non-blocking
                }
              }
              // Ensure referralCodes index doc exists
              try {
                const refIndexSnap = await getDoc(
                  doc(db, 'referralCodes', data.referralCode)
                );
                if (!refIndexSnap.exists()) {
                  await setDoc(doc(db, 'referralCodes', data.referralCode), {
                    code: data.referralCode,
                    ownerUid: user.uid,
                    createdAt: serverTimestamp(),
                  });
                }
              } catch {
                // Non-blocking index sync
              }
            }
          } else {
            setProfile(null);
            setNeedsProfileCompletion(true);
          }
          setAuthReady(true);
        },
        (err) => {
          setAuthReady(true);
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  // Listen to authenticated user's persistent tickets
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setTickets([]);
      return;
    }

    setLoadingTickets(true);
    const q = query(
      collection(db, 'tickets'),
      where('userId', '==', firebaseUser.uid)
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => d.data() as Ticket)
          .sort((a, b) => b.ticketNumber - a.ticketNumber);
        setTickets(list);
        setLoadingTickets(false);
      },
      (err) => {
        setLoadingTickets(false);
        handleFirestoreError(err, OperationType.LIST, 'tickets');
      }
    );

    return () => unsub();
  }, [authReady, firebaseUser]);

  const navigate = (nextView: AppView) => {
    setJustPaidBanner(false);
    setResumePendingTickets([]);
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBuyFromHome = () => {
    if (!firebaseUser) {
      setIntendedBuyAfterAuth(true);
      navigate('login');
      return;
    }
    if (needsProfileCompletion || !profile) {
      setIntendedBuyAfterAuth(true);
      navigate('login');
      return;
    }
    setResumePendingTickets([]);
    navigate('buy');
  };

  const handleAuthSuccess = (completedProfile: UserProfile) => {
    setProfile(completedProfile);
    setNeedsProfileCompletion(false);
    setInitialReferralCode('');
    try {
      window.sessionStorage.removeItem('sunu_loto_parrain');
    } catch {
      // ignore
    }
    if (intendedBuyAfterAuth) {
      setIntendedBuyAfterAuth(false);
      navigate('buy');
    } else {
      navigate('account');
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setIntendedBuyAfterAuth(false);
    navigate('home');
  };

  const firstName =
    profile?.fullName?.trim().split(/\s+/)[0] ||
    firebaseUser?.displayName?.trim().split(/\s+/)[0] ||
    'Joueur';

  return (
    <div className="min-h-screen flex flex-col bg-[#0f0f1a] text-white">
      <Header
        currentView={view}
        onNavigate={navigate}
        isSignedIn={!!firebaseUser}
        firstName={firstName}
        isAdmin={isAdmin}
        onLogout={handleLogout}
      />

      <div className="flex-1">
        {view === 'home' && (
          <HomePage
            drawState={drawState}
            isSignedIn={!!firebaseUser}
            onBuyClick={handleBuyFromHome}
          />
        )}

        {(view === 'login' || view === 'register') && (
          <AuthView
            mode={view}
            needsProfileCompletion={needsProfileCompletion}
            currentUid={firebaseUser?.uid || null}
            currentEmail={firebaseUser?.email || null}
            currentDisplayName={firebaseUser?.displayName || null}
            initialReferralCode={initialReferralCode}
            onSwitchMode={(m) => setView(m)}
            onSuccess={handleAuthSuccess}
          />
        )}

        {view === 'buy' &&
          (profile ? (
            <BuyTicketView
              profile={profile}
              drawState={drawState}
              initialPendingTickets={resumePendingTickets}
              onBack={() => navigate('account')}
              onPaymentCompleted={() => {
                setResumePendingTickets([]);
                setJustPaidBanner(true);
                setView('account');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onViewAccount={() => navigate('account')}
            />
          ) : (
            <AuthView
              mode="login"
              needsProfileCompletion={needsProfileCompletion}
              currentUid={firebaseUser?.uid || null}
              currentEmail={firebaseUser?.email || null}
              currentDisplayName={firebaseUser?.displayName || null}
              initialReferralCode={initialReferralCode}
              onSwitchMode={(m) => setView(m)}
              onSuccess={handleAuthSuccess}
            />
          ))}

        {view === 'account' &&
          (profile ? (
            <AccountView
              profile={profile}
              tickets={tickets}
              loadingTickets={loadingTickets}
              justPaidBanner={justPaidBanner}
              onBuyNewTicket={() => {
                setResumePendingTickets([]);
                navigate('buy');
              }}
              onResumeWavePayment={(ticket) => {
                setResumePendingTickets([ticket]);
                setView('buy');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onProfileUpdated={(updated) => setProfile(updated)}
            />
          ) : (
            <AuthView
              mode="login"
              needsProfileCompletion={needsProfileCompletion}
              currentUid={firebaseUser?.uid || null}
              currentEmail={firebaseUser?.email || null}
              currentDisplayName={firebaseUser?.displayName || null}
              initialReferralCode={initialReferralCode}
              onSwitchMode={(m) => setView(m)}
              onSuccess={handleAuthSuccess}
            />
          ))}

        {view === 'admin' && (
          <AdminView
            drawState={drawState}
            isVerifiedAdmin={isAdmin}
            userEmail={firebaseUser?.email || null}
            emailVerified={firebaseUser?.emailVerified || false}
          />
        )}

        {(view === 'about' || view === 'terms') && (
          <InfoPagesView
            mode={view}
            onSwitch={(m) => navigate(m)}
            onNavigate={navigate}
            onBuyClick={handleBuyFromHome}
          />
        )}
      </div>

      {/* 10. FOOTER */}
      <footer className="border-t border-white/10 bg-[#0b0b14] pt-8 pb-24 sm:pb-10 px-4 text-center">
        <div className="max-w-6xl mx-auto space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm text-gray-400">
            <p className="font-medium text-gray-300">
              SUNU LOTO © 2026 - Pour toute l&apos;Afrique - Basé au Sénégal 🇸🇳 - 18 ans +
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="hover:text-[#FFD700] transition-colors cursor-pointer"
              >
                Accueil
              </button>
              <button
                type="button"
                onClick={() => navigate('about')}
                className="hover:text-[#FFD700] transition-colors cursor-pointer"
              >
                À propos de nous
              </button>
              <button
                type="button"
                onClick={() => navigate('terms')}
                className="hover:text-[#FFD700] transition-colors cursor-pointer"
              >
                Conditions
              </button>
              <button
                type="button"
                onClick={() => navigate(firebaseUser ? 'account' : 'login')}
                className="hover:text-[#FFD700] transition-colors cursor-pointer"
              >
                Mon Compte
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigate('admin')}
                  className="text-[#FF6B00] hover:underline font-semibold cursor-pointer"
                >
                  Admin
                </button>
              )}
            </div>
          </div>

          <p className="text-xs sm:text-sm text-gray-300 font-semibold pt-2 border-t border-white/5">
            Support WhatsApp :{' '}
            <a
              href={buildDirectSupportUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#25D366] hover:underline font-extrabold tabular-nums"
            >
              {SUPPORT_WHATSAPP_DISPLAY}
            </a>{' '}
            - HOFF TECH GROUPE
          </p>
        </div>
      </footer>

      <FloatingWhatsAppButton />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
