import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Gift, Lock, Mail, Phone, User } from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { COUNTRIES, Country, generateReferralCode, UserProfile } from '../types';

interface AuthViewProps {
  mode: 'login' | 'register';
  needsProfileCompletion: boolean;
  currentUid: string | null;
  currentEmail: string | null;
  currentDisplayName: string | null;
  initialReferralCode?: string;
  onSwitchMode: (mode: 'login' | 'register') => void;
  onSuccess: (profile: UserProfile) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  mode,
  needsProfileCompletion,
  currentUid,
  currentEmail,
  currentDisplayName,
  initialReferralCode = '',
  onSwitchMode,
  onSuccess,
}) => {
  const [fullName, setFullName] = useState(currentDisplayName || '');
  const [country, setCountry] = useState<Country>('Sénégal');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState(currentEmail || '');
  const [password, setPassword] = useState('');
  const [referralInput, setReferralInput] = useState(initialReferralCode);
  const [forgotMode, setForgotMode] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const countDigits = (value: string) => value.replace(/\D/g, '').length;

  const resolveReferralCode = async (
    rawCode: string,
    selfUid?: string | null
  ): Promise<{ uid: string | null; code: string | null; error?: string }> => {
    const clean = rawCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (!clean) return { uid: null, code: null };
    if (clean.length < 4 || clean.length > 24) {
      return { uid: null, code: null, error: 'Code parrain invalide.' };
    }
    try {
      const snap = await getDoc(doc(db, 'referralCodes', clean));
      if (!snap.exists()) {
        return {
          uid: null,
          code: null,
          error: 'Ce code parrain est introuvable. Vérifie-le ou laisse vide.',
        };
      }
      const ownerUid = snap.data().ownerUid as string;
      if (selfUid && ownerUid === selfUid) {
        return {
          uid: null,
          code: null,
          error: 'Tu ne peux pas utiliser ton propre code parrain.',
        };
      }
      return { uid: ownerUid, code: clean };
    } catch {
      return {
        uid: null,
        code: null,
        error: 'Impossible de vérifier le code parrain pour le moment.',
      };
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const cleanName = fullName.trim();
    const cleanWhatsapp = whatsapp.trim();
    const cleanEmail = email.trim();

    if (!cleanName || !country || !cleanWhatsapp || !cleanEmail || !password) {
      setError('Remplis tous les champs, le WhatsApp est obligatoire');
      return;
    }

    if (cleanName.length < 2) {
      setError('Entre ton nom complet (au moins 2 caractères).');
      return;
    }

    if (countDigits(cleanWhatsapp) < 9) {
      setError("Entre ton vrai numéro WhatsApp, c'est obligatoire pour recevoir ton gain");
      return;
    }

    if (password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères');
      return;
    }

    setLoading(true);
    try {
      const refResolved = await resolveReferralCode(referralInput, null);
      if (refResolved.error) {
        setError(refResolved.error);
        setLoading(false);
        return;
      }

      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: cleanName });

      const ownCode = generateReferralCode(cred.user.uid);
      const referredByUid =
        refResolved.uid && refResolved.uid !== cred.user.uid
          ? refResolved.uid
          : null;
      const referredByCode = referredByUid ? refResolved.code : null;

      const profileData: UserProfile = {
        uid: cred.user.uid,
        fullName: cleanName.slice(0, 100),
        country,
        whatsapp: cleanWhatsapp.slice(0, 25),
        email: cleanEmail.slice(0, 150),
        balanceFcfa: 0,
        referralCode: ownCode,
        referredByUid,
        referredByCode,
        referralProgress: 0,
        totalReferrals: 0,
        referralCreditAwarded: false,
        referralHistory: [],
        loyaltyCount: 0,
        freeTicketsAvailable: 0,
      };

      const userPath = `users/${cred.user.uid}`;
      try {
        await setDoc(doc(db, 'users', cred.user.uid), {
          ...profileData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'referralCodes', ownCode), {
          code: ownCode,
          ownerUid: cred.user.uid,
          createdAt: serverTimestamp(),
        }).catch(() => undefined);
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.CREATE, userPath);
      }

      onSuccess(profileData);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/email-already-in-use') {
        setError('Cet email est déjà utilisé. Connecte-toi plutôt.');
      } else if (code === 'auth/invalid-email') {
        setError('Adresse email invalide.');
      } else if (code === 'auth/weak-password') {
        setError('Le mot de passe doit contenir au moins 6 caractères.');
      } else if (code === 'auth/operation-not-allowed') {
        setError(
          "La connexion par Email/Mot de passe doit être activée dans Firebase Console (Authentication > Sign-in method > Email/Password). Tu peux aussi utiliser le bouton Google ci-dessous."
        );
      } else {
        setError("Impossible de créer le compte pour l'instant. Réessaie.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Entre ton email et ton mot de passe.');
      return;
    }

    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const userPath = `users/${cred.user.uid}`;
      try {
        const snap = await getDoc(doc(db, 'users', cred.user.uid));
        if (snap.exists()) {
          onSuccess(snap.data() as UserProfile);
        }
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.GET, userPath);
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/user-not-found' ||
        code === 'auth/wrong-password'
      ) {
        setError('Email ou mot de passe incorrect.');
      } else if (code === 'auth/operation-not-allowed') {
        setError(
          'La connexion par Email/Mot de passe doit être activée dans Firebase Console. Utilise Google en attendant.'
        );
      } else {
        setError('Connexion impossible. Vérifie tes identifiants.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const userPath = `users/${cred.user.uid}`;
      try {
        const snap = await getDoc(doc(db, 'users', cred.user.uid));
        if (snap.exists()) {
          onSuccess(snap.data() as UserProfile);
        } else {
          // App listener will automatically switch to profile completion form
          setFullName(cred.user.displayName || '');
          setEmail(cred.user.email || '');
        }
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.GET, userPath);
      }
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; message?: string };
      const code = firebaseErr?.code || 'unknown';
      const message =
        firebaseErr?.message || (err instanceof Error ? err.message : String(err));
      console.error('Google Auth Error:', code, message, err);
      if (code !== 'auth/popup-closed-by-user') {
        const errorText = `Erreur connexion Google (${code}) : ${message}`;
        setError(errorText);
        try {
          window.alert(errorText);
        } catch {
          // Ignore if alert is blocked in embedded iframe
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Entre ton adresse email pour réinitialiser ton mot de passe.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setInfoMessage(
        'Un email de réinitialisation vient d’être envoyé à ' + cleanEmail + '.'
      );
    } catch {
      setError("Impossible d'envoyer l'email de réinitialisation. Vérifie l'adresse.");
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = fullName.trim();
    const cleanWhatsapp = whatsapp.trim();
    const cleanEmail = (currentEmail || email).trim();

    if (!cleanName || !country || !cleanWhatsapp) {
      setError('Remplis tous les champs, le WhatsApp est obligatoire');
      return;
    }
    if (countDigits(cleanWhatsapp) < 9) {
      setError("Entre ton vrai numéro WhatsApp, c'est obligatoire pour recevoir ton gain");
      return;
    }
    if (!currentUid) return;

    setLoading(true);
    const refResolved = await resolveReferralCode(referralInput, currentUid);
    if (refResolved.error) {
      setError(refResolved.error);
      setLoading(false);
      return;
    }

    const ownCode = generateReferralCode(currentUid);
    const profileData: UserProfile = {
      uid: currentUid,
      fullName: cleanName.slice(0, 100),
      country,
      whatsapp: cleanWhatsapp.slice(0, 25),
      email: cleanEmail.slice(0, 150) || 'joueur@sunuloto.sn',
      balanceFcfa: 0,
      referralCode: ownCode,
      referredByUid: refResolved.uid,
      referredByCode: refResolved.code,
      referralProgress: 0,
      totalReferrals: 0,
      referralCreditAwarded: false,
      referralHistory: [],
      loyaltyCount: 0,
      freeTicketsAvailable: 0,
    };

    try {
      await setDoc(doc(db, 'users', currentUid), {
        ...profileData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'referralCodes', ownCode), {
        code: ownCode,
        ownerUid: currentUid,
        createdAt: serverTimestamp(),
      }).catch(() => undefined);
      onSuccess(profileData);
    } catch (fsErr) {
      handleFirestoreError(fsErr, OperationType.CREATE, `users/${currentUid}`);
    } finally {
      setLoading(false);
    }
  };

  // Profile completion step after Google sign-in
  if (needsProfileCompletion && currentUid) {
    return (
      <main className="max-w-lg mx-auto px-4 py-10">
        <div className="rounded-3xl border border-[#FFD700]/40 bg-[#161627] p-6 sm:p-8 shadow-2xl">
          <h1 className="text-2xl font-extrabold text-[#FFD700]">
            Finalise ton profil joueur
          </h1>
          <p className="text-sm text-gray-300 mt-2">
            Entre ton numéro WhatsApp pour recevoir tes gains en 5 minutes en cas de victoire.
          </p>

          {error && (
            <div className="mt-4 rounded-2xl bg-red-500/15 border border-red-500/50 p-3.5 flex items-start gap-2.5 text-sm text-red-200 font-medium">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleCompleteProfile} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Nom complet *
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ex : Awa Diop"
                className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 px-4 text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Pays *
              </label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value as Country)}
                className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 px-4 text-white focus:border-[#FFD700] focus:outline-none"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Numéro WhatsApp * (obligatoire)
              </label>
              <input
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="Ex : +221 77 123 45 67"
                className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 px-4 text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Code Parrain (optionnel)
              </label>
              <div className="relative">
                <Gift className="w-4 h-4 text-[#FFD700] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={referralInput}
                  onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
                  placeholder="Ex : SUNU..."
                  className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 pl-11 pr-4 text-white font-mono uppercase placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[54px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-base hover:bg-[#ffe138] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'Enregistrement...' : 'Valider et continuer 🎟️'}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-lg mx-auto px-4 py-8 sm:py-12">
      <div className="rounded-3xl border border-white/15 bg-[#161627] p-6 sm:p-8 shadow-2xl">
        {/* Tabs */}
        <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-[#0f0f1a] border border-white/10 mb-6">
          <button
            type="button"
            onClick={() => {
              setError('');
              setInfoMessage('');
              setForgotMode(false);
              onSwitchMode('login');
            }}
            className={`min-h-[44px] rounded-xl text-sm font-bold transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-[#FFD700] text-[#0f0f1a]'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            Se Connecter
          </button>
          <button
            type="button"
            onClick={() => {
              setError('');
              setInfoMessage('');
              setForgotMode(false);
              onSwitchMode('register');
            }}
            className={`min-h-[44px] rounded-xl text-sm font-bold transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-[#FFD700] text-[#0f0f1a]'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            Créer un compte
          </button>
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
          {forgotMode
            ? 'Mot de passe oublié'
            : mode === 'register'
            ? 'Créer ton compte SUNU LOTO'
            : 'Connexion à ton compte'}
        </h1>
        <p className="text-sm text-gray-300 mt-1.5">
          {forgotMode
            ? 'Reçois un lien par email pour créer un nouveau mot de passe.'
            : mode === 'register'
            ? 'Inscris-toi en 30 secondes pour acheter tes tickets à 500 FCFA.'
            : 'Accède à tes tickets et achète ta chance pour dimanche.'}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-2xl bg-red-500/15 border border-red-500/50 p-4 flex items-start gap-2.5 text-sm text-red-200 font-semibold"
          >
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {infoMessage && (
          <div className="mt-5 rounded-2xl bg-emerald-500/15 border border-emerald-500/50 p-4 flex items-start gap-2.5 text-sm text-emerald-200 font-semibold">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <span>{infoMessage}</span>
          </div>
        )}

        {forgotMode ? (
          <form onSubmit={handleForgotPassword} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Email *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ton@email.com"
                  className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 pl-11 pr-4 text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[52px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-base hover:bg-[#ffe138] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'Envoi en cours...' : 'Envoyer le lien'}
            </button>

            <button
              type="button"
              onClick={() => {
                setForgotMode(false);
                setError('');
                setInfoMessage('');
              }}
              className="w-full text-sm text-[#FFD700] font-semibold hover:underline py-2 cursor-pointer"
            >
              Retour à la connexion
            </button>
          </form>
        ) : mode === 'register' ? (
          <form onSubmit={handleRegister} noValidate className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Nom complet *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex : Awa Diop"
                  className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 pl-11 pr-4 text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Pays *
              </label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value as Country)}
                className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 px-4 text-white focus:border-[#FFD700] focus:outline-none"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Numéro WhatsApp * <span className="text-[#FF6B00]">(OBLIGATOIRE)</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="Ex : +221 77 123 45 67"
                  className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 pl-11 pr-4 text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
              <p className="text-xs text-gray-400 mt-1">
                Minimum 9 chiffres. Obligatoire pour t&apos;envoyer ton gain en 5 min.
              </p>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Email *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ton@email.com"
                  className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 pl-11 pr-4 text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Mot de passe * (min 6 caractères)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 pl-11 pr-4 text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Code Parrain (optionnel)
              </label>
              <div className="relative">
                <Gift className="w-4 h-4 text-[#FFD700] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={referralInput}
                  onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
                  placeholder="Ex : SUNU..."
                  className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 pl-11 pr-4 text-white font-mono uppercase placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[54px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-base hover:bg-[#ffe138] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'Création en cours...' : 'Créer mon compte 🎟️'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} noValidate className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-200 mb-1.5">
                Email *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ton@email.com"
                  className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 pl-11 pr-4 text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-semibold text-gray-200">
                  Mot de passe *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(true);
                    setError('');
                    setInfoMessage('');
                  }}
                  className="text-xs font-semibold text-[#FFD700] hover:underline cursor-pointer"
                >
                  Mot de passe oublié ?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 pl-11 pr-4 text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[54px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-base hover:bg-[#ffe138] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'Connexion...' : 'Se Connecter'}
            </button>
          </form>
        )}

        {!forgotMode && (
          <>
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-xs text-gray-400 font-medium">ou</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleAuth}
              className="w-full min-h-[50px] rounded-2xl bg-white text-[#0f0f1a] font-bold text-sm sm:text-base px-4 py-3 hover:bg-gray-100 disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>Continuer avec Google</span>
            </button>
          </>
        )}
      </div>
    </main>
  );
};
