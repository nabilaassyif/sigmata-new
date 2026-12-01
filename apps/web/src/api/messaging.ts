import type {
  ConversationMessage,
  ConversationSummary,
  MessageAttachment,
  MessageLocationPayload,
  MessageReceipt,
  MessageVisibility,
  RealtimeConversationEvent,
} from '../../../../packages/api-contract/lifecycle';
import { ApiRequestError } from './lifecycle';

export type {
  ConversationMessage,
  ConversationSummary,
  MessageAttachment,
  MessageLocationPayload,
  MessageReceipt,
  MessageVisibility,
  RealtimeConversationEvent,
};

async function msgJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const resp = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
  });
  if (!resp.ok) {
    const text = (await resp.text().catch(() => '')).trim();
    throw new ApiRequestError(resp.status, text || resp.statusText);
  }
  return resp.status === 204 ? (null as T) : ((await resp.json()) as T);
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `web-msg-${crypto.randomUUID()}`;
  }
  return `web-msg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const messagingApi = {
  listConversations: () =>
    msgJson<{ conversations: ConversationSummary[] }>('/api/v1/conversations').then(
      (res) => res?.conversations || []
    ),

  listMessages: (
    complaintId: string,
    params: {
      beforeSeq?: number;
      afterSeq?: number;
      aroundMessageId?: string;
      limit?: number;
      visibility?: 'all' | MessageVisibility;
    } = {}
  ) => {
    const q = new URLSearchParams();
    if (params.beforeSeq) q.set('beforeSeq', String(params.beforeSeq));
    if (params.afterSeq) q.set('afterSeq', String(params.afterSeq));
    if (params.aroundMessageId) q.set('aroundMessageId', params.aroundMessageId);
    if (params.limit) q.set('limit', String(params.limit));
    if (params.visibility && params.visibility !== 'all') q.set('visibility', params.visibility);
    const qs = q.toString();
    return msgJson<{
      conversationId: string;
      complaintId: string;
      lastMessageSeq: number;
      unreadCount: number;
      hasMoreOlder: boolean;
      messages: ConversationMessage[];
      receipts: MessageReceipt[];
    }>(`/api/v1/complaints/${encodeURIComponent(complaintId)}/messages${qs ? `?${qs}` : ''}`);
  },

  sendMessage: (
    complaintId: string,
    payload: {
      body?: string;
      messageType?: 'text' | 'attachment';
      visibility?: MessageVisibility;
      replyToMessageId?: string | null;
      attachmentIds?: string[];
      locationPayload?: MessageLocationPayload | null;
      idempotencyKey?: string;
    }
  ) => {
    const idempotencyKey = payload.idempotencyKey || makeIdempotencyKey();
    return msgJson<{ message: ConversationMessage; replayed?: boolean }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          messageType: payload.messageType || (payload.attachmentIds?.length ? 'attachment' : 'text'),
          visibility: payload.visibility || 'public_participants',
          body: payload.body || '',
          replyToMessageId: payload.replyToMessageId || null,
          attachmentIds: payload.attachmentIds || [],
          locationPayload: payload.locationPayload || null,
        }),
      }
    );
  },

  uploadMessageAttachment: async (complaintId: string, file: File): Promise<MessageAttachment> => {
    const form = new FormData();
    form.append('file', file);
    const resp = await fetch(`/api/v1/complaints/${encodeURIComponent(complaintId)}/messages/attachments`, {
      method: 'POST',
      credentials: 'same-origin',
      body: form,
    });
    if (!resp.ok) {
      const text = (await resp.text().catch(() => '')).trim();
      throw new ApiRequestError(resp.status, text || resp.statusText);
    }
    return (await resp.json()) as MessageAttachment;
  },

  messageAttachmentUrl: (complaintId: string, attachmentId: string) =>
    `/api/v1/complaints/${encodeURIComponent(complaintId)}/messages/attachments/${encodeURIComponent(attachmentId)}`,

  updateReceipts: (
    complaintId: string,
    payload: { lastDeliveredSeq?: number; lastReadSeq?: number }
  ) =>
    msgJson<{ status: string }>(`/api/v1/complaints/${encodeURIComponent(complaintId)}/messages/receipts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  redactMessage: (complaintId: string, messageId: string, reason: string) =>
    msgJson<{ messageId: string; isRedacted: boolean }>(
      `/api/v1/complaints/${encodeURIComponent(complaintId)}/messages/${encodeURIComponent(messageId)}/redact`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      }
    ),
};

export interface ConversationSocketController {
  sendReceiptAck: (lastDeliveredSeq?: number, lastReadSeq?: number) => void;
  close: () => void;
}

export function createConversationSocket(
  complaintId: string,
  opts: {
    getAfterSeq: () => number;
    onEvent: (event: RealtimeConversationEvent) => void;
    onStatusChange?: (status: 'connecting' | 'connected' | 'reconnecting' | 'revoked') => void;
    onRevoked?: (reason: string) => void;
  }
): ConversationSocketController {
  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempt = 0;

  const connect = () => {
    if (closedByCaller || typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    opts.onStatusChange?.(retryAttempt === 0 ? 'connecting' : 'reconnecting');

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const afterSeq = opts.getAfterSeq();
    const url = `${proto}//${window.location.host}/api/v1/complaints/${encodeURIComponent(complaintId)}/ws?afterSeq=${afterSeq}`;

    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      retryAttempt = 0;
      opts.onStatusChange?.('connected');
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as RealtimeConversationEvent;
        opts.onEvent(parsed);
        if (parsed.eventType === 'participant.scopeChanged') {
          opts.onStatusChange?.('revoked');
          opts.onRevoked?.('Akses percakapan berubah karena disposisi instansi diperbarui.');
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = (ev) => {
      ws = null;
      if (closedByCaller) return;
      if (ev.code === 4403) {
        opts.onStatusChange?.('revoked');
        opts.onRevoked?.(ev.reason || 'Akses ke percakapan pengaduan ini telah dicabut.');
        return;
      }
      scheduleReconnect();
    };
  };

  const scheduleReconnect = () => {
    if (closedByCaller) return;
    opts.onStatusChange?.('reconnecting');
    const delay = Math.min(1000 * 2 ** retryAttempt, 15000);
    retryAttempt += 1;
    reconnectTimer = setTimeout(connect, delay);
  };

  connect();

  return {
    sendReceiptAck: (lastDeliveredSeq?: number, lastReadSeq?: number) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'receipt.ack',
            lastDeliveredSeq: lastDeliveredSeq || 0,
            lastReadSeq: lastReadSeq || 0,
          })
        );
      }
    },
    close: () => {
      closedByCaller = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {
        // Ignore
      }
    },
  };
}
