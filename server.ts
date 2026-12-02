import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const ADMIN_EMAIL = 'barranjaay58@gmail.com';
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'auto_draw_state.json');

interface FirebaseConfigFile {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseApiKey(): string {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseConfigFile;
      return parsed.apiKey || '';
    }
  } catch (err) {
    console.error('Could not read firebase-applet-config.json:', err);
  }
  return '';
}

const FIREBASE_API_KEY = loadFirebaseApiKey();

interface QueueTicketEntry {
  ticketId: string;
  ticketCode: string;
  ownerName: string;
  ownerCountry?: string;
  ownerWhatsapp: string;
  userId: string;
}

interface PublicWinnerSummary {
  name: string;
  cityOrCountry: string;
  flag: string;
  prizeFcfa: string;
  ticketCode: string;
}

interface WinnerEntry {
  ticketId: string;
  ticketCode: string;
  ownerName: string;
  ownerWhatsapp: string;
  rank: number;
  prizeFcfa: string;
}

interface NotificationLog {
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

interface VerifiedFirebaseUser {
  localId: string;
  email: string;
  emailVerified: boolean;
}

interface PersistedDrawStore {
  scheduledDrawIso: string;
  lastAutoDrawAtIso: string | null;
  latestWinners: PublicWinnerSummary[];
  pendingTickets: QueueTicketEntry[];
  paidTickets: QueueTicketEntry[];
  remindedTicketIds: string[];
  logs: NotificationLog[];
}

function getNextSunday20hGmtIso(fromMs = Date.now()): string {
  const now = new Date(fromMs);
  const day = now.getUTCDay(); // 0 = Sunday
  const daysUntilSunday = (7 - day) % 7;
  const candidate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntilSunday, 20, 0, 0, 0)
  );
  if (candidate.getTime() <= fromMs) {
    candidate.setUTCDate(candidate.getUTCDate() + 7);
  }
  return candidate.toISOString();
}

function getFlagForCountry(country: string): string {
  const map: Record<string, string> = {
    Sénégal: '🇸🇳',
    "Côte d'Ivoire": '🇨🇮',
    Mali: '🇲🇱',
    Guinée: '🇬🇳',
    'Burkina Faso': '🇧🇫',
    Togo: '🇹🇬',
    Bénin: '🇧🇯',
    Cameroun: '🇨🇲',
  };
  return map[country] || '🌍';
}

function anonymizeDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length > 1 && parts[1]) {
    return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
  }
  return parts[0] || 'Joueur';
}

const pendingQueue = new Map<string, QueueTicketEntry>();
const paidPool = new Map<string, QueueTicketEntry>();
const remindedTicketIds = new Set<string>();
const notificationLogs: NotificationLog[] = [];
let scheduledDrawIso = getNextSunday20hGmtIso();
let lastAutoDrawAtIso: string | null = null;
let latestWinners: PublicWinnerSummary[] = [];
let isAutoDrawRunning = false;

function saveStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const payload: PersistedDrawStore = {
      scheduledDrawIso,
      lastAutoDrawAtIso,
      latestWinners,
      pendingTickets: Array.from(pendingQueue.values()),
      paidTickets: Array.from(paidPool.values()),
      remindedTicketIds: Array.from(remindedTicketIds),
      logs: notificationLogs.slice(0, 200),
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist auto draw state:', err);
  }
}

function loadStore(): void {
  try {
    if (!fs.existsSync(STORE_FILE)) return;
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedDrawStore>;
    if (typeof parsed.scheduledDrawIso === 'string' && !Number.isNaN(Date.parse(parsed.scheduledDrawIso))) {
      scheduledDrawIso = parsed.scheduledDrawIso;
    }
    if (typeof parsed.lastAutoDrawAtIso === 'string') {
      lastAutoDrawAtIso = parsed.lastAutoDrawAtIso;
    }
    if (Array.isArray(parsed.latestWinners)) {
      latestWinners = parsed.latestWinners.slice(0, 3);
    }
    if (Array.isArray(parsed.pendingTickets)) {
      for (const item of parsed.pendingTickets) {
        if (item?.ticketId) pendingQueue.set(item.ticketId, item);
      }
    }
    if (Array.isArray(parsed.paidTickets)) {
      for (const item of parsed.paidTickets) {
        if (item?.ticketId) paidPool.set(item.ticketId, item);
      }
    }
    if (Array.isArray(parsed.remindedTicketIds)) {
      for (const id of parsed.remindedTicketIds) {
        if (typeof id === 'string') remindedTicketIds.add(id);
      }
    }
    if (Array.isArray(parsed.logs)) {
      notificationLogs.push(...parsed.logs.slice(0, 200));
    }
  } catch (err) {
    console.error('Failed to load auto draw state:', err);
  }
}

loadStore();

function pushLog(entry: NotificationLog) {
  notificationLogs.unshift(entry);
  if (notificationLogs.length > 200) {
    notificationLogs.length = 200;
  }
  saveStore();
}

function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

function maskPhone(digits: string): string {
  if (digits.length <= 4) return '****';
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}

function isWhatsAppConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );
}

async function sendWhatsAppTextMessage(
  rawPhone: string,
  messageBody: string,
  logMeta: {
    type: 'reminder_2h' | 'winner_congrats';
    ticketCode: string;
    recipientName: string;
  }
): Promise<NotificationLog> {
  const digits = normalizePhoneDigits(rawPhone);
  const timestampIso = new Date().toISOString();
  const id = `wa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (digits.length < 9 || digits.length > 15) {
    const entry: NotificationLog = {
      id,
      type: logMeta.type,
      ticketCode: logMeta.ticketCode,
      recipientName: logMeta.recipientName,
      recipientPhoneMasked: maskPhone(digits),
      message: messageBody,
      status: 'error',
      detail: 'Numéro WhatsApp invalide (9 à 15 chiffres requis).',
      timestampIso,
    };
    pushLog(entry);
    return entry;
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0';

  if (!accessToken || !phoneNumberId) {
    const entry: NotificationLog = {
      id,
      type: logMeta.type,
      ticketCode: logMeta.ticketCode,
      recipientName: logMeta.recipientName,
      recipientPhoneMasked: maskPhone(digits),
      message: messageBody,
      status: 'not_configured',
      detail:
        'Variables WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID non configurées dans Secrets.',
      timestampIso,
    };
    pushLog(entry);
    return entry;
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: digits,
          type: 'text',
          text: {
            preview_url: false,
            body: messageBody,
          },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      const entry: NotificationLog = {
        id,
        type: logMeta.type,
        ticketCode: logMeta.ticketCode,
        recipientName: logMeta.recipientName,
        recipientPhoneMasked: maskPhone(digits),
        message: messageBody,
        status: 'error',
        detail: `WhatsApp API HTTP ${response.status}: ${errText.slice(0, 160)}`,
        timestampIso,
      };
      pushLog(entry);
      return entry;
    }

    const entry: NotificationLog = {
      id,
      type: logMeta.type,
      ticketCode: logMeta.ticketCode,
      recipientName: logMeta.recipientName,
      recipientPhoneMasked: maskPhone(digits),
      message: messageBody,
      status: 'sent',
      timestampIso,
    };
    pushLog(entry);
    return entry;
  } catch (err) {
    const entry: NotificationLog = {
      id,
      type: logMeta.type,
      ticketCode: logMeta.ticketCode,
      recipientName: logMeta.recipientName,
      recipientPhoneMasked: maskPhone(digits),
      message: messageBody,
      status: 'error',
      detail: err instanceof Error ? err.message : 'Erreur réseau WhatsApp API',
      timestampIso,
    };
    pushLog(entry);
    return entry;
  }
}

async function dispatchPendingReminders(forceAll = false): Promise<NotificationLog[]> {
  const results: NotificationLog[] = [];
  for (const ticket of pendingQueue.values()) {
    if (!forceAll && remindedTicketIds.has(ticket.ticketId)) {
      continue;
    }
    const body = `Salam ${ticket.ownerName} 👋 ! Ton ticket SUNU LOTO ${ticket.ticketCode} est toujours En attente 🟡. Le tirage automatique sur le site a lieu dans moins de 2 heures (Dimanche 20h GMT) ! Finalise ton paiement Wave (500 FCFA) pour tenter de gagner 20.000 FCFA 🎟️`;
    const log = await sendWhatsAppTextMessage(ticket.ownerWhatsapp, body, {
      type: 'reminder_2h',
      ticketCode: ticket.ticketCode,
      recipientName: ticket.ownerName,
    });
    remindedTicketIds.add(ticket.ticketId);
    results.push(log);
  }
  saveStore();
  return results;
}

async function executeAutomaticDraw(): Promise<void> {
  if (isAutoDrawRunning) return;
  isAutoDrawRunning = true;

  try {
    const pool = Array.from(paidPool.values());
    const nowIso = new Date().toISOString();

    if (pool.length > 0) {
      // Cryptographic Fisher-Yates shuffle
      for (let i = pool.length - 1; i > 0; i--) {
        const j = crypto.randomInt(0, i + 1);
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }

      const winners = pool.slice(0, Math.min(3, pool.length));
      const prizes = ['20.000 FCFA', '5.000 FCFA', '2.000 FCFA'];

      latestWinners = winners.map((w, idx) => ({
        name: anonymizeDisplayName(w.ownerName),
        cityOrCountry: w.ownerCountry || 'Sénégal',
        flag: getFlagForCountry(w.ownerCountry || 'Sénégal'),
        prizeFcfa: prizes[idx] || '2.000 FCFA',
        ticketCode: w.ticketCode,
      }));
      lastAutoDrawAtIso = nowIso;

      pushLog({
        id: `autodraw_${Date.now()}`,
        type: 'auto_draw',
        ticketCode: winners.map((w) => w.ticketCode).join(', '),
        recipientName: `${winners.length} gagnant(s)`,
        recipientPhoneMasked: 'Automatique',
        message: `Tirage automatique exécuté à 20h GMT parmi ${pool.length} ticket(s) payé(s). Gagnants : ${winners
          .map((w, i) => `${w.ticketCode} (${prizes[i]})`)
          .join(' • ')}`,
        status: 'info',
        timestampIso: nowIso,
      });

      for (let i = 0; i < winners.length; i++) {
        const w = winners[i];
        const prize = prizes[i] || '2.000 FCFA';
        const rankLabel = i === 0 ? '1er Prix' : i === 1 ? '2ème Prix' : '3ème Prix';
        const body = `🎉 FÉLICITATIONS ${w.ownerName} ! Ton ticket SUNU LOTO ${w.ticketCode} vient de GAGNER le ${rankLabel} (${prize}) au tirage automatique du site ! Notre équipe t'envoie ton gain sur Wave dans les 5 minutes 🇸🇳🏆`;
        await sendWhatsAppTextMessage(w.ownerWhatsapp, body, {
          type: 'winner_congrats',
          ticketCode: w.ticketCode,
          recipientName: w.ownerName,
        });
      }

      // Reset pools for the next weekly draw
      paidPool.clear();
      pendingQueue.clear();
      remindedTicketIds.clear();
    }

    // Advance scheduled draw to next Sunday 20:00 GMT
    scheduledDrawIso = getNextSunday20hGmtIso(Date.now() + 60_000);
    saveStore();
  } finally {
    isAutoDrawRunning = false;
  }
}

// Background scheduler running every 15 seconds:
// 1. Sends 2-hour pre-draw WhatsApp reminders to pending tickets
// 2. Automatically runs the random draw on the site at Sunday 20:00 GMT without admin intervention
setInterval(() => {
  const drawMs = Date.parse(scheduledDrawIso);
  if (Number.isNaN(drawMs)) return;
  const msUntilDraw = drawMs - Date.now();

  if (msUntilDraw > 0 && msUntilDraw <= TWO_HOURS_MS && pendingQueue.size > 0) {
    void dispatchPendingReminders(false);
  } else if (msUntilDraw <= 0) {
    void executeAutomaticDraw();
  }
}, 15_000);

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  if (!FIREBASE_API_KEY || !idToken) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;
    return {
      localId: u.localId,
      email: u.email || '',
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  firebaseUser?: VerifiedFirebaseUser;
}

async function requireSignedIn(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }
  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    res.status(401).json({ error: 'Jeton Firebase invalide ou expiré.' });
    return;
  }
  req.firebaseUser = user;
  next();
}

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  await requireSignedIn(req, res, () => {
    const user = req.firebaseUser;
    if (!user || user.email !== ADMIN_EMAIL || !user.emailVerified) {
      res.status(403).json({ error: 'Accès administrateur vérifié requis.' });
      return;
    }
    next();
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // Public automatic draw status (strictly zero PII)
  app.get('/api/draw/auto-status', (_req: Request, res: Response) => {
    const drawMs = Date.parse(scheduledDrawIso);
    const msUntilDraw = Number.isNaN(drawMs) ? 0 : Math.max(0, drawMs - Date.now());
    res.json({
      scheduledDrawIso,
      msUntilDraw,
      paidPoolCount: paidPool.size,
      lastAutoDrawAtIso,
      latestWinners,
    });
  });

  // Admin-only: register validated paid ticket(s) into the automatic draw pool
  app.post('/api/draw/register-paid', requireAdmin, (req: AuthedRequest, res: Response) => {
    const rawTickets = Array.isArray(req.body?.tickets) ? req.body.tickets : [];
    let added = 0;

    for (const item of rawTickets.slice(0, 10)) {
      if (
        typeof item?.ticketId === 'string' &&
        typeof item?.ticketCode === 'string' &&
        typeof item?.ownerName === 'string' &&
        typeof item?.ownerWhatsapp === 'string' &&
        typeof item?.userId === 'string'
      ) {
        const cleanId = item.ticketId.slice(0, 128);
        pendingQueue.delete(cleanId);
        paidPool.set(cleanId, {
          ticketId: cleanId,
          ticketCode: item.ticketCode.slice(0, 16),
          ownerName: item.ownerName.slice(0, 100),
          ownerCountry:
            typeof item?.ownerCountry === 'string'
              ? item.ownerCountry.slice(0, 40)
              : 'Sénégal',
          ownerWhatsapp: item.ownerWhatsapp.slice(0, 25),
          userId: item.userId.slice(0, 128),
        });
        added++;
      }
    }

    saveStore();
    res.json({ ok: true, added, paidPoolCount: paidPool.size });
  });

  // Admin: inspect WhatsApp & automatic draw status, countdown & logs
  app.get('/api/whatsapp/status', requireAdmin, (_req: Request, res: Response) => {
    const drawMs = Date.parse(scheduledDrawIso);
    const msUntilDraw = Number.isNaN(drawMs) ? 0 : Math.max(0, drawMs - Date.now());
    res.json({
      configured: isWhatsAppConfigured(),
      scheduledDrawIso,
      msUntilDraw,
      pendingCount: pendingQueue.size,
      paidPoolCount: paidPool.size,
      remindedCount: remindedTicketIds.size,
      lastAutoDrawAtIso,
      logs: notificationLogs.slice(0, 50),
    });
  });

  // Player: register pending ticket(s) immediately upon creation
  app.post('/api/whatsapp/register-pending', requireSignedIn, (req: AuthedRequest, res: Response) => {
    const uid = req.firebaseUser?.localId;
    const rawTickets = Array.isArray(req.body?.tickets) ? req.body.tickets : [];
    let added = 0;

    for (const item of rawTickets.slice(0, 5)) {
      if (
        typeof item?.ticketId === 'string' &&
        typeof item?.ticketCode === 'string' &&
        typeof item?.ownerName === 'string' &&
        typeof item?.ownerWhatsapp === 'string' &&
        uid
      ) {
        const cleanId = item.ticketId.slice(0, 128);
        pendingQueue.set(cleanId, {
          ticketId: cleanId,
          ticketCode: item.ticketCode.slice(0, 16),
          ownerName: item.ownerName.slice(0, 100),
          ownerCountry:
            typeof item?.ownerCountry === 'string'
              ? item.ownerCountry.slice(0, 40)
              : 'Sénégal',
          ownerWhatsapp: item.ownerWhatsapp.slice(0, 25),
          userId: uid,
        });
        added++;
      }
    }

    saveStore();
    res.json({ ok: true, added });
  });

  // Admin-only: remove ticket(s) from pending reminder queue once verified
  app.post('/api/whatsapp/mark-paid', requireAdmin, (req: AuthedRequest, res: Response) => {
    const ticketIds = Array.isArray(req.body?.ticketIds) ? req.body.ticketIds : [];
    for (const id of ticketIds.slice(0, 10)) {
      if (typeof id === 'string') {
        pendingQueue.delete(id);
      }
    }
    saveStore();
    res.json({ ok: true });
  });

  // Admin: sync pending AND paid tickets + scheduled draw ISO timestamp
  app.post('/api/whatsapp/sync-pending', requireAdmin, (req: Request, res: Response) => {
    const rawPending = Array.isArray(req.body?.tickets) ? req.body.tickets : [];
    const rawPaid = Array.isArray(req.body?.paidTickets) ? req.body.paidTickets : null;

    if (typeof req.body?.scheduledDrawIso === 'string') {
      const parsed = Date.parse(req.body.scheduledDrawIso);
      if (!Number.isNaN(parsed)) {
        scheduledDrawIso = new Date(parsed).toISOString();
      }
    }

    pendingQueue.clear();
    for (const item of rawPending.slice(0, 1000)) {
      if (
        typeof item?.ticketId === 'string' &&
        typeof item?.ticketCode === 'string' &&
        typeof item?.ownerName === 'string' &&
        typeof item?.ownerWhatsapp === 'string' &&
        typeof item?.userId === 'string'
      ) {
        const cleanId = item.ticketId.slice(0, 128);
        pendingQueue.set(cleanId, {
          ticketId: cleanId,
          ticketCode: item.ticketCode.slice(0, 16),
          ownerName: item.ownerName.slice(0, 100),
          ownerCountry:
            typeof item?.ownerCountry === 'string'
              ? item.ownerCountry.slice(0, 40)
              : 'Sénégal',
          ownerWhatsapp: item.ownerWhatsapp.slice(0, 25),
          userId: item.userId.slice(0, 128),
        });
      }
    }

    if (rawPaid) {
      paidPool.clear();
      for (const item of rawPaid.slice(0, 1000)) {
        if (
          typeof item?.ticketId === 'string' &&
          typeof item?.ticketCode === 'string' &&
          typeof item?.ownerName === 'string' &&
          typeof item?.ownerWhatsapp === 'string' &&
          typeof item?.userId === 'string'
        ) {
          const cleanId = item.ticketId.slice(0, 128);
          paidPool.set(cleanId, {
            ticketId: cleanId,
            ticketCode: item.ticketCode.slice(0, 16),
            ownerName: item.ownerName.slice(0, 100),
            ownerCountry:
              typeof item?.ownerCountry === 'string'
                ? item.ownerCountry.slice(0, 40)
                : 'Sénégal',
            ownerWhatsapp: item.ownerWhatsapp.slice(0, 25),
            userId: item.userId.slice(0, 128),
          });
        }
      }
    }

    saveStore();

    const drawMs = Date.parse(scheduledDrawIso);
    const msUntilDraw = Number.isNaN(drawMs) ? 0 : Math.max(0, drawMs - Date.now());
    const autoTriggered = msUntilDraw > 0 && msUntilDraw <= TWO_HOURS_MS;

    if (autoTriggered && pendingQueue.size > 0) {
      void dispatchPendingReminders(false);
    }

    res.json({
      ok: true,
      pendingCount: pendingQueue.size,
      paidPoolCount: paidPool.size,
      scheduledDrawIso,
      msUntilDraw,
      configured: isWhatsAppConfigured(),
    });
  });

  // Admin: manually send/test 2h reminders to all pending tickets
  app.post('/api/whatsapp/send-pending-reminders', requireAdmin, async (_req: Request, res: Response) => {
    const results = await dispatchPendingReminders(true);
    res.json({
      ok: true,
      configured: isWhatsAppConfigured(),
      count: results.length,
      results,
    });
  });

  // Admin: notify winners via WhatsApp API
  app.post('/api/whatsapp/notify-winners', requireAdmin, async (req: Request, res: Response) => {
    const rawWinners = Array.isArray(req.body?.winners) ? req.body.winners : [];
    const results: NotificationLog[] = [];

    for (const w of rawWinners.slice(0, 3) as WinnerEntry[]) {
      if (
        typeof w?.ticketCode === 'string' &&
        typeof w?.ownerName === 'string' &&
        typeof w?.ownerWhatsapp === 'string' &&
        typeof w?.prizeFcfa === 'string'
      ) {
        const rankLabel =
          w.rank === 1 ? '1er Prix' : w.rank === 2 ? '2ème Prix' : '3ème Prix';
        const body = `🎉 FÉLICITATIONS ${w.ownerName} ! Ton ticket SUNU LOTO ${w.ticketCode} vient de GAGNER le ${rankLabel} (${w.prizeFcfa}) au tirage automatique du site ! Notre équipe t'envoie ton gain sur Wave dans les 5 minutes 🇸🇳🏆`;
        const log = await sendWhatsAppTextMessage(w.ownerWhatsapp, body, {
          type: 'winner_congrats',
          ticketCode: w.ticketCode,
          recipientName: w.ownerName,
        });
        results.push(log);
      }
    }

    res.json({
      ok: true,
      configured: isWhatsAppConfigured(),
      count: results.length,
      results,
    });
  });

  // Mount Vite dev middleware or serve static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SUNU LOTO server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
