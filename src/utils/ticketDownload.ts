import { getCountryFlag, Ticket } from '../types';

export function downloadTicketAsPng(ticket: Ticket): void {
  const width = 920;
  const height = 460;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Base dark background
  ctx.fillStyle = '#0f0f1a';
  ctx.fillRect(0, 0, width, height);

  // Outer card background
  const pad = 20;
  const cardX = pad;
  const cardY = pad;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;

  const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  grad.addColorStop(0, '#18182b');
  grad.addColorStop(1, '#121221');
  ctx.fillStyle = grad;
  roundRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fill();

  // Golden border
  ctx.strokeStyle = '#FFD700';
  ctx.lineWidth = 3;
  roundRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.stroke();

  // Inner subtle border
  ctx.strokeStyle = 'rgba(255, 215, 0, 0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, cardX + 12, cardY + 12, cardW - 24, cardH - 24, 20);
  ctx.stroke();

  // Perforated notches on left & right
  ctx.fillStyle = '#0f0f1a';
  ctx.beginPath();
  ctx.arc(cardX, height / 2, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cardX + cardW, height / 2, 22, 0, Math.PI * 2);
  ctx.fill();

  // Dashed divider line before stub
  const dividerX = width - 270;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 215, 0, 0.4)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(dividerX, cardY + 24);
  ctx.lineTo(dividerX, cardY + cardH - 24);
  ctx.stroke();
  ctx.restore();

  // Header brand
  ctx.fillStyle = '#FFD700';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('🎟️ SUNU LOTO', 56, 78);

  ctx.fillStyle = '#FF6B00';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('TOMBOLA POUR TOUTE L’AFRIQUE • SÉNÉGAL 🇸🇳', 56, 108);

  // Ticket Number
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 58px monospace';
  ctx.fillText(`TICKET ${ticket.ticketCode}`, 56, 185);

  // Player details
  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 15px sans-serif';
  ctx.fillText('TITULAIRE DU TICKET', 56, 232);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(ticket.ownerName, 56, 265);

  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 15px sans-serif';
  ctx.fillText('PAYS', 56, 312);
  ctx.fillText('TIRAGE', 320, 312);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(`${getCountryFlag(ticket.ownerCountry)} ${ticket.ownerCountry}`, 56, 344);
  ctx.fillText(ticket.drawLabel || 'Tirage Dimanche 20h', 320, 344);

  // Footer reference
  ctx.fillStyle = '#9ca3af';
  ctx.font = '500 14px monospace';
  const stakeLabel =
    ticket.paymentMethod === 'loyalty' || ticket.priceFcfa === 0
      ? 'GRATUIT (Fidélité 🎁)'
      : `${ticket.priceFcfa} FCFA`;
  ctx.fillText(`Réf: ${ticket.waveReference}  •  Mise: ${stakeLabel}`, 56, 400);

  // Right stub: Status & Jackpot
  const isPaid = ticket.status === 'paid';
  const isRejected = ticket.status === 'rejected';
  const isVerifying = ticket.status === 'verifying';

  ctx.fillStyle = isPaid
    ? 'rgba(16, 185, 129, 0.16)'
    : isRejected
    ? 'rgba(239, 68, 68, 0.16)'
    : 'rgba(245, 158, 11, 0.16)';
  roundRect(ctx, dividerX + 26, 56, 200, 56, 14);
  ctx.fill();
  ctx.strokeStyle = isPaid ? '#10b981' : isRejected ? '#ef4444' : '#f59e0b';
  ctx.lineWidth = 1.5;
  roundRect(ctx, dividerX + 26, 56, 200, 56, 14);
  ctx.stroke();

  ctx.fillStyle = isPaid ? '#34d399' : isRejected ? '#f87171' : '#fbbf24';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(
    isPaid
      ? 'Statut : Payé ✅'
      : isRejected
      ? 'Annulé / Refusé ❌'
      : isVerifying
      ? 'Vérification 🟡'
      : 'En attente 🟡',
    dividerX + 40,
    91
  );

  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 14px sans-serif';
  ctx.fillText('GROS LOT À GAGNER', dividerX + 28, 165);

  ctx.fillStyle = '#FFD700';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('20.000', dividerX + 28, 206);
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('FCFA', dividerX + 28, 236);

  ctx.fillStyle = '#d1d5db';
  ctx.font = '500 13px sans-serif';
  ctx.fillText('Tirage automatique 20h GMT', dividerX + 28, 300);
  ctx.fillText('Directement sur le site', dividerX + 28, 322);

  ctx.fillStyle = '#FFD700';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('SUNU LOTO © 2026', dividerX + 28, 400);

  const link = document.createElement('a');
  const cleanCode = ticket.ticketCode.replace('#', '');
  link.download = `sunu-loto-ticket-${cleanCode}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
