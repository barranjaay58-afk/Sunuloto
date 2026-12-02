import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, User } from 'firebase/auth';
import { auth } from './firebase';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.spaces',
  'https://www.googleapis.com/auth/chat.messages.create',
  'https://www.googleapis.com/auth/chat.messages.readonly',
  'https://www.googleapis.com/auth/chat.messages',
] as const;

const workspaceProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  workspaceProvider.addScope(scope);
}

// Store Google Workspace access token strictly in memory (never localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;

onAuthStateChanged(auth, (user: User | null) => {
  if (!user) {
    cachedWorkspaceAccessToken = null;
  }
});

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
}

export async function connectGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  const result = await signInWithPopup(auth, workspaceProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error("Impossible d'obtenir le jeton d'accès Google Workspace.");
  }
  cachedWorkspaceAccessToken = credential.accessToken;
  return { user: result.user, accessToken: cachedWorkspaceAccessToken };
}

export interface GmailSummary {
  id: string;
  subject: string;
  from: string;
  snippet: string;
}

export async function fetchRecentGmailMessages(
  accessToken: string
): Promise<GmailSummary[]> {
  const listRes = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=5',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(`Erreur Gmail (${listRes.status}): ${errText.slice(0, 140)}`);
  }

  const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const ids = listData.messages || [];
  const summaries: GmailSummary[] = [];

  for (const item of ids.slice(0, 5)) {
    const msgRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!msgRes.ok) continue;
    const msgData = (await msgRes.json()) as {
      id: string;
      snippet?: string;
      payload?: { headers?: Array<{ name: string; value: string }> };
    };
    const headers = msgData.payload?.headers || [];
    const subject =
      headers.find((h) => h.name.toLowerCase() === 'subject')?.value || '(Sans objet)';
    const from =
      headers.find((h) => h.name.toLowerCase() === 'from')?.value || 'Inconnu';
    summaries.push({
      id: msgData.id,
      subject,
      from,
      snippet: msgData.snippet || '',
    });
  }

  return summaries;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sendGmailMessage(
  accessToken: string,
  to: string,
  subject: string,
  bodyText: string
): Promise<void> {
  const encodedSubject = `=?UTF-8?B?${btoa(unescape(encodeURIComponent(subject)))}?=`;
  const mime = [
    `To: ${to}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    bodyText,
  ].join('\r\n');

  const res = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw: toBase64Url(mime) }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Échec envoi Gmail (${res.status}): ${errText.slice(0, 160)}`);
  }
}

export interface ChatSpace {
  name: string;
  displayName?: string;
  spaceType?: string;
}

export async function listGoogleChatSpaces(accessToken: string): Promise<ChatSpace[]> {
  const res = await fetch('https://chat.googleapis.com/v1/spaces', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 404 || errText.includes('Google Chat app not found')) {
      throw new Error('CHAT_APP_NOT_CONFIGURED');
    }
    if (res.status === 403) {
      throw new Error('CHAT_WORKSPACE_REQUIRED');
    }
    throw new Error(`Erreur Google Chat (${res.status}): ${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as { spaces?: ChatSpace[] };
  return data.spaces || [];
}

export async function postGoogleChatMessage(
  accessToken: string,
  spaceName: string,
  text: string
): Promise<void> {
  const res = await fetch(`https://chat.googleapis.com/v1/${spaceName}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });

  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 404 || errText.includes('Google Chat app not found')) {
      throw new Error('CHAT_APP_NOT_CONFIGURED');
    }
    throw new Error(`Échec envoi Google Chat (${res.status}): ${errText.slice(0, 160)}`);
  }
}
