import { useCallback, useEffect, useState } from 'react';
import { api, statusLabel } from './index';

const dateFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const stampFmt = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

function toCard(detail) {
  const created = new Date(detail.createdAt);
  const displayDistrict = detail.effectiveDistrict || detail.district || detail.agency || 'Lokasi tercatat';
  const displayCity = detail.effectiveCity || detail.city || '';
  return {
    id: detail.complaintId,
    officialNumber: detail.officialNumber || '',
    title: detail.title || '',
    category: (detail.category || 'MENUNGGU VERIFIKASI').toUpperCase(),
    date: dateFmt.format(created),
    description: detail.description,
    effectiveDescription: detail.effectiveDescription || detail.description,
    status: statusLabel(detail.status, detail.workflowStage),
    rawStatus: detail.status,
    workflowStage: detail.workflowStage || 'pending_verification',
    effectiveContextVersion: detail.effectiveContextVersion ?? 1,
    activeRfiCount: detail.activeRfiCount ?? 0,
    agency: detail.agency || null,
    timestamp: stampFmt.format(created).replace(/[/.]/g, ' ').replace(',', ''),
    numericTimestamp: created.getTime(),
    district: displayDistrict,
    city: displayCity,
    upvotes: String(detail.upvoteCount ?? 1),
    numericUpvotes: detail.upvoteCount ?? 1,
    corroborationCount: detail.corroborationCount ?? 0,
    priorityScore: detail.priorityScore ?? 1,
    slaDueAt: detail.slaDueAt || null,
    slaSummary: detail.slaSummary || null,
    viewerUpvoted: Boolean(detail.viewerUpvoted),
    viewerCorroborated: Boolean(detail.viewerCorroborated),
    events: detail.events || [],
    corroborations: detail.corroborations || [],
    createdAt: detail.createdAt,
    forwardedAt: detail.forwardedAt || null,
    operatorStartedAt: detail.operatorStartedAt || null,
    image: detail.hasPhoto ? api.photoUrl(detail.complaintId) : null,
  };
}

// Loads the signed-in citizen's own complaints.
export function useMyComplaints(enabled = true) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(Boolean(enabled));

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listComplaints();
      setItems(list.map(toCard));
    } catch {
      setItems([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    api.listComplaints()
      .then((list) => {
        if (!active) return;
        setItems(list.map(toCard));
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  return { items, loading, refresh };
}
