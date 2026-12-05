import { ADMIN_NOTIFY_CONFIG } from './notify.config.js';

export async function notifyAdminVerificationRequest({ codename, email, platform, channelUrl, wantsVerified = true }) {
  if (!ADMIN_NOTIFY_CONFIG.enabled || !ADMIN_NOTIFY_CONFIG.webhookUrl || ADMIN_NOTIFY_CONFIG.webhookUrl.startsWith('INSERISCI_')) {
    return { sent: false, reason: 'webhook_not_configured' };
  }

  const payload = {
    to: ADMIN_NOTIFY_CONFIG.adminEmail,
    subject: `[URBEX GHOST PAD] Nuova richiesta verifica: ${codename}`,
    codename,
    email,
    platform,
    channelUrl,
    wantsVerified: Boolean(wantsVerified),
    requestedAt: new Date().toISOString()
  };

  const res = await fetch(ADMIN_NOTIFY_CONFIG.webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new Error(`Invio notifica fallito (HTTP ${res.status})`);
  }

  return { sent: true };
}
