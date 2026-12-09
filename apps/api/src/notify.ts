import { randomUUID } from 'node:crypto';
import type { DB } from './db.js';
import { bus } from './events.js';
import { incCounter } from './metrics.js';

type TicketLite = { id: string; ticket_number: string; contact: string | null; service_id: string };

function now() { return new Date().toISOString(); }

function alreadySent(db: DB, ticketId: string, type: string) {
  const row = db.prepare('SELECT 1 as x FROM notifications WHERE ticket_id=? AND type=? LIMIT 1').get(ticketId, type) as any;
  return !!row;
}

function record(db: DB, ticketId: string, channel: string, type: string, status: string) {
  db.prepare('INSERT INTO notifications (id, ticket_id, channel, type, status, sent_at) VALUES (?,?,?,?,?,?)')
    .run(randomUUID(), ticketId, channel, type, status, now());
}

/** Feeds notifications_sent_total / notifications_failed_total (docs/observability.md). */
function trackNotification(type: string, channel: string, status: string) {
  if (status === 'SENT' || status === 'EMITTED') {
    incCounter('notifications_sent_total', 'Notifications successfully sent', { type, channel });
  } else {
    incCounter('notifications_failed_total', 'Notifications that failed to be delivered', { type, channel });
  }
}

async function postWebhook(url: string, payload: unknown) {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    return res.ok;
  } catch {
    return false;
  }
}

async function sendTelegram(token: string, chatId: string, text: string) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text })
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function notifyNear(db: DB, ticket: TicketLite, position: number) {
  if (alreadySent(db, ticket.id, 'NEAR')) return;
  const payload = { type: 'ticket.near', ticketNumber: ticket.ticket_number, message: `Faltan ${position} turnos para tu atención`, position };
  bus.publish({ type: 'ticket.near', serviceId: ticket.service_id, ticketNumber: ticket.ticket_number, payload, ts: now() });

  const webhook = process.env.NOTIFY_WEBHOOK_URL;
  if (webhook) {
    const status = (await postWebhook(webhook, payload)) ? 'SENT' : 'FAILED';
    record(db, ticket.id, 'webhook', 'NEAR', status);
    trackNotification('NEAR', 'webhook', status);
  }
  const tgToken = process.env.TELEGRAM_BOT_TOKEN;
  const tgChat = process.env.TELEGRAM_CHAT_ID;
  if (tgToken && tgChat) {
    const status = (await sendTelegram(tgToken, tgChat, payload.message + ` (${ticket.ticket_number})`)) ? 'SENT' : 'FAILED';
    record(db, ticket.id, 'telegram', 'NEAR', status);
    trackNotification('NEAR', 'telegram', status);
  }
  if (!webhook && !(tgToken && tgChat)) {
    record(db, ticket.id, 'web', 'NEAR', 'EMITTED');
    trackNotification('NEAR', 'web', 'EMITTED');
  }
}

export async function notifyCalled(db: DB, ticket: TicketLite, counterName: string, force = false) {
  if (!force && alreadySent(db, ticket.id, 'CALLED')) return;
  const payload = { type: 'ticket.called', ticketNumber: ticket.ticket_number, counter: counterName, message: `Es tu turno. Dirígete a ${counterName}` };
  bus.publish({ type: 'ticket.called', serviceId: ticket.service_id, ticketNumber: ticket.ticket_number, counterName, payload, ts: now() });

  const webhook = process.env.NOTIFY_WEBHOOK_URL;
  if (webhook) {
    const status = (await postWebhook(webhook, payload)) ? 'SENT' : 'FAILED';
    record(db, ticket.id, 'webhook', 'CALLED', status);
    trackNotification('CALLED', 'webhook', status);
  }
  const tgToken = process.env.TELEGRAM_BOT_TOKEN;
  const tgChat = process.env.TELEGRAM_CHAT_ID;
  if (tgToken && tgChat) {
    const status = (await sendTelegram(tgToken, tgChat, payload.message + ` (${ticket.ticket_number})`)) ? 'SENT' : 'FAILED';
    record(db, ticket.id, 'telegram', 'CALLED', status);
    trackNotification('CALLED', 'telegram', status);
  }
  if (!webhook && !(tgToken && tgChat)) {
    record(db, ticket.id, 'web', 'CALLED', 'EMITTED');
    trackNotification('CALLED', 'web', 'EMITTED');
  }
}
