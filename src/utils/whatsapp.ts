export const SUPPORT_WHATSAPP_FULL = '221769768785';
export const SUPPORT_WHATSAPP_DISPLAY = '769768785';

function encodeWhatsAppText(text: string): string {
  return encodeURIComponent(text).replace(/'/g, '%27');
}

/**
 * Normalizes a phone number for wa.me links:
 * - Removes +, spaces, and any non-digit character
 * - Prepends 221 if it starts with 77, 76, 78, or 70
 * - Keeps 221 prefix if already present
 */
export function normalizeWhatsAppDigits(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('221')) return digits;
  if (
    digits.startsWith('77') ||
    digits.startsWith('76') ||
    digits.startsWith('78') ||
    digits.startsWith('70')
  ) {
    return `221${digits}`;
  }
  return digits;
}

export function buildSupportFloatingUrl(): string {
  return `https://wa.me/${SUPPORT_WHATSAPP_FULL}?text=Salam%20SUNU%20LOTO%2C%20j%27ai%20une%20question%20sur%20mon%20ticket`;
}

export function buildDirectSupportUrl(): string {
  return `https://wa.me/${SUPPORT_WHATSAPP_FULL}`;
}

export function buildWinnerAlertWhatsAppUrl(
  playerPhone: string,
  playerName: string,
  ticketCode: string
): string {
  const normalizedPhone = normalizeWhatsAppDigits(playerPhone);
  const cleanNumber = ticketCode.replace(/^#/, '').trim();
  const safeName = playerName.trim() || 'Joueur';
  const message = `Salam ${safeName}, c'est SUNU LOTO 🎉 Tu as GAGNÉ 20.000 FCFA au tirage ! Ton ticket #${cleanNumber} est gagnant. Envoie-moi ton nom complet pour recevoir ton argent sur Wave. Félicitations ! - HOFF TECH GROUPE`;
  return `https://wa.me/${normalizedPhone}?text=${encodeWhatsAppText(message)}`;
}

export function buildPaymentProofWhatsAppUrl(
  ticketCodes: string | string[],
  amountFcfa: number
): string {
  const codesList = Array.isArray(ticketCodes) ? ticketCodes : [ticketCodes];
  const formattedNumbers = codesList
    .map((c) => `#${c.replace(/^#/, '').trim()}`)
    .join(', ');
  const message = `Salam SUNU LOTO, j'ai payé mon ticket ${formattedNumbers} de ${amountFcfa} FCFA sur Wave. Voici ma capture. Merci de valider !`;
  return `https://wa.me/${SUPPORT_WHATSAPP_FULL}?text=${encodeWhatsAppText(message)}`;
}

export function buildInviteFriendWhatsAppUrl(siteUrl: string): string {
  const cleanUrl = siteUrl.trim();
  const message = `Viens jouer à SUNU LOTO 🎟️ 500 FCFA pour gagner 20.000 FCFA ! Inscris-toi ici : ${cleanUrl}`;
  return `https://wa.me/?text=${encodeWhatsAppText(message)}`;
}

export function buildReferralShareWhatsAppUrl(
  referralCode: string,
  referralLink: string
): string {
  const message = `Viens jouer à SUNU LOTO 🎟️ 500 FCFA pour gagner 20.000 FCFA ! Utilise mon code parrain ${referralCode} ou inscris-toi directement ici : ${referralLink}`;
  return `https://wa.me/?text=${encodeWhatsAppText(message)}`;
}
