const KEY = 'sigmata.mock.complaints.v3';
const FEED_KEY = 'sigmata.mock.feed.v2';
const delay = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));
const load = () => JSON.parse(localStorage.getItem(KEY) || '{}');
const save = (value) => localStorage.setItem(KEY, JSON.stringify(value));

function computeScore(upvotes = 1, corroborations = 0) {
  return 1.0 + Math.log1p(Math.max(0, upvotes)) * 2.0 + Math.max(0, corroborations) * 3.5;
}

// Mock payload mimics authoritative backend SLA structures (for mock mode UI previews only).
function buildMockSLASummary(item, status) {
  const createdMs = typeof item.createdAt === 'number' ? item.createdAt : new Date(item.createdAt).getTime();
  const startedIso = new Date(createdMs).toISOString();
  const verifDueIso = new Date(createdMs + 3 * 24 * 3600 * 1000).toISOString();
  const resDueIso = new Date(createdMs + 14 * 24 * 3600 * 1000).toISOString();
  const isForwarded = status === 'forwarded';

  const responseClock = {
    instanceId: `mock-resp-${item.complaintId}`,
    ruleCode: 'TNG_VERIFICATION',
    ruleName: 'Verifikasi dan Telaahan Pengaduan',
    workflowStage: 'verification',
    deadlineKind: 'response',
    complaintType: item.complaintType || 'non_oversight',
    responsibleActor: 'operator',
    assignedAgency: null,
    triggeringEvent: 'complaint_received',
    startedAt: startedIso,
    originalDueAt: verifDueIso,
    dueAt: verifDueIso,
    remainingSeconds: Math.floor((new Date(verifDueIso).getTime() - Date.now()) / 1000),
    remainingDisplay: isForwarded ? 'Selesai sesuai tahap' : 'Dalam batas verifikasi (3 hari kerja)',
    durationValue: 3,
    timeUnit: 'working_days',
    status: isForwarded ? 'completed' : 'active',
    complianceStatus: isForwarded ? 'completed' : 'on_track',
    approachingWarning: false,
    overdue: false,
    extensionCount: 0,
    extendedUntil: null,
    extensionReason: null,
    extensionPermitted: false,
    pausePermitted: false,
    escalationTarget: 'pejabat_pengelola_pengaduan',
    legalBasis: 'Perwali Kota Tangerang No. 40 Tahun 2025',
    articleReference: 'Pasal 17 ayat (2)',
    completedAt: isForwarded ? startedIso : null,
    breachedAt: null,
  };

  const resolutionClock = isForwarded
    ? {
        instanceId: `mock-res-${item.complaintId}`,
        ruleCode: item.complaintType === 'oversight' ? 'TNG_OVERSIGHT_STATUS' : 'TNG_ORDINARY_RESPONSE',
        ruleName:
          item.complaintType === 'oversight'
            ? 'Informasi Status Pengawasan (APIP)'
            : 'Penyampaian Tanggapan Pengaduan',
        workflowStage: item.complaintType === 'oversight' ? 'apip_oversight_handling' : 'opd_handling',
        deadlineKind: 'resolution',
        complaintType: item.complaintType || 'non_oversight',
        responsibleActor: item.complaintType === 'oversight' ? 'apip' : 'opdStaff',
        assignedAgency: item.agency || 'Dinas Pekerjaan Umum',
        triggeringEvent: 'distributed_to_liaison',
        startedAt: startedIso,
        originalDueAt: resDueIso,
        dueAt: resDueIso,
        remainingSeconds: Math.floor((new Date(resDueIso).getTime() - Date.now()) / 1000),
        remainingDisplay: 'Dalam penanganan OPD (14 hari kerja)',
        durationValue: item.complaintType === 'oversight' ? 60 : 14,
        timeUnit: 'working_days',
        status: 'active',
        complianceStatus: 'on_track',
        approachingWarning: false,
        overdue: false,
        extensionCount: 0,
        extendedUntil: null,
        extensionReason: null,
        extensionPermitted: false,
        pausePermitted: false,
        escalationTarget: 'penanggung_jawab_opd',
        legalBasis: 'Perwali Kota Tangerang No. 40 Tahun 2025',
        articleReference: item.complaintType === 'oversight' ? 'Pasal 22 ayat (3)' : 'Pasal 21 ayat (3)',
        completedAt: null,
        breachedAt: null,
      }
    : null;

  const clocks = resolutionClock ? [responseClock, resolutionClock] : [responseClock];
  const activeClocks = clocks.filter((c) => c.status === 'active');

  return {
    complaintId: item.complaintId,
    municipalityId: '00000000-0000-0000-0000-000000000001',
    municipalityName: 'Kota Tangerang',
    policyCode: 'TNG-PERWALI-40-2025',
    policyVersion: 1,
    regulationTitle: 'Peraturan Wali Kota Tangerang Nomor 40 Tahun 2025 tentang Pengelolaan Pengaduan Pelayanan Publik',
    timezone: 'Asia/Jakarta',
    currentStage: isForwarded ? 'opd_handling' : 'verification',
    complaintType: item.complaintType || 'non_oversight',
    resolutionState: 'open',
    responsibleActor: isForwarded ? 'opdStaff' : 'operator',
    responsibleAgency: isForwarded ? item.agency || 'Dinas Pekerjaan Umum' : null,
    citizenActionRequired: false,
    citizenActionStage: null,
    citizenActionDeadline: null,
    overallComplianceStatus: 'on_track',
    approachingDeadlineWarning: false,
    overdue: false,
    responseDeadline: responseClock,
    resolutionDeadline: resolutionClock,
    activeClocks,
    clocks,
    approvedExtensions: [],
    events: [
      {
        id: 1,
        slaInstanceId: responseClock.instanceId,
        complaintId: item.complaintId,
        idempotencyKey: `start:${item.complaintId}`,
        eventType: 'started',
        actor: 'citizen',
        previousStatus: null,
        newStatus: 'active',
        previousDueAt: null,
        newDueAt: verifDueIso,
        legalBasis: 'Perwali Kota Tangerang No. 40 Tahun 2025 (Pasal 17 ayat (2))',
        details: {},
        occurredAt: startedIso,
      },
    ],
    gracePrediction: {
      predictedResolutionRisk: 'research_target_gt_7d_independent',
      statutoryComplianceIndependent: true,
      note: 'GRACE-LAKSA >7d resolution prediction is a research target only and is never treated as statutory SLA compliance.',
    },
  };
}

function ensureSeedFeed() {
  const raw = localStorage.getItem(FEED_KEY);
  if (raw) return JSON.parse(raw);
  const now = Date.now();
  const seeds = {
    'seed-1': {
      complaintId: 'seed-1',
      description:
        'Lampu penerangan jalan umum (PJU) padam sepanjang 500 meter di Jl. Pajajaran arah Pasteur sejak 3 hari lalu, sangat gelap dan rawan kejahatan.',
      createdAt: now - 4 * 3600 * 1000,
      district: 'Kec. Cicendo',
      city: 'Kota Tangerang',
      username: '@warga_peduli',
      category: 'Penerangan Jalan',
      agency: 'Dinas Perhubungan',
      status: 'forwarded',
      complaintType: 'non_oversight',
      upvoteCount: 28,
      corroborationCount: 4,
      viewerUpvoted: false,
      viewerCorroborated: false,
      corroborations: [
        { note: 'Benar, saya lewat tiap malam gelap total di dekat perempatan.', distanceMeters: 320, createdAt: new Date(now - 2 * 3600 * 1000).toISOString() },
        { note: 'Sudah 3 malam mati, mohon segera ditangani.', distanceMeters: 480, createdAt: new Date(now - 3600 * 1000).toISOString() },
      ],
      images: ['placeholder-1'],
      scope: 'kecamatan',
      period: 'harian',
    },
    'seed-2': {
      complaintId: 'seed-2',
      description:
        'Jalan berlubang cukup dalam di depan gerbang sekolah dasar membuat pengendara motor sering oleng saat jam berangkat sekolah.',
      createdAt: now - 14 * 3600 * 1000,
      district: 'Kec. Cipondoh',
      city: 'Kota Tangerang',
      username: 'Anonymous',
      category: 'Infrastruktur Jalan',
      agency: 'Dinas Pekerjaan Umum',
      status: 'awaitingOperator',
      complaintType: 'non_oversight',
      upvoteCount: 15,
      corroborationCount: 2,
      viewerUpvoted: false,
      viewerCorroborated: false,
      corroborations: [
        { note: 'Lubang tergenang air kalau hujan, sangat berbahaya bagi anak sekolah.', distanceMeters: 150, createdAt: new Date(now - 5 * 3600 * 1000).toISOString() },
      ],
      images: ['placeholder-1', 'placeholder-2'],
      scope: 'kota',
      period: 'harian',
    },
  };
  localStorage.setItem(FEED_KEY, JSON.stringify(seeds));
  return seeds;
}

function saveSeedFeed(seeds) {
  localStorage.setItem(FEED_KEY, JSON.stringify(seeds));
}

function statusFor(createdAt) {
  const age = Date.now() - createdAt;
  if (age < 10_000) return 'pending';
  if (age < 25_000) return 'awaitingOperator';
  return 'forwarded';
}

function buildEvents(item, status) {
  const createdIso = new Date(item.createdAt).toISOString();
  const events = [{ eventType: 'submitted', actor: 'citizen', details: {}, createdAt: createdIso }];
  if (status === 'awaitingOperator') {
    events.push({
      eventType: 'awaitingOperator',
      actor: 'worker',
      details: { reason: 'Menunggu verifikasi operator' },
      createdAt: new Date(item.createdAt + 10_000).toISOString(),
    });
  } else if (status === 'forwarded') {
    events.push({
      eventType: 'forwarded',
      actor: 'worker',
      details: { agency: item.agency },
      createdAt: new Date(item.createdAt + 25_000).toISOString(),
    });
  }
  for (const corr of item.corroborations || []) {
    events.push({
      eventType: 'corroborated',
      actor: 'warga-sekitar',
      details: { note: corr.note, distanceMeters: corr.distanceMeters },
      createdAt: corr.createdAt,
    });
  }
  return events.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function toPhotoDataUrl(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

const LOGGED_OUT_KEY = 'sigmata.mock.loggedOut';

export const mockAdapter = {
  async getSession() {
    await delay(100);
    if (sessionStorage.getItem(LOGGED_OUT_KEY) === 'true') {
      return null;
    }
    return { subject: 'mock-citizen', roles: ['citizen'] };
  },
  loginUrl: () => 'javascript:sessionStorage.removeItem("sigmata.mock.loggedOut");window.location.reload();',
  registerUrl: () => 'javascript:sessionStorage.removeItem("sigmata.mock.loggedOut");window.location.reload();',
  async logout() {
    sessionStorage.setItem(LOGGED_OUT_KEY, 'true');
    window.location.reload();
  },

  async createComplaint({
    description,
    photo,
    latitude = null,
    longitude = null,
    isPublic = true,
    district = 'Cipondoh',
    city = 'Kota Tangerang',
    complaintType = 'non_oversight',
  }) {
    await delay();
    if (!photo) {
      const error = new Error('Foto dokumentasi bukti wajib dilampirkan.');
      error.status = 400;
      throw error;
    }
    const id = crypto.randomUUID();
    const store = load();
    const createdAt = Date.now();
    const upvoteCount = 1;
    const corroborationCount = 0;
    const priorityScore = computeScore(upvoteCount, corroborationCount);
    store[id] = {
      complaintId: id,
      description,
      createdAt,
      latitude,
      longitude,
      isPublic,
      complaintType,
      district: district || 'Cipondoh',
      city: city || 'Kota Tangerang',
      photo: await toPhotoDataUrl(photo),
      category: 'Infrastruktur Jalan',
      agency: 'Dinas Pekerjaan Umum',
      upvoteCount,
      corroborationCount,
      viewerUpvoted: true,
      viewerCorroborated: false,
      corroborations: [],
    };
    save(store);
    const slaSummary = buildMockSLASummary(store[id], 'pending');
    return {
      complaintId: id,
      status: 'pending',
      replayed: false,
      slaDueAt: slaSummary.responseDeadline.dueAt,
      slaSummary,
      upvoteCount,
      corroborationCount,
      priorityScore,
    };
  },

  async listComplaints() {
    const ids = Object.keys(load());
    const items = await Promise.all(ids.map((id) => mockAdapter.getComplaint(id)));
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async listPublicFeed() {
    await delay(120);
    const seeds = ensureSeedFeed();
    const own = load();
    const list = [];
    for (const item of Object.values(own)) {
      if (item.isPublic !== false) {
        list.push(await mockAdapter.getComplaint(item.complaintId));
      }
    }
    for (const s of Object.values(seeds)) {
      const priorityScore = computeScore(s.upvoteCount, s.corroborationCount);
      const slaSummary = buildMockSLASummary(s, s.status);
      list.push({
        ...s,
        createdAt: new Date(s.createdAt).toISOString(),
        updatedAt: new Date(s.createdAt).toISOString(),
        priorityScore,
        slaDueAt: slaSummary.resolutionDeadline?.dueAt || slaSummary.responseDeadline.dueAt,
        slaSummary,
        hasPhoto: Boolean(s.images?.length),
        events: buildEvents(s, s.status),
      });
    }
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async getComplaint(id) {
    await delay(100);
    const item = load()[id] || ensureSeedFeed()[id];
    if (!item) {
      const error = new Error('Not found');
      error.status = 404;
      throw error;
    }
    const status = item.status || statusFor(item.createdAt);
    const workflowStage =
      item.workflowStage ||
      (status === 'forwarded'
        ? 'in_progress'
        : status === 'awaitingOperator'
          ? 'pending_disposition'
          : 'pending_verification');
    const iso = new Date(item.createdAt).toISOString();
    const upvotes = item.upvoteCount ?? 1;
    const corroborations = item.corroborationCount ?? 0;
    const priorityScore = computeScore(upvotes, corroborations);
    const slaSummary = buildMockSLASummary(item, status);
    const slaDueAt = slaSummary.resolutionDeadline?.dueAt || slaSummary.responseDeadline.dueAt;
    return {
      complaintId: id,
      status,
      workflowStage,
      description: item.description,
      category: status === 'forwarded' ? item.category : null,
      agency: status === 'forwarded' ? item.agency : null,
      suggestedCategory: item.category,
      suggestedAgency: item.agency,
      reviewReason: status === 'awaitingOperator' ? 'Menunggu tinjauan operator' : null,
      createdAt: iso,
      updatedAt: iso,
      operatorStartedAt: status !== 'pending' ? iso : null,
      forwardedAt: status === 'forwarded' ? iso : null,
      hasPhoto: Boolean(item.photo || item.images?.length),
      isPublic: item.isPublic !== false,
      district: item.district || 'Cipondoh',
      city: item.city || 'Kota Tangerang',
      upvoteCount: upvotes,
      corroborationCount: corroborations,
      priorityScore,
      slaDueAt,
      slaSummary,
      viewerUpvoted: Boolean(item.viewerUpvoted),
      viewerCorroborated: Boolean(item.viewerCorroborated),
      corroborations: item.corroborations || [],
      events: buildEvents(item, status),
    };
  },

  async getComplaintSLA(id) {
    const detail = await mockAdapter.getComplaint(id);
    return detail.slaSummary;
  },

  async submitCitizenSLAResponse(id) {
    const sla = await mockAdapter.getComplaintSLA(id);
    return { replayed: false, sla };
  },

  async toggleUpvote(id) {
    await delay(100);
    const store = load();
    const seeds = ensureSeedFeed();
    const isOwn = Boolean(store[id]);
    const target = isOwn ? store[id] : seeds[id];
    if (!target) {
      return {
        complaintId: id,
        upvoted: true,
        upvoteCount: 1,
        corroborationCount: 0,
        priorityScore: computeScore(1, 0),
      };
    }
    const nextUpvoted = !target.viewerUpvoted;
    target.viewerUpvoted = nextUpvoted;
    target.upvoteCount = Math.max(0, (target.upvoteCount ?? 1) + (nextUpvoted ? 1 : -1));
    if (isOwn) save(store);
    else saveSeedFeed(seeds);

    const priorityScore = computeScore(target.upvoteCount, target.corroborationCount ?? 0);
    const sla = buildMockSLASummary(target, target.status || statusFor(target.createdAt));
    return {
      complaintId: id,
      upvoted: nextUpvoted,
      upvoteCount: target.upvoteCount,
      corroborationCount: target.corroborationCount ?? 0,
      priorityScore,
      slaDueAt: sla.resolutionDeadline?.dueAt || sla.responseDeadline.dueAt,
    };
  },

  async corroborateComplaint(id, { note = '', latitude = null, longitude = null } = {}) {
    await delay(150);
    const store = load();
    const seeds = ensureSeedFeed();
    const isOwn = Boolean(store[id]);
    const target = isOwn ? store[id] : seeds[id];
    if (!target) {
      return {
        complaintId: id,
        corroborated: true,
        upvoteCount: 1,
        corroborationCount: 1,
        priorityScore: computeScore(1, 1),
        distanceMeters: latitude != null && longitude != null ? 240 : null,
      };
    }
    const dist = latitude != null && longitude != null ? 240 : null;
    if (!target.viewerCorroborated) {
      target.viewerCorroborated = true;
      target.corroborationCount = (target.corroborationCount ?? 0) + 1;
    }
    target.corroborations = [
      {
        note: note.trim() || 'Warga sekitar mengonfirmasi kondisi ini sesuai kenyataan.',
        distanceMeters: dist,
        createdAt: new Date().toISOString(),
      },
      ...(target.corroborations || []),
    ];
    if (isOwn) save(store);
    else saveSeedFeed(seeds);

    const priorityScore = computeScore(target.upvoteCount ?? 1, target.corroborationCount);
    const sla = buildMockSLASummary(target, target.status || statusFor(target.createdAt));
    return {
      complaintId: id,
      corroborated: true,
      upvoteCount: target.upvoteCount ?? 1,
      corroborationCount: target.corroborationCount,
      priorityScore,
      slaDueAt: sla.resolutionDeadline?.dueAt || sla.responseDeadline.dueAt,
      distanceMeters: dist,
    };
  },

  photoUrl: (id) => load()[id]?.photo ?? null,
  evidenceUrl: (complaintId) => load()[complaintId]?.photo ?? null,
  draftAttachmentUrl: (draftId, attachmentId) => {
    const drafts = JSON.parse(localStorage.getItem('sigmata.mock.drafts.v1') || '{}');
    const att = (drafts[draftId]?.attachments || []).find((a) => a.attachmentId === attachmentId);
    return att?.previewUrl || null;
  },

  async listDrafts() {
    await delay(80);
    const drafts = JSON.parse(localStorage.getItem('sigmata.mock.drafts.v1') || '{}');
    return Object.values(drafts)
      .filter((d) => d.status === 'draft')
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  },
  async createDraft(payload = {}) {
    await delay(80);
    const drafts = JSON.parse(localStorage.getItem('sigmata.mock.drafts.v1') || '{}');
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const draft = {
      draftId: id,
      citizenSubject: 'mock-citizen',
      municipalityId: '00000000-0000-0000-0000-000000000001',
      title: payload.title || '',
      description: payload.description || '',
      district: payload.district || '',
      city: payload.city || '',
      latitude: payload.latitude ?? null,
      longitude: payload.longitude ?? null,
      isPublic: payload.isPublic !== false,
      complaintType: payload.complaintType || 'non_oversight',
      version: 1,
      status: 'draft',
      attachments: [],
      createdAt: now,
      updatedAt: now,
    };
    drafts[id] = draft;
    localStorage.setItem('sigmata.mock.drafts.v1', JSON.stringify(drafts));
    return draft;
  },
  async getDraft(draftId) {
    const drafts = JSON.parse(localStorage.getItem('sigmata.mock.drafts.v1') || '{}');
    if (!drafts[draftId] || drafts[draftId].status === 'deleted') throw new Error('Draf tidak ditemukan');
    return drafts[draftId];
  },
  async updateDraft(draftId, payload) {
    const drafts = JSON.parse(localStorage.getItem('sigmata.mock.drafts.v1') || '{}');
    const cur = drafts[draftId];
    if (!cur || cur.status !== 'draft') throw new Error('Draf tidak ditemukan');
    if (payload.version != null && payload.version !== cur.version) {
      const err = new Error('Konflik versi draf');
      err.status = 409;
      throw err;
    }
    const updated = {
      ...cur,
      ...payload,
      version: cur.version + 1,
      updatedAt: new Date().toISOString(),
    };
    drafts[draftId] = updated;
    localStorage.setItem('sigmata.mock.drafts.v1', JSON.stringify(drafts));
    return updated;
  },
  async deleteDraft(draftId) {
    const drafts = JSON.parse(localStorage.getItem('sigmata.mock.drafts.v1') || '{}');
    if (drafts[draftId]) {
      drafts[draftId].status = 'deleted';
      localStorage.setItem('sigmata.mock.drafts.v1', JSON.stringify(drafts));
    }
    return { draftId, deleted: true };
  },
  async uploadDraftAttachment(draftId, file) {
    const drafts = JSON.parse(localStorage.getItem('sigmata.mock.drafts.v1') || '{}');
    const cur = drafts[draftId];
    if (!cur || cur.status !== 'draft') throw new Error('Draf tidak ditemukan');
    const att = {
      attachmentId: crypto.randomUUID(),
      draftId,
      fileName: file.name || 'foto.jpg',
      mimeType: file.type || 'image/jpeg',
      sizeBytes: file.size || 1024,
      sha256Hex: 'mock-sha256',
      previewUrl: await toPhotoDataUrl(file),
      createdAt: new Date().toISOString(),
    };
    cur.attachments = [...(cur.attachments || []), att];
    cur.version += 1;
    cur.updatedAt = new Date().toISOString();
    localStorage.setItem('sigmata.mock.drafts.v1', JSON.stringify(drafts));
    return att;
  },
  async deleteDraftAttachment(draftId, attachmentId) {
    const drafts = JSON.parse(localStorage.getItem('sigmata.mock.drafts.v1') || '{}');
    const cur = drafts[draftId];
    if (cur) {
      cur.attachments = (cur.attachments || []).filter((a) => a.attachmentId !== attachmentId);
      cur.version += 1;
      cur.updatedAt = new Date().toISOString();
      localStorage.setItem('sigmata.mock.drafts.v1', JSON.stringify(drafts));
    }
    return { attachmentId, deleted: true };
  },
  async submitDraft(draftId) {
    const drafts = JSON.parse(localStorage.getItem('sigmata.mock.drafts.v1') || '{}');
    const cur = drafts[draftId];
    if (!cur || cur.status !== 'draft') throw new Error('Draf sudah dikirim atau tidak ada');
    const store = load();
    const cid = crypto.randomUUID();
    const now = Date.now();
    store[cid] = {
      complaintId: cid,
      officialNumber: `LKS-MOCK-${cid.slice(0, 6).toUpperCase()}`,
      title: cur.title,
      description: cur.description,
      createdAt: now,
      latitude: cur.latitude,
      longitude: cur.longitude,
      isPublic: cur.isPublic,
      complaintType: cur.complaintType,
      district: cur.district || 'Cipondoh',
      city: cur.city || 'Kota Tangerang',
      photo: cur.attachments?.[0]?.previewUrl || null,
      upvoteCount: 1,
      corroborationCount: 0,
      viewerUpvoted: true,
      viewerCorroborated: false,
      corroborations: [],
    };
    save(store);
    cur.status = 'submitted';
    cur.submittedComplaintId = cid;
    localStorage.setItem('sigmata.mock.drafts.v1', JSON.stringify(drafts));
    const slaSummary = buildMockSLASummary(store[cid], 'pending');
    return {
      complaintId: cid,
      officialNumber: store[cid].officialNumber,
      workflowStage: 'pending_verification',
      effectiveContextVersion: 1,
      slaDueAt: slaSummary.responseDeadline.dueAt,
      slaSummary,
    };
  },
  async getComplaintOriginal(complaintId) {
    const detail = await mockAdapter.getComplaint(complaintId);
    return {
      complaintId,
      officialNumber: detail.officialNumber || `LKS-${String(complaintId).slice(0, 8)}`,
      title: detail.title || '',
      description: detail.description,
      district: detail.district,
      city: detail.city,
      submittedAt: detail.createdAt,
      evidence: [],
    };
  },
  async getComplaintEffective(complaintId) {
    const orig = await mockAdapter.getComplaintOriginal(complaintId);
    return {
      complaintId,
      officialNumber: orig.officialNumber,
      workflowStage: 'pending_verification',
      contextVersion: 1,
      original: orig,
      effectiveTitle: orig.title,
      effectiveDescription: orig.description,
      effectiveDistrict: orig.district,
      effectiveCity: orig.city,
      acceptedAmendments: [],
      evidence: [],
      versions: [],
    };
  },
  async getComplaintTimeline(complaintId) {
    const detail = await mockAdapter.getComplaint(complaintId);
    return detail.events || [];
  },
  async listComplaintRfis() {
    return [];
  },
  async saveRfiResponseDraft(rfiId, payload) {
    return { rfiId, ...payload, version: 1, updatedAt: new Date().toISOString() };
  },
  async uploadRfiAttachment() {
    return { evidenceId: crypto.randomUUID(), fileName: 'lampiran-rfi.jpg' };
  },
  async submitRfiResponse(rfiId) {
    return { rfiId, status: 'responded' };
  },
  async listConversations() {
    await delay(100);
    const convStoreKey = 'sigmata.mock.conversations.v1';
    let convMap = JSON.parse(localStorage.getItem(convStoreKey) || 'null');
    if (!convMap) {
      const now = Date.now();
      convMap = {
        'mock-r-1': {
          conversationId: 'mock-conv-mock-r-1',
          complaintId: 'mock-r-1',
          officialNumber: 'LKS-2026-0041',
          title: 'Jalan berlubang di persimpangan utama',
          category: 'INFRASTRUKTUR JALAN',
          description:
            'Jalan berlubang cukup dalam di persimpangan jalan utama sangat membahayakan pengendara motor saat malam hari.',
          district: 'Cipondoh',
          city: 'Kota Tangerang',
          workflowStage: 'pending_verification',
          operatorName: 'Rina Kusuma',
          agency: 'Dinas Pekerjaan Umum',
          siteLabel: 'Kota Tangerang',
          activeRfiCount: 0,
          slaDueAt: new Date(now + 44 * 3600 * 1000).toISOString(),
          unreadCount: 1,
          lastReadSeq: 2,
          messages: [
            {
              messageId: 'mock-m-101',
              conversationId: 'mock-conv-mock-r-1',
              complaintId: 'mock-r-1',
              seq: 1,
              messageType: 'text',
              visibility: 'public_participants',
              senderRole: 'operator',
              senderDisplayName: 'Rina Kusuma',
              senderAgencyLabel: 'Dinas Pekerjaan Umum',
              body: 'Halo, laporan Anda mengenai jalan berlubang sudah kami terima dan sedang dijadwalkan untuk survei lapangan.',
              attachments: [],
              isSystem: false,
              isRedacted: false,
              createdAt: new Date(now - 90 * 60 * 1000).toISOString(),
            },
            {
              messageId: 'mock-m-102',
              conversationId: 'mock-conv-mock-r-1',
              complaintId: 'mock-r-1',
              seq: 2,
              messageType: 'text',
              visibility: 'public_participants',
              senderRole: 'citizen',
              senderDisplayName: 'Warga Pelapor',
              body: 'Baik Bu, terima kasih. Lokasi tepatnya dekat persimpangan lampu merah arah sekolah.',
              attachments: [],
              isSystem: false,
              isRedacted: false,
              createdAt: new Date(now - 65 * 60 * 1000).toISOString(),
            },
            {
              messageId: 'mock-m-103',
              conversationId: 'mock-conv-mock-r-1',
              complaintId: 'mock-r-1',
              seq: 3,
              messageType: 'text',
              visibility: 'public_participants',
              senderRole: 'operator',
              senderDisplayName: 'Rina Kusuma',
              senderAgencyLabel: 'Dinas Pekerjaan Umum',
              body: 'Terima kasih atas detail tambahan lokasinya. Tim kami akan memverifikasi sore ini.',
              attachments: [],
              isSystem: false,
              isRedacted: false,
              createdAt: new Date(now - 15 * 60 * 1000).toISOString(),
            },
          ],
        },
        'mock-r-2': {
          conversationId: 'mock-conv-mock-r-2',
          complaintId: 'mock-r-2',
          officialNumber: 'LKS-2026-0038',
          title: 'Penumpukan sampah liar di bantaran sungai',
          category: 'KEBERSIHAN LINGKUNGAN',
          description:
            'Penumpukan sampah liar di bantaran sungai belum diangkut selama lebih dari 4 hari. Mohon dinas terkait segera menindaklanjuti.',
          district: 'Ciledug',
          city: 'Kota Tangerang',
          workflowStage: 'in_progress',
          operatorName: 'Ahmad Fauzi',
          agency: 'Dinas Lingkungan Hidup',
          siteLabel: 'Kota Tangerang',
          activeRfiCount: 0,
          slaDueAt: new Date(now + 18 * 3600 * 1000).toISOString(),
          unreadCount: 0,
          lastReadSeq: 1,
          messages: [
            {
              messageId: 'mock-m-201',
              conversationId: 'mock-conv-mock-r-2',
              complaintId: 'mock-r-2',
              seq: 1,
              messageType: 'text',
              visibility: 'public_participants',
              senderRole: 'opdStaff',
              senderDisplayName: 'Ahmad Fauzi',
              senderAgencyLabel: 'Dinas Lingkungan Hidup',
              body: 'Armada pengangkut sampah dijadwalkan menuju titik lokasi besok pagi pukul 08.00 WIB.',
              attachments: [],
              isSystem: false,
              isRedacted: false,
              createdAt: new Date(now - 3 * 3600 * 1000).toISOString(),
            },
          ],
        },
      };
      localStorage.setItem(convStoreKey, JSON.stringify(convMap));
    }

    const own = load();
    for (const item of Object.values(own)) {
      if (!convMap[item.complaintId]) {
        convMap[item.complaintId] = {
          conversationId: `mock-conv-${item.complaintId}`,
          complaintId: item.complaintId,
          officialNumber: item.officialNumber || `LKS-MOCK-${String(item.complaintId).slice(0, 6).toUpperCase()}`,
          title: item.title || '',
          category: (item.category || 'MENUNGGU VERIFIKASI').toUpperCase(),
          description: item.description || '',
          district: item.district || 'Cipondoh',
          city: item.city || 'Kota Tangerang',
          workflowStage: 'pending_verification',
          operatorName: 'Operator Verifikator',
          agency: item.agency || 'SIGMATA',
          siteLabel: item.city || 'Kota Tangerang',
          activeRfiCount: 0,
          slaDueAt: new Date(item.createdAt + 3 * 24 * 3600 * 1000).toISOString(),
          unreadCount: 0,
          lastReadSeq: 1,
          messages: [
            {
              messageId: `mock-msg-init-${item.complaintId}`,
              conversationId: `mock-conv-${item.complaintId}`,
              complaintId: item.complaintId,
              seq: 1,
              messageType: 'statusUpdated',
              visibility: 'public_participants',
              senderRole: 'system',
              senderDisplayName: 'Sistem SIGMATA',
              body: 'Laporan resmi telah diterima dan masuk antrean verifikasi.',
              attachments: [],
              isSystem: true,
              isRedacted: false,
              createdAt: new Date(item.createdAt).toISOString(),
            },
          ],
        };
      }
    }
    localStorage.setItem(convStoreKey, JSON.stringify(convMap));

    return Object.values(convMap)
      .map((c) => {
        const lastMsg = c.messages?.[c.messages.length - 1];
        return {
          conversationId: c.conversationId,
          complaintId: c.complaintId,
          officialNumber: c.officialNumber,
          title: c.title,
          category: c.category,
          description: c.description,
          district: c.district,
          city: c.city,
          workflowStage: c.workflowStage,
          operatorName: c.operatorName,
          agency: c.agency,
          siteLabel: c.siteLabel,
          activeRfiCount: c.activeRfiCount || 0,
          slaDueAt: c.slaDueAt,
          lastMessageSeq: lastMsg?.seq || 0,
          lastMessageAt: lastMsg?.createdAt || null,
          lastMessageType: lastMsg?.messageType || '',
          lastMessagePreview: lastMsg?.body || '',
          unreadCount: Math.max(0, (lastMsg?.seq || 0) - (c.lastReadSeq || 0)),
        };
      })
      .sort((a, b) => (b.lastMessageAt || '').localeCompare(a.lastMessageAt || ''));
  },
  async listMessages(complaintId) {
    await mockAdapter.listConversations();
    const convStoreKey = 'sigmata.mock.conversations.v1';
    const convMap = JSON.parse(localStorage.getItem(convStoreKey) || '{}');
    const conv = convMap[complaintId];
    const msgs = conv?.messages || [
      {
        messageId: `mock-msg-1-${complaintId}`,
        conversationId: `mock-conv-${complaintId}`,
        complaintId,
        seq: 1,
        messageType: 'statusUpdated',
        visibility: 'public_participants',
        senderRole: 'system',
        senderDisplayName: 'Sistem SIGMATA',
        body: 'Laporan resmi telah diterima dan masuk antrean verifikasi.',
        attachments: [],
        isSystem: true,
        isRedacted: false,
        createdAt: new Date().toISOString(),
      },
    ];
    return {
      conversationId: conv?.conversationId || `mock-conv-${complaintId}`,
      complaintId,
      lastMessageSeq: msgs[msgs.length - 1]?.seq || 1,
      unreadCount: conv ? Math.max(0, (msgs[msgs.length - 1]?.seq || 0) - (conv.lastReadSeq || 0)) : 0,
      hasMoreOlder: false,
      messages: msgs,
      receipts: [],
    };
  },
  async sendMessage(complaintId, payload) {
    await mockAdapter.listConversations();
    const convStoreKey = 'sigmata.mock.conversations.v1';
    const convMap = JSON.parse(localStorage.getItem(convStoreKey) || '{}');
    const conv = convMap[complaintId];
    const nextSeq = (conv?.messages?.[conv.messages.length - 1]?.seq || 0) + 1;
    const msg = {
      messageId: crypto.randomUUID(),
      conversationId: conv?.conversationId || `mock-conv-${complaintId}`,
      complaintId,
      seq: nextSeq,
      messageType: payload.messageType || 'text',
      visibility: 'public_participants',
      senderRole: 'citizen',
      senderDisplayName: 'Warga Pelapor',
      body: payload.body || '',
      replyToMessageId: payload.replyToMessageId || null,
      attachments: (payload.attachmentIds || []).map((attId) => {
        const meta = JSON.parse(localStorage.getItem(`sigmata.mock.msgatt.${attId}`) || 'null');
        return meta || { attachmentId: attId, fileName: 'lampiran.jpg', mimeType: 'image/jpeg', sizeBytes: 1024 };
      }),
      isSystem: false,
      isRedacted: false,
      createdAt: new Date().toISOString(),
    };
    if (conv) {
      conv.messages = [...(conv.messages || []), msg];
      conv.lastReadSeq = nextSeq;
      localStorage.setItem(convStoreKey, JSON.stringify(convMap));
    }
    return { message: msg, replayed: false };
  },
  async uploadMessageAttachment(complaintId, file) {
    const att = {
      attachmentId: crypto.randomUUID(),
      fileName: file.name || 'lampiran.jpg',
      mimeType: file.type || 'image/jpeg',
      sizeBytes: file.size || 1024,
      previewUrl: await toPhotoDataUrl(file),
    };
    try {
      localStorage.setItem(`sigmata.mock.msgatt.${att.attachmentId}`, JSON.stringify(att));
    } catch {
      // Ignore quota exceeded
    }
    return att;
  },
  messageAttachmentUrl: (complaintId, attachmentId) => {
    try {
      const meta = JSON.parse(localStorage.getItem(`sigmata.mock.msgatt.${attachmentId}`) || 'null');
      return meta?.previewUrl || null;
    } catch {
      return null;
    }
  },
  async updateReceipts(complaintId, payload) {
    const convStoreKey = 'sigmata.mock.conversations.v1';
    const convMap = JSON.parse(localStorage.getItem(convStoreKey) || '{}');
    if (convMap[complaintId] && payload?.lastReadSeq != null) {
      convMap[complaintId].lastReadSeq = Math.max(convMap[complaintId].lastReadSeq || 0, payload.lastReadSeq);
      localStorage.setItem(convStoreKey, JSON.stringify(convMap));
    }
    return { status: 'ok' };
  },
  conversationWsUrl: () => null,

  async getProfile() {
    await delay(100);
    const saved = JSON.parse(localStorage.getItem('sigmata.mock.citizenProfile.v1') || 'null');
    const complaints = Object.values(load());
    const statistics = {
      totalSubmitted: complaints.length,
      pendingCount: complaints.filter((c) => statusFor(c.createdAt) === 'pending').length,
      awaitingOperatorCount: complaints.filter((c) => statusFor(c.createdAt) === 'awaitingOperator').length,
      forwardedCount: complaints.filter((c) => statusFor(c.createdAt) === 'forwarded').length,
      resolvedCount: 0,
      totalUpvotesReceived: complaints.reduce((acc, c) => acc + (c.upvoteCount ?? 1), 0),
      totalCorroborationsGiven: complaints.reduce((acc, c) => acc + (c.viewerCorroborated ? 1 : 0), 0),
    };
    return {
      onboarded: Boolean(saved && saved.accountStatus !== 'pending_onboarding'),
      identity: {
        subject: 'mock-citizen',
        email: saved?.email || 'warga@example.com',
        emailVerified: true,
        name: saved?.fullName || 'Warga SIGMATA',
        preferredUsername: 'mock-citizen',
        roles: ['citizen'],
      },
      profile: saved,
      statistics,
      sourceOfTruth: {
        credentials: 'Keycloak',
        emailVerification: 'Keycloak',
        authenticationRoles: 'Keycloak',
        resourceAuthorization: 'Go',
        citizenProfile: 'PostgreSQL',
        governmentAffiliation: 'PostgreSQL',
        complaintStatistics: 'Derived SQL queries',
        notificationPreferences: 'PostgreSQL',
        complaintIncidentLocation: 'PostGIS',
      },
    };
  },

  async uploadAvatar(file) {
    await delay(150);
    const dataUrl = await toPhotoDataUrl(file);
    return { avatarUrl: dataUrl };
  },

  async saveProfile(payload) {
    await delay(150);
    const prev = JSON.parse(localStorage.getItem('sigmata.mock.citizenProfile.v1') || 'null');
    const now = new Date().toISOString();
    const saved = {
      id: prev?.id || crypto.randomUUID(),
      identitySubject: 'mock-citizen',
      fullName: payload.fullName,
      email: payload.email,
      phoneNumber: payload.phoneNumber || null,
      avatarUrl: payload.avatarUrl || null,
      municipalityCode: payload.municipalityCode,
      districtCode: payload.districtCode || null,
      subdistrictCode: payload.subdistrictCode || null,
      preferredLanguage: payload.preferredLanguage || 'id',
      notificationPreferences: payload.notificationPreferences || {
        inApp: true,
        email: true,
        push: false,
        slaAlerts: true,
        statusUpdates: true,
        corroborationAlerts: true,
      },
      accountStatus: payload.accountStatus || 'active',
      createdAt: prev?.createdAt || now,
      updatedAt: now,
    };
    localStorage.setItem('sigmata.mock.citizenProfile.v1', JSON.stringify(saved));
    return mockAdapter.getProfile();
  },

  async getFeedbackEligibility(complaintId) {
    await delay(120);
    const fbStore = JSON.parse(localStorage.getItem('sigmata.mock.feedback.v1') || '{}');
    const existing = fbStore[complaintId] || null;
    if (existing) {
      return {
        complaintId,
        eligible: false,
        alreadySubmitted: true,
        ineligibilityCode: 'ALREADY_SUBMITTED',
        reason: 'Penilaian kepuasan untuk pengaduan ini sudah dikirim dan tidak dapat diubah.',
        workflowStage: 'resolved',
        resolutionState: 'substantively_resolved',
        maxCommentLength: 2000,
        submittedFeedback: existing,
      };
    }
    const items = load();
    const item =
      items[complaintId] ||
      (complaintId === 'mock-r-3'
        ? {
            complaintId: 'mock-r-3',
            workflowStage: 'resolved',
            status: 'forwarded',
            agency: 'Dinas Perhubungan Kota Tangerang',
            category: 'Penerangan Jalan',
          }
        : null);
    const resolved =
      item && (item.workflowStage === 'resolved' || item.workflowStage === 'closed' || item.status === 'forwarded');
    return {
      complaintId,
      eligible: Boolean(resolved),
      alreadySubmitted: false,
      ineligibilityCode: resolved ? null : 'COMPLAINT_NOT_RESOLVED',
      reason: resolved
        ? 'Laporan telah selesai secara substantif dan memenuhi syarat untuk menerima penilaian kepuasan masyarakat.'
        : 'Penilaian kepuasan hanya tersedia setelah laporan selesai ditangani secara substantif.',
      workflowStage: item?.workflowStage || 'in_progress',
      resolutionState: resolved ? 'substantively_resolved' : 'open',
      maxCommentLength: 2000,
    };
  },

  async getFeedback(complaintId) {
    await delay(100);
    const fbStore = JSON.parse(localStorage.getItem('sigmata.mock.feedback.v1') || '{}');
    const existing = fbStore[complaintId];
    if (!existing) {
      const err = new Error('Penilaian kepuasan belum tersedia.');
      err.status = 404;
      throw err;
    }
    return existing;
  },

  async submitFeedback(complaintId, { serviceRating, speedRating, comment = '' }) {
    await delay(180);
    const svc = Number(serviceRating);
    const spd = Number(speedRating);
    if (!Number.isInteger(svc) || svc < 1 || svc > 5 || !Number.isInteger(spd) || spd < 1 || spd > 5) {
      const err = new Error('Penilaian pelayanan dan kecepatan harus bernilai 1 hingga 5.');
      err.status = 400;
      throw err;
    }
    const trimmed = String(comment || '').trim();
    if ([...trimmed].length > 2000) {
      const err = new Error('Komentar maksimal 2.000 karakter.');
      err.status = 400;
      throw err;
    }
    const fbStore = JSON.parse(localStorage.getItem('sigmata.mock.feedback.v1') || '{}');
    if (fbStore[complaintId]) {
      const err = new Error('Penilaian kepuasan untuk pengaduan ini sudah dikirim sebelumnya.');
      err.status = 409;
      throw err;
    }
    const items = load();
    const item =
      items[complaintId] ||
      (complaintId === 'mock-r-3'
        ? {
            complaintId: 'mock-r-3',
            agency: 'Dinas Perhubungan Kota Tangerang',
            category: 'Penerangan Jalan',
          }
        : null);
    const created = {
      feedbackId: crypto.randomUUID(),
      complaintId,
      municipalityId: '00000000-0000-0000-0000-000000000001',
      responsibleOpdId: null,
      responsibleOpdLabel: item?.agency || 'Dinas Pekerjaan Umum',
      categoryLabel: item?.category || 'Infrastruktur',
      serviceRating: svc,
      speedRating: spd,
      comment: trimmed || null,
      absaStatus: trimmed ? 'disabled' : 'skipped',
      createdAt: new Date().toISOString(),
    };
    fbStore[complaintId] = created;
    localStorage.setItem('sigmata.mock.feedback.v1', JSON.stringify(fbStore));
    return created;
  },
};
