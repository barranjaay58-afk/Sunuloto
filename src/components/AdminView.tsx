import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  Dices,
  ExternalLink,
  Gift,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Trophy,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  DrawState,
  generateReferralCode,
  getCountryFlag,
  LastDrawWinner,
  ReferralHistoryItem,
  Ticket,
  UserProfile,
} from '../types';
import {
  ChatSpace,
  connectGoogleWorkspace,
  fetchRecentGmailMessages,
  getWorkspaceAccessToken,
  GmailSummary,
  listGoogleChatSpaces,
  postGoogleChatMessage,
  sendGmailMessage,
} from '../workspace';
import {
  buildWinnerAlertWhatsAppUrl,
  normalizeWhatsAppDigits,
} from '../utils/whatsapp';

interface AdminViewProps {
  drawState: DrawState;
  isVerifiedAdmin: boolean;
  userEmail: string | null;
  emailVerified: boolean;
}

interface WhatsAppNotificationLog {
  id: string;
  type: 'reminder_2h' | 'winner_congrats' | 'auto_draw';
  ticketCode: string;
  recipientName: string;
  recipientPhoneMasked: string;
  message: string;
  status: 'sent' | 'not_configured' | 'error' | 'info';
  detail?: string;
  timestampIso: string;
}

interface WhatsAppStatusPayload {
  configured: boolean;
  scheduledDrawIso: string;
  msUntilDraw: number;
  pendingCount: number;
  remindedCount: number;
  logs: WhatsAppNotificationLog[];
}

interface PendingConfirmAction {
  kind: 'gmail_winner' | 'gmail_pending' | 'chat_announce';
  title: string;
  description: string;
  recipientsLabel: string;
  messagePreview: string;
  onConfirm: () => Promise<void>;
}

interface VerificationBatch {
  waveReference: string;
  ownerName: string;
  ownerWhatsapp: string;
  ownerCountry: Ticket['ownerCountry'];
  ownerEmail: string;
  tickets: Ticket[];
  totalAmountFcfa: number;
  status: 'verifying' | 'pending';
  clickTimeFormatted: string;
  sortMs: number;
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return 'Tirage imminent / en cours';
  const totalMins = Math.floor(ms / 60_000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}j ${hours}h ${mins}min`;
  return `${hours}h ${mins}min`;
}

function formatFirestoreTimestamp(ts: unknown): { label: string; ms: number } {
  if (!ts) return { label: 'À l’instant', ms: 0 };
  try {
    const maybeTs = ts as { toDate?: () => Date; seconds?: number };
    const d =
      typeof maybeTs.toDate === 'function'
        ? maybeTs.toDate()
        : typeof maybeTs.seconds === 'number'
        ? new Date(maybeTs.seconds * 1000)
        : new Date(String(ts));
    if (Number.isNaN(d.getTime())) return { label: '—', ms: 0 };
    return {
      label: d.toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      ms: d.getTime(),
    };
  } catch {
    return { label: '—', ms: 0 };
  }
}

export const AdminView: React.FC<AdminViewProps> = ({
  drawState,
  isVerifiedAdmin,
  userEmail,
  emailVerified,
}) => {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [players, setPlayers] = useState<UserProfile[]>([]);
  const [playerSearch, setPlayerSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'verifying' | 'pending' | 'paid' | 'rejected'
  >('all');
  const [drawnWinners, setDrawnWinners] = useState<Ticket[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [savingWinners, setSavingWinners] = useState(false);
  const [busyBatchRef, setBusyBatchRef] = useState<string | null>(null);
  const [waveUrlInput, setWaveUrlInput] = useState(drawState.waveMerchantUrl || '');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // WhatsApp API state
  const [waStatus, setWaStatus] = useState<WhatsAppStatusPayload | null>(null);
  const [waSending, setWaSending] = useState(false);
  const [drawDateInput, setDrawDateInput] = useState('');

  // Google Workspace (Gmail & Google Chat) state
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(() =>
    getWorkspaceAccessToken()
  );
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [gmailMessages, setGmailMessages] = useState<GmailSummary[]>([]);
  const [chatSpaces, setChatSpaces] = useState<ChatSpace[]>([]);
  const [selectedSpace, setSelectedSpace] = useState<string>('');
  const [chatConfigNotice, setChatConfigNotice] = useState<string>('');
  const [confirmModal, setConfirmModal] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    setWaveUrlInput(drawState.waveMerchantUrl || '');
  }, [drawState.waveMerchantUrl]);

  const fetchWhatsAppStatus = useCallback(async () => {
    if (!isVerifiedAdmin) return;
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;
      const res = await fetch('/api/whatsapp/status', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as WhatsAppStatusPayload;
      setWaStatus(data);
      if (!drawDateInput && data.scheduledDrawIso) {
        setDrawDateInput(data.scheduledDrawIso.slice(0, 16));
      }
    } catch {
      // Ignore transient poll errors
    }
  }, [isVerifiedAdmin, drawDateInput]);

  useEffect(() => {
    if (!isVerifiedAdmin) {
      setLoading(false);
      return;
    }

    const q = collection(db, 'tickets');
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => d.data() as Ticket)
          .sort((a, b) => b.ticketNumber - a.ticketNumber);
        setTickets(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'tickets');
      }
    );

    return () => unsub();
  }, [isVerifiedAdmin]);

  // Listen to all registered players for referral & balance supervision
  useEffect(() => {
    if (!isVerifiedAdmin) return;
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => d.data() as UserProfile)
          .sort((a, b) => (b.totalReferrals || 0) - (a.totalReferrals || 0));
        setPlayers(list);
      },
      (error) => {
        console.warn('Users list listener:', error.message);
      }
    );
    return () => unsub();
  }, [isVerifiedAdmin]);

  // Sync pending/verifying and ONLY verified paid tickets to backend automatic draw & WhatsApp scheduler
  useEffect(() => {
    if (!isVerifiedAdmin || loading) return;
    const pendingList = tickets.filter(
      (t) => t.status === 'pending' || t.status === 'verifying'
    );
    const paidList = tickets.filter((t) => t.status === 'paid');

    const sync = async () => {
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) return;
        await fetch('/api/whatsapp/sync-pending', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            tickets: pendingList.map((t) => ({
              ticketId: t.ticketId,
              ticketCode: t.ticketCode,
              ownerName: t.ownerName,
              ownerCountry: t.ownerCountry,
              ownerWhatsapp: t.ownerWhatsapp,
              userId: t.userId,
            })),
            paidTickets: paidList.map((t) => ({
              ticketId: t.ticketId,
              ticketCode: t.ticketCode,
              ownerName: t.ownerName,
              ownerCountry: t.ownerCountry,
              ownerWhatsapp: t.ownerWhatsapp,
              userId: t.userId,
            })),
          }),
        });
        await fetchWhatsAppStatus();
      } catch {
        // Non-blocking sync
      }
    };

    void sync();
  }, [tickets, isVerifiedAdmin, loading, fetchWhatsAppStatus]);

  const loadWorkspaceData = useCallback(
    async (token: string) => {
      setWorkspaceLoading(true);
      setChatConfigNotice('');
      try {
        const emails = await fetchRecentGmailMessages(token);
        setGmailMessages(emails);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Impossible de charger Gmail.'
        );
      }

      try {
        const spaces = await listGoogleChatSpaces(token);
        setChatSpaces(spaces);
        if (spaces.length > 0 && !selectedSpace) {
          setSelectedSpace(spaces[0].name);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'CHAT_APP_NOT_CONFIGURED') {
          setChatConfigNotice('CHAT_APP_NOT_CONFIGURED');
        } else if (msg === 'CHAT_WORKSPACE_REQUIRED') {
          setChatConfigNotice('CHAT_WORKSPACE_REQUIRED');
        } else if (msg) {
          setChatConfigNotice(msg);
        }
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [selectedSpace]
  );

  if (!isVerifiedAdmin) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-12">
        <div className="rounded-3xl border border-red-500/40 bg-[#161627] p-7 text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-red-400 mx-auto" />
          <h1 className="text-xl font-extrabold text-white">Accès Administrateur requis</h1>
          <p className="text-sm text-gray-300">
            {userEmail === 'barranjaay58@gmail.com' && !emailVerified
              ? 'Ton compte admin doit être connecté avec Google (email vérifié) pour accéder au tableau de bord.'
              : 'Cette page est réservée à l’administrateur SUNU LOTO.'}
          </p>
        </div>
      </main>
    );
  }

  // Strictly separate statuses — ONLY status === 'paid' participates in the draw!
  const paidTickets = tickets.filter((t) => t.status === 'paid');
  const verifyingTickets = tickets.filter((t) => t.status === 'verifying');
  const pendingTickets = tickets.filter((t) => t.status === 'pending');
  const rejectedTickets = tickets.filter((t) => t.status === 'rejected');

  // Group verifying & pending tickets by Wave payment batch for clear manual verification
  const verificationBatches: VerificationBatch[] = (() => {
    const map = new Map<string, Ticket[]>();
    for (const t of [...verifyingTickets, ...pendingTickets]) {
      const key = `${t.waveReference}_${t.status}`;
      const list = map.get(key) || [];
      list.push(t);
      map.set(key, list);
    }

    const batches: VerificationBatch[] = [];
    for (const group of map.values()) {
      const first = group[0];
      const timeInfo = formatFirestoreTimestamp(
        first.paymentClaimedAt || first.updatedAt || first.createdAt
      );
      batches.push({
        waveReference: first.waveReference,
        ownerName: first.ownerName,
        ownerWhatsapp: first.ownerWhatsapp,
        ownerCountry: first.ownerCountry,
        ownerEmail: first.ownerEmail,
        tickets: group.sort((a, b) => a.ticketNumber - b.ticketNumber),
        totalAmountFcfa: group.length * 500,
        status: first.status === 'verifying' ? 'verifying' : 'pending',
        clickTimeFormatted: timeInfo.label,
        sortMs: timeInfo.ms,
      });
    }

    return batches.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'verifying' ? -1 : 1;
      return b.sortMs - a.sortMs;
    });
  })();

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      t.ownerName.toLowerCase().includes(q) ||
      t.ticketCode.toLowerCase().includes(q) ||
      t.ownerWhatsapp.toLowerCase().includes(q) ||
      t.ownerCountry.toLowerCase().includes(q)
    );
  });

  // Admin clicks [✅ VALIDER LE PAIEMENT] or [❌ REFUSER] on a batch or single ticket
  const handleAdminDecision = async (
    targetTickets: Ticket[],
    decision: 'paid' | 'rejected',
    batchKey: string
  ) => {
    setBusyBatchRef(batchKey);
    setStatusMessage('');
    setErrorMessage('');

    try {
      const batch = writeBatch(db);
      let newlyPaidDelta = 0;

      for (const t of targetTickets) {
        if (decision === 'paid' && t.status !== 'paid') newlyPaidDelta++;
        if (decision === 'rejected' && t.status === 'paid') newlyPaidDelta--;

        batch.update(doc(db, 'tickets', t.ticketId), {
          status: decision,
          paidAt: decision === 'paid' ? serverTimestamp() : null,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      if (newlyPaidDelta !== 0) {
        const nextSold = Math.max(
          0,
          Math.min(drawState.maxTickets, (drawState.soldCount || 12) + newlyPaidDelta)
        );
        await setDoc(
          doc(db, 'draws', 'current'),
          {
            drawId: 'current',
            title: drawState.title,
            drawSchedule: drawState.drawSchedule,
            soldCount: nextSold,
            nextTicketNumber: drawState.nextTicketNumber,
            maxTickets: drawState.maxTickets,
            waveMerchantUrl: drawState.waveMerchantUrl,
            lastDrawWinners: drawState.lastDrawWinners,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }

      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (idToken) {
          await fetch('/api/whatsapp/mark-paid', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              ticketIds: targetTickets.map((t) => t.ticketId),
            }),
          });
        }
      } catch {
        // Non-blocking cleanup
      }

      let referralNote = '';
      let loyaltyNote = '';
      if (decision === 'paid') {
        const newlyPaidCountByUser = new Map<string, number>();
        for (const t of targetTickets) {
          if (t.status !== 'paid' && t.paymentMethod !== 'loyalty') {
            newlyPaidCountByUser.set(
              t.userId,
              (newlyPaidCountByUser.get(t.userId) || 0) + 1
            );
          }
        }

        for (const [buyerUid, newlyPaidCount] of newlyPaidCountByUser.entries()) {
          if (newlyPaidCount <= 0) continue;
          try {
            const rewardResult = await runTransaction(db, async (tx) => {
              const buyerRef = doc(db, 'users', buyerUid);
              const buyerSnap = await tx.get(buyerRef);
              if (!buyerSnap.exists()) return null;

              const buyerData = buyerSnap.data() as UserProfile;
              const referrerUid = buyerData.referredByUid;
              const canCreditReferral =
                !!referrerUid &&
                referrerUid !== buyerUid &&
                !buyerData.referralCreditAwarded;

              let referrerSnap = null;
              if (canCreditReferral && referrerUid) {
                referrerSnap = await tx.get(doc(db, 'users', referrerUid));
              }

              // 1. Loyalty 5 + 1 calculation
              const prevLoyalty = buyerData.loyaltyCount || 0;
              const prevFree = buyerData.freeTicketsAvailable || 0;
              const rawLoyalty = prevLoyalty + newlyPaidCount;
              const unlockedFree = Math.floor(rawLoyalty / 5);
              const nextLoyalty = rawLoyalty % 5;
              const nextFree = prevFree + unlockedFree;

              const buyerUpdates: Record<string, unknown> = {
                loyaltyCount: nextLoyalty,
                freeTicketsAvailable: nextFree,
                updatedAt: serverTimestamp(),
              };

              let refSummary: {
                referrerName: string;
                unlockedBonus: boolean;
                nextProgress: number;
              } | null = null;

              // 2. Referral 3 + 150 FCFA calculation
              if (canCreditReferral && referrerUid && referrerSnap && referrerSnap.exists()) {
                const referrerRef = doc(db, 'users', referrerUid);
                const referrerData = referrerSnap.data() as UserProfile;
                const prevProgress = referrerData.referralProgress || 0;
                const prevTotal = referrerData.totalReferrals || 0;
                const prevBalance = referrerData.balanceFcfa || 0;
                const prevHistory = Array.isArray(referrerData.referralHistory)
                  ? referrerData.referralHistory
                  : [];

                const nextTotal = prevTotal + 1;
                const rawProgress = prevProgress + 1;
                const unlockedBonus = rawProgress >= 3;
                const nextProgress = unlockedBonus ? rawProgress % 3 : rawProgress;
                const nextBalance = unlockedBonus ? prevBalance + 150 : prevBalance;

                let nextHistory: ReferralHistoryItem[] = prevHistory;
                if (unlockedBonus) {
                  const dateLabel = new Date().toLocaleDateString('fr-FR');
                  const entry: ReferralHistoryItem = {
                    id: `ref_${Date.now()}_${buyerUid.slice(0, 6)}`,
                    amountFcfa: 150,
                    message: `Tu as gagné +150 FCFA - 3 amis parrainés - ${dateLabel}`,
                    createdAtIso: new Date().toISOString(),
                  };
                  nextHistory = [entry, ...prevHistory].slice(0, 200);
                }

                buyerUpdates.referralCreditAwarded = true;
                tx.update(referrerRef, {
                  referralProgress: nextProgress,
                  totalReferrals: nextTotal,
                  balanceFcfa: nextBalance,
                  referralHistory: nextHistory,
                  updatedAt: serverTimestamp(),
                });

                refSummary = {
                  referrerName: referrerData.fullName,
                  unlockedBonus,
                  nextProgress,
                };
              }

              tx.update(buyerRef, buyerUpdates);

              return {
                unlockedFree,
                nextLoyalty,
                refSummary,
              };
            });

            if (rewardResult) {
              if (rewardResult.unlockedFree > 0) {
                loyaltyNote = ` 🎟️ Fidélité 5/5 atteinte : +${rewardResult.unlockedFree} ticket(s) GRATUIT(S) débloqué(s) !`;
              }
              if (rewardResult.refSummary) {
                referralNote = rewardResult.refSummary.unlockedBonus
                  ? ` 🎁 Bonus +150 FCFA crédité au parrain ${rewardResult.refSummary.referrerName} (palier 3/3 atteint, compteur remis à 0) !`
                  : ` 👥 Parrainage validé pour ${rewardResult.refSummary.referrerName} (${rewardResult.refSummary.nextProgress}/3).`;
              }
            }
          } catch (txErr) {
            console.warn('Loyalty/Referral transaction warning:', txErr);
          }
        }
      }

      const codes = targetTickets.map((t) => t.ticketCode).join(', ');
      setStatusMessage(
        decision === 'paid'
          ? `Paiement validé ✅ pour ${targetTickets[0].ownerName} (${codes}). Ticket(s) admis au tirage !${loyaltyNote}${referralNote}`
          : `Paiement refusé ❌ pour ${targetTickets[0].ownerName} (${codes}). Ticket(s) annulé(s).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'tickets');
    } finally {
      setBusyBatchRef(null);
    }
  };

  // Random draw ONLY picks from paidTickets (status === 'paid')
  const handleRandomDraw = () => {
    const eligiblePaid = tickets.filter((t) => t.status === 'paid');
    if (eligiblePaid.length === 0) {
      setStatusMessage('Aucun ticket Payé ✅ disponible pour lancer le tirage.');
      return;
    }
    setStatusMessage('');
    setErrorMessage('');
    setDrawing(true);

    const pool = [...eligiblePaid];
    for (let i = pool.length - 1; i > 0; i--) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      const j = buf[0] % (i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const winners = pool.slice(0, Math.min(3, pool.length));
    setTimeout(() => {
      setDrawnWinners(winners);
      setDrawing(false);
    }, 600);
  };

  const handlePublishWinners = async () => {
    if (drawnWinners.length === 0) return;
    setSavingWinners(true);
    setStatusMessage('');
    setErrorMessage('');

    const prizes = ['20.000 FCFA', '5.000 FCFA', '2.000 FCFA'];
    const publicWinners: LastDrawWinner[] = drawnWinners.map((w, idx) => {
      const parts = w.ownerName.trim().split(/\s+/);
      const shortName =
        parts.length > 1
          ? `${parts[0]} ${parts[1][0]?.toUpperCase() || ''}.`
          : w.ownerName;
      return {
        name: shortName,
        cityOrCountry: w.ownerCountry,
        flag: getCountryFlag(w.ownerCountry),
        prizeFcfa: prizes[idx] || '2.000 FCFA',
        ticketCode: w.ticketCode,
      };
    });

    try {
      const batch = writeBatch(db);
      drawnWinners.forEach((w, idx) => {
        batch.update(doc(db, 'tickets', w.ticketId), {
          winnerRank: idx + 1,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();

      await setDoc(doc(db, 'draws', 'current'), {
        drawId: 'current',
        title: drawState.title,
        drawSchedule: drawState.drawSchedule,
        soldCount: drawState.soldCount,
        nextTicketNumber: drawState.nextTicketNumber,
        maxTickets: drawState.maxTickets,
        waveMerchantUrl: drawState.waveMerchantUrl,
        lastDrawWinners: publicWinners,
        updatedAt: serverTimestamp(),
      });

      let waNote = '';
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (idToken) {
          const waRes = await fetch('/api/whatsapp/notify-winners', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              winners: drawnWinners.map((w, idx) => ({
                ticketId: w.ticketId,
                ticketCode: w.ticketCode,
                ownerName: w.ownerName,
                ownerWhatsapp: w.ownerWhatsapp,
                rank: idx + 1,
                prizeFcfa: prizes[idx] || '2.000 FCFA',
              })),
            }),
          });
          if (waRes.ok) {
            const waData = (await waRes.json()) as { configured: boolean; count: number };
            waNote = waData.configured
              ? ` ${waData.count} message(s) WhatsApp de félicitations envoyé(s) !`
              : ` ${waData.count} félicitation(s) WhatsApp enregistrée(s) dans le journal.`;
            await fetchWhatsAppStatus();
          }
        }
      } catch {
        // Non-blocking WhatsApp notification
      }

      setStatusMessage(
        `Gagnants enregistrés et publiés sur la page d'accueil !${waNote}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'draws/current');
    } finally {
      setSavingWinners(false);
    }
  };

  const handleTriggerPendingRemindersNow = async () => {
    setWaSending(true);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;
      const res = await fetch('/api/whatsapp/send-pending-reminders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
        setErrorMessage("Impossible de déclencher les rappels WhatsApp.");
      } else {
        const data = (await res.json()) as { configured: boolean; count: number };
        setStatusMessage(
          data.configured
            ? `${data.count} rappel(s) WhatsApp envoyé(s) aux tickets En attente.`
            : `${data.count} rappel(s) enregistré(s) dans le journal (Secrets WhatsApp requis pour l'envoi réel).`
        );
        await fetchWhatsAppStatus();
      }
    } finally {
      setWaSending(false);
    }
  };

  const handleUpdateDrawSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawDateInput) return;
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;
      const iso = new Date(drawDateInput).toISOString();
      await fetch('/api/whatsapp/sync-pending', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          scheduledDrawIso: iso,
          tickets: [...verifyingTickets, ...pendingTickets].map((t) => ({
            ticketId: t.ticketId,
            ticketCode: t.ticketCode,
            ownerName: t.ownerName,
            ownerCountry: t.ownerCountry,
            ownerWhatsapp: t.ownerWhatsapp,
            userId: t.userId,
          })),
          paidTickets: paidTickets.map((t) => ({
            ticketId: t.ticketId,
            ticketCode: t.ticketCode,
            ownerName: t.ownerName,
            ownerCountry: t.ownerCountry,
            ownerWhatsapp: t.ownerWhatsapp,
            userId: t.userId,
          })),
        }),
      });
      await fetchWhatsAppStatus();
      setStatusMessage(
        'Date/heure du prochain tirage automatique mise à jour.'
      );
    } catch {
      setErrorMessage("Format de date invalide pour le tirage.");
    }
  };

  const handleConnectWorkspace = async () => {
    setErrorMessage('');
    setWorkspaceLoading(true);
    try {
      const { accessToken } = await connectGoogleWorkspace();
      setWorkspaceToken(accessToken);
      await loadWorkspaceData(accessToken);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Connexion Google Workspace annulée ou impossible.'
      );
      setWorkspaceLoading(false);
    }
  };

  const requestConfirmSendWinnerEmails = () => {
    if (!workspaceToken || drawnWinners.length === 0) return;
    const prizes = ['20.000 FCFA', '5.000 FCFA', '2.000 FCFA'];
    const recipients = drawnWinners
      .map((w, i) => `${w.ownerEmail} (${w.ticketCode} - ${prizes[i] || '2.000 FCFA'})`)
      .join(', ');

    setConfirmModal({
      kind: 'gmail_winner',
      title: 'Confirmer l’envoi Gmail aux gagnants',
      description: `Tu vas envoyer ${drawnWinners.length} email(s) officiel(s) de félicitations depuis ton compte Gmail.`,
      recipientsLabel: recipients,
      messagePreview: `Objet : 🎉 Félicitations ! Ton ticket SUNU LOTO a gagné !\n\nSalam ${drawnWinners[0].ownerName}, ton ticket ${drawnWinners[0].ticketCode} a remporté ${prizes[0]}...`,
      onConfirm: async () => {
        for (let i = 0; i < drawnWinners.length; i++) {
          const w = drawnWinners[i];
          const prize = prizes[i] || '2.000 FCFA';
          await sendGmailMessage(
            workspaceToken,
            w.ownerEmail,
            `🎉 Félicitations ${w.ownerName} ! Ton ticket SUNU LOTO ${w.ticketCode} a gagné ${prize}`,
            `Salam ${w.ownerName} 👋,\n\nFélicitations ! Ton ticket SUNU LOTO ${w.ticketCode} vient de remporter le prix de ${prize} lors du tirage officiel.\n\nNotre équipe te contacte sur WhatsApp (${w.ownerWhatsapp}) pour t'envoyer ton gain sur Wave dans les 5 minutes.\n\nÀ très vite,\nL'équipe SUNU LOTO 🇸🇳`
          );
        }
        setStatusMessage(
          `${drawnWinners.length} email(s) de félicitations envoyé(s) via Gmail !`
        );
        await loadWorkspaceData(workspaceToken);
      },
    });
  };

  const requestConfirmSendPendingEmails = () => {
    const allWaiting = [...verifyingTickets, ...pendingTickets];
    if (!workspaceToken || allWaiting.length === 0) return;
    const uniqueTargets = Array.from(
      new Map(allWaiting.map((t) => [t.ownerEmail, t])).values()
    );
    const recipients = uniqueTargets
      .map((t) => `${t.ownerEmail} (${t.ticketCode})`)
      .join(', ');

    setConfirmModal({
      kind: 'gmail_pending',
      title: 'Confirmer le rappel Gmail (Tickets En attente)',
      description: `Tu vas envoyer un email de rappel à ${uniqueTargets.length} joueur(s) ayant un ticket En attente.`,
      recipientsLabel: recipients,
      messagePreview:
        'Objet : ⏳ SUNU LOTO — Finalise ton ticket avant le tirage de dimanche 20h GMT\n\nTon ticket est toujours En attente 🟡. Règle 500 FCFA via Wave Business avant le tirage !',
      onConfirm: async () => {
        for (const t of uniqueTargets) {
          await sendGmailMessage(
            workspaceToken,
            t.ownerEmail,
            `⏳ Rappel SUNU LOTO : ton ticket ${t.ticketCode} est En attente`,
            `Salam ${t.ownerName} 👋,\n\nTon ticket SUNU LOTO ${t.ticketCode} est actuellement En attente 🟡.\nFinalise ton paiement Wave Business de 500 FCFA sur le site avant le tirage de Dimanche 20h GMT pour tenter de gagner 20.000 FCFA !\n\nBonne chance,\nSUNU LOTO 🇸🇳`
          );
        }
        setStatusMessage(
          `${uniqueTargets.length} email(s) de rappel envoyé(s) via Gmail !`
        );
        await loadWorkspaceData(workspaceToken);
      },
    });
  };

  const requestConfirmPostToChat = () => {
    if (!workspaceToken || !selectedSpace) return;
    const spaceObj = chatSpaces.find((s) => s.name === selectedSpace);
    const spaceLabel = spaceObj?.displayName || selectedSpace;

    const summaryLines =
      drawnWinners.length > 0
        ? drawnWinners
            .map(
              (w, i) =>
                `• ${i + 1}er/ème : ${w.ownerName} (${w.ownerCountry}) — Ticket ${w.ticketCode}`
            )
            .join('\n')
        : drawState.lastDrawWinners
            .map(
              (w) => `• ${w.name} (${w.cityOrCountry}) — ${w.prizeFcfa} — Ticket ${w.ticketCode}`
            )
            .join('\n');

    const chatText = `🎟️ *SUNU LOTO — Point Tirage*\nTickets vendus : ${drawState.soldCount}/${drawState.maxTickets}\nÀ vérifier : ${verifyingTickets.length} | Payés : ${paidTickets.length}\n\n🏆 *Derniers Gagnants :*\n${summaryLines}`;

    setConfirmModal({
      kind: 'chat_announce',
      title: 'Confirmer la publication Google Chat',
      description: `Tu vas publier ce récapitulatif dans l'espace Google Chat sélectionné.`,
      recipientsLabel: spaceLabel,
      messagePreview: chatText,
      onConfirm: async () => {
        await postGoogleChatMessage(workspaceToken, selectedSpace, chatText);
        setStatusMessage(`Message publié dans Google Chat (${spaceLabel}) !`);
      },
    });
  };

  const handleSaveWaveUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage('');
    try {
      await setDoc(doc(db, 'draws', 'current'), {
        drawId: 'current',
        title: drawState.title,
        drawSchedule: drawState.drawSchedule,
        soldCount: drawState.soldCount,
        nextTicketNumber: drawState.nextTicketNumber,
        maxTickets: drawState.maxTickets,
        waveMerchantUrl: waveUrlInput.trim().slice(0, 300),
        lastDrawWinners: drawState.lastDrawWinners,
        updatedAt: serverTimestamp(),
      });
      setStatusMessage('Lien Wave Business mis à jour.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'draws/current');
    }
  };

  const formatWhatsappHref = (phone: string) => {
    const cleaned = normalizeWhatsAppDigits(phone);
    return `https://wa.me/${cleaned}`;
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#FFD700]">
            Administration SUNU LOTO — Contrôle Wave
          </h1>
          <p className="text-sm text-gray-300 mt-1">
            Vérifie les paiements Wave reçus sur HOFF TECH GROUPE avant de valider les tickets pour le tirage.
          </p>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-3 text-sm font-semibold text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-2xl bg-red-500/15 border border-red-500/40 px-4 py-3 text-sm font-semibold text-red-200">
          {errorMessage}
        </div>
      )}

      {/* KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-3xl border border-amber-400/50 bg-[#161627] p-5">
          <p className="text-xs text-amber-300 font-semibold">À vérifier (J&apos;ai payé)</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-amber-300 mt-1 tabular-nums">
            {verifyingTickets.length}
          </p>
        </div>
        <div className="rounded-3xl border border-emerald-500/35 bg-[#161627] p-5">
          <p className="text-xs text-emerald-300 font-semibold">Tickets Payés ✅</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-emerald-300 mt-1 tabular-nums">
            {paidTickets.length}
          </p>
        </div>
        <div className="rounded-3xl border border-white/15 bg-[#161627] p-5">
          <p className="text-xs text-gray-400">En attente (non cliqués)</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-white mt-1 tabular-nums">
            {pendingTickets.length}
          </p>
        </div>
        <div className="rounded-3xl border border-[#FFD700]/40 bg-[#161627] p-5">
          <p className="text-xs text-[#FFD700]">Recette Validée</p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#FFD700] mt-1 tabular-nums">
            {(paidTickets.length * 500).toLocaleString('fr-FR')} FCFA
          </p>
        </div>
      </section>

      {/* SECTION ANTI-FRAUDE : VÉRIFICATION MANUELLE WAVE */}
      <section className="rounded-3xl border-2 border-amber-400/70 bg-[#161627] p-5 sm:p-7 space-y-5 shadow-xl">
        <div className="space-y-2">
          <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0" />
            <span>Paiements Wave à vérifier ({verificationBatches.length})</span>
          </h2>
          <p className="text-sm text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-2xl px-4 py-3 font-medium">
            ⚠️ Vérifie d&apos;abord dans ton application <strong>Wave Business (HOFF TECH GROUPE)</strong> que tu as bien reçu l&apos;argent avant de cliquer sur <strong>✅ VALIDER LE PAIEMENT</strong>. Tant que tu n&apos;as pas validé, le ticket ne participe jamais au tirage.
          </p>
        </div>

        {verificationBatches.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">
            Aucun paiement en attente de vérification pour le moment.
          </p>
        ) : (
          <div className="space-y-3.5">
            {verificationBatches.map((batch) => {
              const batchKey = `${batch.waveReference}_${batch.status}`;
              const isBusy = busyBatchRef === batchKey;
              return (
                <div
                  key={batchKey}
                  className={`rounded-2xl border p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    batch.status === 'verifying'
                      ? 'border-amber-400/60 bg-[#1b1929]'
                      : 'border-white/10 bg-[#0f0f1a]'
                  }`}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 flex-1">
                    <div>
                      <p className="text-xs text-gray-400">Joueur</p>
                      <p className="font-bold text-white text-sm">{batch.ownerName}</p>
                      <p className="text-xs text-gray-400">
                        {getCountryFlag(batch.ownerCountry)} {batch.ownerCountry}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">WhatsApp</p>
                      <a
                        href={formatWhatsappHref(batch.ownerWhatsapp)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-bold text-emerald-300 hover:underline tabular-nums inline-flex items-center gap-1"
                      >
                        <span>{batch.ownerWhatsapp}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">Nombre de tickets</p>
                      <p className="font-bold text-white text-sm tabular-nums">
                        {batch.tickets.length} ticket(s)
                      </p>
                      <p className="text-xs font-mono text-[#FFD700] tabular-nums">
                        {batch.tickets.map((t) => t.ticketCode).join(', ')}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">Montant Wave</p>
                      <p className="text-base font-extrabold text-[#FFD700] tabular-nums">
                        {batch.totalAmountFcfa.toLocaleString('fr-FR')} FCFA
                      </p>
                      <p className="text-[11px] font-mono text-gray-400">
                        {batch.waveReference}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">Heure du clic</p>
                      <p className="text-xs font-semibold text-white tabular-nums">
                        {batch.clickTimeFormatted}
                      </p>
                      <span
                        className={`inline-block mt-1 text-[11px] font-bold ${
                          batch.status === 'verifying'
                            ? 'text-amber-300'
                            : 'text-gray-400'
                        }`}
                      >
                        {batch.status === 'verifying'
                          ? '🟡 A cliqué "J’AI PAYÉ"'
                          : '⏳ En attente'}
                      </span>
                    </div>
                  </div>

                  {/* 2 boutons obligatoires : VALIDER LE PAIEMENT & REFUSER */}
                  <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAdminDecision(batch.tickets, 'paid', batchKey)}
                      className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-500 text-[#0f0f1a] font-extrabold text-xs sm:text-sm hover:bg-emerald-400 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <span>✅ VALIDER LE PAIEMENT</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAdminDecision(batch.tickets, 'rejected', batchKey)}
                      className="min-h-[46px] px-4 py-2.5 rounded-xl bg-red-500/20 border border-red-500/50 text-red-200 font-extrabold text-xs sm:text-sm hover:bg-red-500/30 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <span>❌ REFUSER</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Tirage au hasard (UNIQUEMENT tickets Payé ✅) */}
      <section className="rounded-3xl border-2 border-[#FFD700]/60 bg-[#161627] p-6 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
              <Trophy className="w-6 h-6 text-[#FFD700]" />
              <span>Tirage (Tickets Payés ✅ uniquement)</span>
            </h2>
            <p className="text-sm text-gray-300 mt-1">
              Le tirage prend uniquement les {paidTickets.length} ticket(s) au statut Payé ✅, jamais les tickets En attente.
            </p>
          </div>

          <button
            type="button"
            disabled={drawing || paidTickets.length === 0}
            onClick={handleRandomDraw}
            className="min-h-[54px] rounded-2xl bg-gradient-to-r from-[#FFD700] to-[#FF6B00] text-[#0f0f1a] font-extrabold text-base px-6 py-3 hover:brightness-105 disabled:opacity-50 transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Dices className="w-5 h-5" />
            <span>
              {drawing ? 'Tirage en cours...' : '🎲 LANCER LE TIRAGE AU HASARD'}
            </span>
          </button>
        </div>

        {drawnWinners.length > 0 && (
          <div className="space-y-4 pt-3 border-t border-white/10">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {drawnWinners.map((winner, idx) => {
                const prizeLabel =
                  idx === 0
                    ? '1er Gagnant — 20.000 FCFA'
                    : idx === 1
                    ? '2ème Gagnant — 5.000 FCFA'
                    : '3ème Gagnant — 2.000 FCFA';
                return (
                  <div
                    key={winner.ticketId}
                    className="rounded-2xl border border-[#FFD700]/50 bg-[#0f0f1a] p-4 space-y-2"
                  >
                    <p className="text-xs font-extrabold text-[#FF6B00]">{prizeLabel}</p>
                    <p className="text-xl font-mono font-extrabold text-[#FFD700] tabular-nums">
                      TICKET {winner.ticketCode}
                    </p>
                    <p className="text-base font-bold text-white">{winner.ownerName}</p>
                    <p className="text-xs text-gray-300">
                      {getCountryFlag(winner.ownerCountry)} {winner.ownerCountry}
                    </p>
                    <a
                      href={buildWinnerAlertWhatsAppUrl(
                        winner.ownerWhatsapp,
                        winner.ownerName,
                        winner.ticketCode
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 min-h-[40px] w-full rounded-xl bg-[#25D366] text-[#072613] font-extrabold text-xs px-3.5 py-2 hover:brightness-105 transition-all inline-flex items-center justify-center gap-1.5"
                    >
                      <span>📲 WhatsApp</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={savingWinners}
              onClick={handlePublishWinners}
              className="min-h-[48px] rounded-2xl bg-emerald-500 text-[#0f0f1a] font-extrabold text-sm px-5 py-3 hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {savingWinners
                ? 'Validation et envoi WhatsApp...'
                : "✅ Valider le tirage & Féliciter les gagnants sur WhatsApp"}
            </button>
          </div>
        )}
      </section>

      {/* Rappels WhatsApp API & Tirage automatique */}
      <section className="rounded-3xl border border-emerald-500/40 bg-[#161627] p-6 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
              <BellRing className="w-6 h-6 text-emerald-400" />
              <span>Rappels &amp; Félicitations WhatsApp API</span>
            </h2>
            <p className="text-sm text-gray-300 mt-1">
              Rappel automatique 2h avant le tirage aux tickets non payés et félicitations automatiques aux gagnants.
            </p>
          </div>

          <span
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border self-start whitespace-nowrap ${
              waStatus?.configured
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                : 'bg-amber-500/15 text-amber-300 border-amber-400/40'
            }`}
          >
            {waStatus?.configured
              ? 'WhatsApp Cloud API connectée ✅'
              : 'Mode journalisation (Secrets requis)'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-4 space-y-1">
            <p className="text-xs text-gray-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#FFD700]" />
              <span>Tirage automatique actif ✅</span>
            </p>
            <p className="text-lg font-extrabold text-[#FFD700] tabular-nums">
              {waStatus ? formatCountdown(waStatus.msUntilDraw) : 'Dimanche 20h GMT'}
            </p>
            <p className="text-xs text-gray-400">
              {paidTickets.length} payé(s) éligible(s) • {verifyingTickets.length + pendingTickets.length} en attente
            </p>
          </div>

          <form
            onSubmit={handleUpdateDrawSchedule}
            className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-4 space-y-2"
          >
            <label className="block text-xs font-semibold text-gray-300">
              Ajuster date/heure du tirage (UTC)
            </label>
            <div className="flex gap-2">
              <input
                type="datetime-local"
                value={drawDateInput}
                onChange={(e) => setDrawDateInput(e.target.value)}
                className="flex-1 min-h-[40px] rounded-xl bg-[#161627] border border-white/15 px-3 text-xs text-white"
              />
              <button
                type="submit"
                className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white cursor-pointer"
              >
                OK
              </button>
            </div>
          </form>

          <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-4 flex flex-col justify-between gap-2">
            <p className="text-xs text-gray-300">
              Envoyer tout de suite le rappel aux {pendingTickets.length + verifyingTickets.length} ticket(s) non validés
            </p>
            <button
              type="button"
              disabled={waSending || pendingTickets.length + verifyingTickets.length === 0}
              onClick={handleTriggerPendingRemindersNow}
              className="min-h-[44px] w-full rounded-xl bg-emerald-500 text-[#0f0f1a] font-extrabold text-xs sm:text-sm px-4 py-2 hover:bg-emerald-400 disabled:opacity-45 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>
                {waSending ? 'Envoi...' : 'Envoyer rappels En attente maintenant'}
              </span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">
              Journal des envois WhatsApp ({waStatus?.logs.length || 0})
            </h3>
            <button
              type="button"
              onClick={fetchWhatsAppStatus}
              className="text-xs text-[#FFD700] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Actualiser</span>
            </button>
          </div>

          {!waStatus || waStatus.logs.length === 0 ? (
            <p className="text-xs text-gray-400 py-2">
              Aucun message WhatsApp déclenché pour l’instant.
            </p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {waStatus.logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-white/10 bg-[#161627] p-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-white">
                      {log.type === 'winner_congrats'
                        ? '🏆 Félicitations Gagnant'
                        : log.type === 'auto_draw'
                        ? '⚡ Tirage Automatique'
                        : '⏳ Rappel H-2h'}{' '}
                      — {log.recipientName} ({log.ticketCode})
                    </span>
                    <span
                      className={`font-bold ${
                        log.status === 'sent'
                          ? 'text-emerald-300'
                          : log.status === 'not_configured'
                          ? 'text-amber-300'
                          : log.status === 'info'
                          ? 'text-sky-300'
                          : 'text-red-300'
                      }`}
                    >
                      {log.status === 'sent'
                        ? 'Envoyé ✅'
                        : log.status === 'not_configured'
                        ? 'Prêt (Secrets WhatsApp requis)'
                        : log.status === 'info'
                        ? 'Exécuté'
                        : 'Erreur'}
                    </span>
                  </div>
                  <p className="text-gray-300">{log.message}</p>
                  {log.detail && <p className="text-amber-300/90">{log.detail}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Google Workspace : Gmail & Google Chat */}
      <section className="rounded-3xl border border-sky-400/35 bg-[#161627] p-6 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
              <Mail className="w-6 h-6 text-sky-400" />
              <span>Google Workspace : Gmail &amp; Google Chat</span>
            </h2>
            <p className="text-sm text-gray-300 mt-1">
              Envoie des emails officiels via Gmail et publie les résultats dans tes espaces Google Chat.
            </p>
          </div>

          {!workspaceToken ? (
            <button
              type="button"
              disabled={workspaceLoading}
              onClick={handleConnectWorkspace}
              className="min-h-[48px] rounded-xl bg-white text-[#1f1f1f] font-semibold text-sm px-4 py-2.5 border border-gray-300 hover:bg-gray-100 transition-colors flex items-center justify-center gap-3 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <svg className="w-5 h-5" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>
                {workspaceLoading ? 'Connexion...' : 'Sign in with Google (Gmail & Chat)'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => loadWorkspaceData(workspaceToken)}
              className="min-h-[44px] rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 font-bold text-xs px-4 py-2 flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Actualiser Gmail &amp; Chat</span>
            </button>
          )}
        </div>

        {workspaceToken && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Gmail Panel */}
            <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-5 space-y-4">
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#FFD700]" />
                <span>Gmail — Notifications &amp; Boîte</span>
              </h3>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={drawnWinners.length === 0}
                  onClick={requestConfirmSendWinnerEmails}
                  className="min-h-[44px] rounded-xl bg-[#FFD700] text-[#0f0f1a] font-bold text-xs px-4 py-2 hover:bg-[#ffe138] disabled:opacity-45 cursor-pointer"
                >
                  Envoyer félicitations Gmail ({drawnWinners.length})
                </button>
                <button
                  type="button"
                  disabled={pendingTickets.length + verifyingTickets.length === 0}
                  onClick={requestConfirmSendPendingEmails}
                  className="min-h-[44px] rounded-xl bg-white/10 text-white font-bold text-xs px-4 py-2 hover:bg-white/20 disabled:opacity-45 cursor-pointer"
                >
                  Rappel Gmail En attente ({pendingTickets.length + verifyingTickets.length})
                </button>
              </div>

              <div className="space-y-2 pt-2 border-t border-white/10">
                <p className="text-xs font-semibold text-gray-400">5 derniers emails</p>
                {gmailMessages.length === 0 ? (
                  <p className="text-xs text-gray-400">Aucun message récent chargé.</p>
                ) : (
                  gmailMessages.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-white/10 bg-[#161627] p-3 text-xs space-y-0.5"
                    >
                      <p className="font-bold text-white truncate">{m.subject}</p>
                      <p className="text-gray-400 truncate">{m.from}</p>
                      <p className="text-gray-300 line-clamp-2">{m.snippet}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Google Chat Panel */}
            <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-5 space-y-4">
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-400" />
                <span>Google Chat — Annonces d’équipe</span>
              </h3>

              {chatConfigNotice === 'CHAT_APP_NOT_CONFIGURED' ? (
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 p-4 text-xs text-amber-100 space-y-2">
                  <p className="font-bold">
                    Application Google Chat non configurée dans Google Cloud Console.
                  </p>
                  <p>
                    Configurez les informations de l&apos;application sur Google Chat API &gt; Configuration :
                  </p>
                  <a
                    href="https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=project-48ca1959-7079-4efe-9f9"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-bold text-[#FFD700] hover:underline"
                  >
                    <span>Ouvrir la configuration Google Chat API</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              ) : chatConfigNotice === 'CHAT_WORKSPACE_REQUIRED' ? (
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 p-4 text-xs text-amber-100 space-y-1">
                  <p className="font-bold">Compte Google Workspace professionnel requis</p>
                  <p>
                    L&apos;API Google Chat nécessite un compte Google Workspace Business ou Enterprise.
                  </p>
                </div>
              ) : chatConfigNotice ? (
                <p className="text-xs text-red-300">{chatConfigNotice}</p>
              ) : chatSpaces.length === 0 ? (
                <p className="text-xs text-gray-400">
                  Aucun espace Google Chat trouvé sur ce compte.
                </p>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                      Espace Google Chat cible
                    </label>
                    <select
                      value={selectedSpace}
                      onChange={(e) => setSelectedSpace(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl bg-[#161627] border border-white/15 px-3 text-sm text-white"
                    >
                      {chatSpaces.map((s) => (
                        <option key={s.name} value={s.name}>
                          {s.displayName || s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={!selectedSpace}
                    onClick={requestConfirmPostToChat}
                    className="min-h-[46px] w-full rounded-xl bg-emerald-500 text-[#0f0f1a] font-extrabold text-sm px-4 py-2.5 hover:bg-emerald-400 disabled:opacity-45 cursor-pointer"
                  >
                    Publier le point tirage dans Google Chat
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Historique complet de tous les tickets */}
      <section className="rounded-3xl border border-white/15 bg-[#161627] p-5 sm:p-7 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <h2 className="text-xl font-extrabold text-white">
            Tous les tickets ({filteredTickets.length})
          </h2>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Nom, #ticket, WhatsApp..."
                className="min-h-[44px] w-full sm:w-64 rounded-xl bg-[#0f0f1a] border border-white/15 pl-10 pr-4 text-sm text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0f0f1a] border border-white/10">
              {(
                [
                  { id: 'all', label: 'Tous' },
                  { id: 'verifying', label: `À vérifier (${verifyingTickets.length})` },
                  { id: 'paid', label: `Payés (${paidTickets.length})` },
                  { id: 'pending', label: `Attente (${pendingTickets.length})` },
                  { id: 'rejected', label: `Refusés (${rejectedTickets.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-[#FFD700] text-[#0f0f1a]'
                      : 'text-gray-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-gray-400 py-8 text-center">
            Chargement des tickets...
          </p>
        ) : filteredTickets.length === 0 ? (
          <p className="text-sm text-gray-400 py-8 text-center">
            Aucun ticket trouvé.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredTickets.map((ticket) => {
              const isPaid = ticket.status === 'paid';
              const isRejected = ticket.status === 'rejected';
              const isVerifying = ticket.status === 'verifying';
              const timeInfo = formatFirestoreTimestamp(
                ticket.paymentClaimedAt || ticket.createdAt
              );
              return (
                <div
                  key={ticket.ticketId}
                  className="rounded-2xl border border-white/10 bg-[#0f0f1a] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
                    <div>
                      <p className="font-mono font-extrabold text-base text-[#FFD700] tabular-nums">
                        {ticket.ticketCode}
                      </p>
                      <p className="text-xs text-gray-400 font-mono">
                        {ticket.waveReference}
                      </p>
                    </div>

                    <div>
                      <p className="font-bold text-white text-sm">{ticket.ownerName}</p>
                      <p className="text-xs text-gray-400">
                        {getCountryFlag(ticket.ownerCountry)} {ticket.ownerCountry}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">WhatsApp</p>
                      <a
                        href={formatWhatsappHref(ticket.ownerWhatsapp)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-bold text-emerald-300 hover:underline tabular-nums inline-flex items-center gap-1"
                      >
                        <span>{ticket.ownerWhatsapp}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">Statut &amp; Heure</p>
                      <p
                        className={`text-xs font-bold ${
                          isPaid
                            ? 'text-emerald-300'
                            : isRejected
                            ? 'text-red-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {isPaid
                          ? 'Payé ✅'
                          : isRejected
                          ? 'Refusé / Annulé ❌'
                          : isVerifying
                          ? '🟡 En vérification'
                          : '🟡 En attente'}
                      </p>
                      <p className="text-[11px] text-gray-400 tabular-nums">
                        {timeInfo.label}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isPaid && (
                      <a
                        href={buildWinnerAlertWhatsAppUrl(
                          ticket.ownerWhatsapp,
                          ticket.ownerName,
                          ticket.ticketCode
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#25D366] text-[#072613] text-xs font-extrabold hover:brightness-105 transition-all inline-flex items-center gap-1.5"
                      >
                        <span>📲 WhatsApp</span>
                      </a>
                    )}
                    {!isPaid && (
                      <button
                        type="button"
                        disabled={busyBatchRef === ticket.ticketId}
                        onClick={() =>
                          handleAdminDecision([ticket], 'paid', ticket.ticketId)
                        }
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-xs font-bold hover:bg-emerald-500/30 cursor-pointer"
                      >
                        ✅ VALIDER
                      </button>
                    )}
                    {!isRejected && (
                      <button
                        type="button"
                        disabled={busyBatchRef === ticket.ticketId}
                        onClick={() =>
                          handleAdminDecision([ticket], 'rejected', ticket.ticketId)
                        }
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-bold hover:bg-red-500/25 flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>REFUSER</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Joueurs, Soldes, Fidélité & Parrainages */}
      <section className="rounded-3xl border border-[#25D366]/40 bg-[#161627] p-5 sm:p-7 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
              <Users className="w-6 h-6 text-[#25D366]" />
              <span>Joueurs, Soldes, Fidélité &amp; Parrainages ({players.length})</span>
            </h2>
            <p className="text-xs sm:text-sm text-gray-300 mt-1">
              Suivi en direct : Solde, Fidélité (X / 5), Code Parrain, Compteur (X / 3) et Total amis parrainés.{' '}
              {players.filter((p) => (p.freeTicketsAvailable || 0) > 0).length > 0 && (
                <span className="text-[#FFD700] font-bold">
                  • 🎁 {players.filter((p) => (p.freeTicketsAvailable || 0) > 0).length} joueur(s) avec ticket gratuit en attente
                </span>
              )}
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={playerSearch}
              onChange={(e) => setPlayerSearch(e.target.value)}
              placeholder="Nom, WhatsApp, Code Parrain..."
              className="min-h-[44px] w-full sm:w-72 rounded-xl bg-[#0f0f1a] border border-white/15 pl-10 pr-4 text-sm text-white placeholder:text-gray-500 focus:border-[#FFD700] focus:outline-none"
            />
          </div>
        </div>

        {(() => {
          const filteredPlayers = players.filter((p) => {
            if (!playerSearch.trim()) return true;
            const q = playerSearch.toLowerCase();
            const code = (p.referralCode || generateReferralCode(p.uid)).toLowerCase();
            return (
              p.fullName.toLowerCase().includes(q) ||
              p.whatsapp.toLowerCase().includes(q) ||
              code.includes(q)
            );
          });

          if (filteredPlayers.length === 0) {
            return (
              <p className="text-sm text-gray-400 py-6 text-center">
                Aucun joueur trouvé.
              </p>
            );
          }

          return (
            <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
              {filteredPlayers.map((p) => {
                const code = p.referralCode || generateReferralCode(p.uid);
                const bal = p.balanceFcfa || 0;
                const progress = p.referralProgress || 0;
                const total = p.totalReferrals || 0;
                const freeCount = p.freeTicketsAvailable || 0;
                const rawLoyalty = p.loyaltyCount || 0;
                const displayedLoyalty = freeCount > 0 && rawLoyalty === 0 ? 5 : rawLoyalty;
                return (
                  <div
                    key={p.uid}
                    className={`rounded-2xl border p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-center ${
                      freeCount > 0
                        ? 'border-[#FFD700]/60 bg-[#1d1a14]'
                        : 'border-white/10 bg-[#0f0f1a]'
                    }`}
                  >
                    <div>
                      <p className="font-bold text-white text-sm">{p.fullName}</p>
                      <p className="text-xs text-gray-400">
                        {getCountryFlag(p.country)} {p.whatsapp}
                      </p>
                      {p.referredByCode && (
                        <p className="text-[11px] text-amber-300 mt-0.5">
                          Parrainé par : {p.referredByCode}{' '}
                          {p.referralCreditAwarded ? '✅' : '⏳'}
                        </p>
                      )}
                    </div>

                    <div>
                      <p className="text-xs text-gray-400 flex items-center gap-1">
                        <Wallet className="w-3 h-3 text-[#FFD700]" />
                        <span>Solde</span>
                      </p>
                      <p className="text-base font-extrabold text-[#FFD700] tabular-nums">
                        {bal.toLocaleString('fr-FR')} FCFA
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">Fidélité</p>
                      <p className="font-extrabold text-sm text-white tabular-nums">
                        Fidélité : {displayedLoyalty} / 5
                      </p>
                      {freeCount > 0 && (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-lg bg-[#FFD700]/20 border border-[#FFD700]/50 text-[#FFD700] text-[11px] font-extrabold">
                          🎁 {freeCount} ticket gratuit en attente
                        </span>
                      )}
                    </div>

                    <div>
                      <p className="text-xs text-gray-400 flex items-center gap-1">
                        <Gift className="w-3 h-3 text-[#25D366]" />
                        <span>Code Parrain</span>
                      </p>
                      <p className="font-mono font-bold text-sm text-emerald-300">
                        {code}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">Compteur</p>
                      <p className="font-extrabold text-sm text-white tabular-nums">
                        {progress} / 3
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-400">Total amis parrainés</p>
                      <p className="font-extrabold text-sm text-[#25D366] tabular-nums">
                        {total} ami(s)
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </section>

      {/* Paramètres Wave Business */}
      <section className="rounded-3xl border border-white/15 bg-[#161627] p-6 space-y-4">
        <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
          <Settings className="w-5 h-5 text-[#FFD700]" />
          <span>Lien officiel Wave Business</span>
        </h2>
        <form onSubmit={handleSaveWaveUrl} className="flex flex-col sm:flex-row gap-3">
          <input
            type="url"
            value={waveUrlInput}
            onChange={(e) => setWaveUrlInput(e.target.value)}
            placeholder="https://pay.wave.com/m/..."
            className="flex-1 min-h-[48px] rounded-2xl bg-[#0f0f1a] border border-white/15 px-4 text-sm text-white focus:border-[#FFD700] focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-[48px] rounded-2xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-sm px-6 py-3 hover:bg-[#ffe138] transition-colors whitespace-nowrap cursor-pointer"
          >
            Enregistrer le lien Wave
          </button>
        </form>
      </section>

      {/* Confirmation Modal obligatoire avant tout envoi Gmail ou Google Chat */}
      {confirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-lg w-full rounded-3xl border border-[#FFD700]/40 bg-[#161627] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-extrabold text-[#FFD700]">
                {confirmModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-gray-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-gray-200">{confirmModal.description}</p>

            <div className="rounded-2xl bg-[#0f0f1a] border border-white/10 p-3.5 text-xs space-y-2">
              <p className="text-gray-400">
                Destinataire(s) :{' '}
                <span className="text-white font-semibold">
                  {confirmModal.recipientsLabel}
                </span>
              </p>
              <p className="text-gray-300 whitespace-pre-line">
                {confirmModal.messagePreview}
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmModal(null)}
                className="min-h-[46px] rounded-xl bg-white/10 text-white font-bold text-sm px-5 py-2.5 hover:bg-white/15 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  setErrorMessage('');
                  try {
                    await confirmModal.onConfirm();
                    setConfirmModal(null);
                  } catch (err) {
                    setErrorMessage(
                      err instanceof Error ? err.message : "Erreur lors de l'envoi."
                    );
                    setConfirmModal(null);
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className="min-h-[46px] rounded-xl bg-[#FFD700] text-[#0f0f1a] font-extrabold text-sm px-5 py-2.5 hover:bg-[#ffe138] disabled:opacity-60 cursor-pointer"
              >
                {confirmBusy ? 'Envoi en cours...' : "Confirmer l'envoi"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
