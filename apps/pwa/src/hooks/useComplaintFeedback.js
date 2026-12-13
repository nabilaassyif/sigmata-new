import { useCallback, useState } from 'react';
import { api, IS_MOCK } from '../api';

/**
 * Shared citizen satisfaction feedback hook backed strictly by authoritative APIs:
 * - api.getFeedbackEligibility(complaintId)
 * - api.getFeedback(complaintId)
 * - api.submitFeedback(complaintId, payload)
 *
 * Feedback is single-submission and immutable on the backend. Never uses localStorage.
 */
export function useComplaintFeedback(complaintId) {
  const [eligibility, setEligibility] = useState(null);
  const [submittedFeedback, setSubmittedFeedback] = useState(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadFeedbackState = useCallback(async () => {
    if (!complaintId || (!IS_MOCK && String(complaintId).startsWith('mock-'))) return;
    setLoading(true);
    setError('');
    try {
      const elig = api.getFeedbackEligibility
        ? await api.getFeedbackEligibility(complaintId)
        : null;
      if (elig) {
        setEligibility(elig);
        if (elig.submittedFeedback) {
          setSubmittedFeedback(elig.submittedFeedback);
        } else if (elig.alreadySubmitted && api.getFeedback) {
          const existing = await api.getFeedback(complaintId).catch(() => null);
          if (existing) setSubmittedFeedback(existing);
        } else {
          setSubmittedFeedback(null);
        }
      }
    } catch (err) {
      if (err?.status === 404 && api.getFeedback) {
        try {
          const existing = await api.getFeedback(complaintId);
          if (existing) setSubmittedFeedback(existing);
        } catch {
          // Feedback not available
        }
      }
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  const applyEligibilityResponse = useCallback((fbRes) => {
    if (!fbRes) return;
    setEligibility(fbRes);
    if (fbRes.submittedFeedback) {
      setSubmittedFeedback(fbRes.submittedFeedback);
    }
  }, []);

  const submitFeedback = useCallback(
    async ({ serviceRating, speedRating, comment = '' }) => {
      if (!complaintId || !api.submitFeedback) {
        throw new Error('Layanan penilaian belum tersedia.');
      }
      const sRating = Number(serviceRating);
      const spRating = Number(speedRating);
      if (
        !Number.isInteger(sRating) ||
        sRating < 1 ||
        sRating > 5 ||
        !Number.isInteger(spRating) ||
        spRating < 1 ||
        spRating > 5
      ) {
        const err = new Error('Silakan pilih nilai bintang 1 sampai 5 untuk kedua dimensi kepuasan.');
        setError(err.message);
        throw err;
      }

      const maxLen = eligibility?.maxCommentLength || 2000;
      const trimmedComment = String(comment || '').trim();
      if ([...trimmedComment].length > maxLen) {
        const err = new Error(`Komentar maksimal ${maxLen} karakter.`);
        setError(err.message);
        throw err;
      }

      setError('');
      setSubmitting(true);
      try {
        const created = await api.submitFeedback(complaintId, {
          serviceRating: sRating,
          speedRating: spRating,
          comment: trimmedComment,
        });
        setSubmittedFeedback(created);
        setEligibility((prev) =>
          prev
            ? { ...prev, eligible: false, alreadySubmitted: true, submittedFeedback: created }
            : { eligible: false, alreadySubmitted: true, submittedFeedback: created }
        );
        return created;
      } catch (err) {
        const msg =
          err?.status === 409
            ? 'Penilaian untuk laporan ini sudah pernah dikirim dan tidak dapat diubah.'
            : err?.status === 403
              ? 'Anda tidak memiliki izin untuk menilai laporan ini.'
              : err?.message || 'Gagal mengirim penilaian kepuasan ke server. Silakan coba lagi.';
        setError(msg);
        if (err?.status === 409) {
          void loadFeedbackState();
        }
        throw new Error(msg);
      } finally {
        setSubmitting(false);
      }
    },
    [complaintId, eligibility?.maxCommentLength, loadFeedbackState]
  );

  return {
    eligibility,
    submittedFeedback,
    loading,
    submitting,
    error,
    setError,
    loadFeedbackState,
    applyEligibilityResponse,
    submitFeedback,
  };
}
