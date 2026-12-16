import { API_BASE_URL } from './config';

const CITIZEN = `${API_BASE_URL}/api/citizen`;
const V1 = `${API_BASE_URL}/api/v1`;
const AUTH = `${API_BASE_URL}/api/auth/citizen`;

export class ApiError extends Error {
  constructor(status, message) {
    super(message || `Request failed (${status})`);
    this.status = status;
  }
}

async function request(url, options = {}) {
  let response;
  try {
    response = await fetch(url, { credentials: 'include', cache: 'no-store', ...options });
  } catch {
    throw new ApiError(0, 'Tidak dapat terhubung ke server');
  }
  if (!response.ok) {
    const text = (await response.text().catch(() => '')).trim();
    throw new ApiError(response.status, text || undefined);
  }
  return response.status === 204 ? null : response.json();
}

export const httpAdapter = {
  async getSession() {
    try {
      return await request(`${AUTH}/session`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },

  loginUrl: (rememberMe = false) => `${AUTH}/login${rememberMe ? '?rememberMe=true' : ''}`,
  registerUrl: (rememberMe = false) =>
    `${AUTH}/login?action=register${rememberMe ? '&rememberMe=true' : ''}`,

  // Sends a same-origin fetch POST with Origin header and follows Keycloak's seamless logout URL.
  async logout() {
    try {
      const data = await request(`${AUTH}/logout`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'fetch',
        },
      });
      if (data?.logoutUrl) {
        window.location.assign(data.logoutUrl);
        return;
      }
    } catch {
      // Fallback to form POST
    }
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = `${AUTH}/logout`;
    document.body.appendChild(form);
    form.submit();
  },

  async createComplaint({
    description,
    photo,
    latitude,
    longitude,
    isPublic = true,
    district = '',
    city = '',
    complaintType = 'non_oversight',
  }) {
    if (!photo) {
      throw new ApiError(400, 'Foto dokumentasi bukti wajib dilampirkan.');
    }
    const complaint = { description, isPublic, complaintType };
    if (district) complaint.district = district;
    if (city) complaint.city = city;
    if (latitude != null && longitude != null) Object.assign(complaint, { latitude, longitude });
    const headers = { 'Idempotency-Key': crypto.randomUUID() };
    const body = new FormData();
    body.append('complaint', JSON.stringify(complaint));
    body.append('photo', photo);
    return request(`${CITIZEN}/complaints`, { method: 'POST', headers, body });
  },

  async listComplaints() {
    const data = await request(`${CITIZEN}/complaints`);
    return data.complaints;
  },

  async listPublicFeed(options = {}) {
    const params = typeof options === 'string' ? { sort: options } : options;
    const data = await request(`${CITIZEN}/feed?${new URLSearchParams(params)}`);
    return data.complaints;
  },

  getComplaintSLA: (id) => request(`${V1}/complaints/${encodeURIComponent(id)}/sla`),

  submitCitizenSLAResponse: (id, action, note = '') =>
    request(`${CITIZEN}/complaints/${encodeURIComponent(id)}/sla/citizen-response`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify({ action, note }),
    }),

  toggleUpvote: (id) =>
    request(`${CITIZEN}/complaints/${encodeURIComponent(id)}/upvote`, { method: 'POST' }),

  corroborateComplaint: (id, { note = '', latitude = null, longitude = null } = {}) => {
    const payload = { note };
    if (latitude != null && longitude != null) {
      payload.latitude = latitude;
      payload.longitude = longitude;
    }
    return request(`${CITIZEN}/complaints/${encodeURIComponent(id)}/corroborate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  getComplaint: (id) => request(`${CITIZEN}/complaints/${encodeURIComponent(id)}`),
  photoUrl: (id) => `${CITIZEN}/complaints/${encodeURIComponent(id)}/photo`,
  evidenceUrl: (complaintId, evidenceId) =>
    `${V1}/complaints/${encodeURIComponent(complaintId)}/evidence/${encodeURIComponent(evidenceId)}`,
  draftAttachmentUrl: (draftId, attachmentId) =>
    `${V1}/complaints/drafts/${encodeURIComponent(draftId)}/attachments/${encodeURIComponent(attachmentId)}`,

  // Mutable Drafts (v1)
  async listDrafts() {
    const data = await request(`${V1}/complaints/drafts`);
    return data?.drafts || [];
  },
  createDraft: (payload = {}) =>
    request(`${V1}/complaints/drafts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getDraft: (draftId) => request(`${V1}/complaints/drafts/${encodeURIComponent(draftId)}`),
  updateDraft: (draftId, payload) =>
    request(`${V1}/complaints/drafts/${encodeURIComponent(draftId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteDraft: (draftId) =>
    request(`${V1}/complaints/drafts/${encodeURIComponent(draftId)}`, { method: 'DELETE' }),
  uploadDraftAttachment: (draftId, file) => {
    const body = new FormData();
    body.append('file', file);
    return request(`${V1}/complaints/drafts/${encodeURIComponent(draftId)}/attachments`, {
      method: 'POST',
      body,
    });
  },
  deleteDraftAttachment: (draftId, attachmentId) =>
    request(
      `${V1}/complaints/drafts/${encodeURIComponent(draftId)}/attachments/${encodeURIComponent(attachmentId)}`,
      { method: 'DELETE' }
    ),
  submitDraft: (draftId, idempotencyKey = crypto.randomUUID()) =>
    request(`${V1}/complaints/drafts/${encodeURIComponent(draftId)}/submit`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

  // Immutable Original, Effective Context & Timeline (v1)
  getComplaintOriginal: (complaintId) =>
    request(`${V1}/complaints/${encodeURIComponent(complaintId)}/original`),
  getComplaintEffective: (complaintId) =>
    request(`${V1}/complaints/${encodeURIComponent(complaintId)}/effective`),
  async getComplaintTimeline(complaintId) {
    const data = await request(`${V1}/complaints/${encodeURIComponent(complaintId)}/timeline`);
    return data?.timeline || [];
  },

  // Request for Information (RFI) (v1)
  async listComplaintRfis(complaintId) {
    const data = await request(`${V1}/complaints/${encodeURIComponent(complaintId)}/rfis`);
    return data?.rfis || [];
  },
  getRfi: (rfiId) => request(`${V1}/rfis/${encodeURIComponent(rfiId)}`),
  saveRfiResponseDraft: (rfiId, payload) =>
    request(`${V1}/rfis/${encodeURIComponent(rfiId)}/response-draft`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  uploadRfiAttachment: (rfiId, file) => {
    const body = new FormData();
    body.append('file', file);
    return request(`${V1}/rfis/${encodeURIComponent(rfiId)}/attachments`, {
      method: 'POST',
      body,
    });
  },
  submitRfiResponse: (rfiId, payload) =>
    request(`${V1}/rfis/${encodeURIComponent(rfiId)}/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Complaint-Scoped Messaging & Contextual Replies (v1)
  async listConversations() {
    const data = await request(`${V1}/conversations`);
    return data?.conversations || [];
  },
  listMessages: (complaintId, { beforeSeq, afterSeq, aroundMessageId, limit = 50 } = {}) => {
    const params = new URLSearchParams();
    if (beforeSeq != null) params.set('beforeSeq', String(beforeSeq));
    if (afterSeq != null) params.set('afterSeq', String(afterSeq));
    if (aroundMessageId) params.set('aroundMessageId', aroundMessageId);
    if (limit) params.set('limit', String(limit));
    const qs = params.toString();
    return request(`${V1}/complaints/${encodeURIComponent(complaintId)}/messages${qs ? `?${qs}` : ''}`);
  },
  sendMessage: (complaintId, payload, idempotencyKey = crypto.randomUUID()) =>
    request(`${V1}/complaints/${encodeURIComponent(complaintId)}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    }),
  uploadMessageAttachment: (complaintId, file) => {
    const body = new FormData();
    body.append('file', file);
    return request(`${V1}/complaints/${encodeURIComponent(complaintId)}/messages/attachments`, {
      method: 'POST',
      body,
    });
  },
  messageAttachmentUrl: (complaintId, attachmentId) =>
    `${V1}/complaints/${encodeURIComponent(complaintId)}/messages/attachments/${encodeURIComponent(attachmentId)}`,
  updateReceipts: (complaintId, payload) =>
    request(`${V1}/complaints/${encodeURIComponent(complaintId)}/messages/receipts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  conversationWsUrl: (complaintId, afterSeq = 0) => {
    const base = API_BASE_URL || window.location.origin;
    const wsBase = base.replace(/^http/i, 'ws');
    return `${wsBase}/api/v1/complaints/${encodeURIComponent(complaintId)}/ws?afterSeq=${encodeURIComponent(afterSeq)}`;
  },

  getProfile: () => request(`${CITIZEN}/profile`),
  uploadAvatar: (file) => {
    const body = new FormData();
    body.append('avatar', file);
    return request(`${CITIZEN}/profile/avatar`, { method: 'POST', body });
  },
  saveProfile: (profile) =>
    request(`${CITIZEN}/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    }),

  // Citizen Satisfaction Feedback (v1)
  getFeedbackEligibility: (complaintId) =>
    request(`${V1}/complaints/${encodeURIComponent(complaintId)}/feedback/eligibility`),
  getFeedback: (complaintId) =>
    request(`${V1}/complaints/${encodeURIComponent(complaintId)}/feedback`),
  submitFeedback: (complaintId, { serviceRating, speedRating, comment = '' }) =>
    request(`${V1}/complaints/${encodeURIComponent(complaintId)}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceRating: Number(serviceRating),
        speedRating: Number(speedRating),
        comment: String(comment || ''),
      }),
    }),
};
