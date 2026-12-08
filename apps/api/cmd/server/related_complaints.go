package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type relatedComplaint struct {
	ID           string   `json:"complaintId"`
	Number       string   `json:"officialNumber"`
	Description  string   `json:"description"`
	Stage        string   `json:"stage"`
	SameReporter bool     `json:"sameReporter"`
	Distance     *float64 `json:"distanceMeters,omitempty"`
	Similarity   float64  `json:"similarity"`
	Linked       bool     `json:"linked"`
	CaseMember   bool     `json:"caseMember"`
}

type caseTimelineEntry struct {
	ComplaintID string          `json:"complaintId"`
	Number      string          `json:"officialNumber"`
	Kind        string          `json:"kind"`
	Text        string          `json:"text"`
	At          time.Time       `json:"at"`
	Attachments json.RawMessage `json:"attachments"`
	MessageID   *string         `json:"messageId,omitempty"`
	CanReview   bool            `json:"canReview"`
	Included    bool            `json:"included"`
	CursorKey   string          `json:"-"`
}

func (w *workflow) caseTimelineHandler(rw http.ResponseWriter, r *http.Request) {
	id := r.PathValue("complaintId")
	_, municipality, ok := w.relatedOperator(rw, r, id)
	if !ok {
		return
	}
	var before *time.Time
	beforeKey := r.URL.Query().Get("beforeKey")
	if value := r.URL.Query().Get("beforeAt"); value != "" {
		parsed, err := time.Parse(time.RFC3339Nano, value)
		if err != nil || len(beforeKey) < 3 || len(beforeKey) > 50 {
			http.Error(rw, "invalid cursor", 400)
			return
		}
		before = &parsed
	} else if beforeKey != "" {
		http.Error(rw, "invalid cursor", 400)
		return
	}
	rows, err := w.db.Query(r.Context(), connectedComplaintsSQL+`
		SELECT * FROM (
		  SELECT c.id::text AS complaint_id, COALESCE(c.official_number,'') AS number, 'complaint' AS kind,
		         c.description AS body, c.createdAt AS at, '[]'::jsonb AS attachments, NULL::text AS message_id, false AS can_review, false AS included, 'c:'||c.id::text AS event_key
		  FROM laksaComplaints c JOIN connected x ON x.id=c.id WHERE c.municipalityId=$2
		  UNION ALL
		  SELECT m.complaint_id::text, COALESCE(c.official_number,''), m.message_type,
		         CASE WHEN m.is_redacted THEN '[Pesan disembunyikan]' ELSE m.body END, m.created_at,
		         CASE WHEN m.is_redacted THEN '[]'::jsonb ELSE COALESCE((SELECT jsonb_agg(jsonb_build_object('attachmentId', a.id, 'fileName', a.file_name, 'mimeType', a.mime_type)) FROM complaint_message_attachments a WHERE a.message_id=m.id AND a.visibility='public_participants'), '[]'::jsonb) END,
		         m.id::text, (m.sender_role='citizen' AND m.message_type IN ('text','attachment') AND NOT m.is_redacted AND length(btrim(m.body)) BETWEEN 1 AND 4000),
		         COALESCE((SELECT m.id=ANY(cv.reviewed_chat_ids) FROM complaint_context_versions cv WHERE cv.complaint_id=$1 AND cv.version=(SELECT effective_context_version FROM laksaComplaints WHERE id=$1)),false), 'm:'||m.id::text
		  FROM complaint_messages m JOIN connected x ON x.id=m.complaint_id JOIN laksaComplaints c ON c.id=m.complaint_id
		  WHERE c.municipalityId=$2 AND m.visibility='public_participants'
		  UNION ALL
		  SELECT rr.complaint_id::text, COALESCE(c.official_number,''), 'rfi_response',
		         concat_ws(E'\n', NULLIF(rr.summary_note,''), (SELECT string_agg(NULLIF(ri.text_value,''), E'\n' ORDER BY ri.id) FROM complaint_rfi_response_items ri WHERE ri.response_id=rr.id)), rr.submitted_at, '[]'::jsonb, NULL::text, false, false, 'r:'||rr.id::text
		  FROM complaint_rfi_responses rr JOIN connected x ON x.id=rr.complaint_id JOIN laksaComplaints c ON c.id=rr.complaint_id WHERE c.municipalityId=$2
		  UNION ALL
		  SELECT e.complaint_id::text, COALESCE(c.official_number,''), 'evidence', e.file_name, e.created_at,
		         jsonb_build_array(jsonb_build_object('evidenceId', e.id, 'fileName', e.file_name, 'mimeType', e.mime_type)), NULL::text, false, false, 'e:'||e.id::text
		  FROM complaint_evidence e JOIN connected x ON x.id=e.complaint_id JOIN laksaComplaints c ON c.id=e.complaint_id WHERE c.municipalityId=$2 AND (e.is_original OR e.is_accepted)
		) entries WHERE ($3::timestamptz IS NULL OR (at,event_key)<($3::timestamptz,$4::text)) ORDER BY at DESC,event_key DESC LIMIT 51`, id, municipality, before, beforeKey)
	if err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	defer rows.Close()
	entries := []caseTimelineEntry{}
	for rows.Next() {
		var entry caseTimelineEntry
		if rows.Scan(&entry.ComplaintID, &entry.Number, &entry.Kind, &entry.Text, &entry.At, &entry.Attachments, &entry.MessageID, &entry.CanReview, &entry.Included, &entry.CursorKey) != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
		entries = append(entries, entry)
	}
	if rows.Err() != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	var next any
	if len(entries) > 50 {
		entries = entries[:50]
		last := entries[len(entries)-1]
		next = map[string]string{"at": last.At.UTC().Format(time.RFC3339Nano), "key": last.CursorKey}
	}
	writeJSON(rw, 200, map[string]any{"timeline": entries, "nextCursor": next})
}

// The links form a case as a connected graph. Removing an edge can split a case.
const connectedComplaintsSQL = `WITH RECURSIVE connected(id) AS (
	SELECT $1::uuid
	UNION
	SELECT CASE WHEN l.complaint_low = connected.id THEN l.complaint_high ELSE l.complaint_low END
	FROM connected JOIN complaint_related_links l ON (l.complaint_low = connected.id OR l.complaint_high = connected.id)
	WHERE l.municipality_id = $2
)`

// Only participant-visible, non-redacted chat and submitted RFI text is used for suggestions.
const complaintMatchTextSQL = `c.effective_description || ' ' || COALESCE((SELECT string_agg(body, ' ') FROM (SELECT body FROM complaint_messages WHERE complaint_id=c.id AND visibility='public_participants' AND sender_role='citizen' AND is_redacted=false AND message_type IN ('text','attachment') ORDER BY seq DESC LIMIT 10) m),'') || ' ' || COALESCE((SELECT string_agg(t.text_value, ' ') FROM (SELECT ri.text_value FROM complaint_rfi_response_items ri JOIN complaint_rfi_responses rr ON rr.id=ri.response_id WHERE rr.complaint_id=c.id AND ri.text_value IS NOT NULL ORDER BY rr.submitted_at DESC LIMIT 10) t),'')`

// wordOverlap is deliberately a suggestion heuristic, never a merge decision.
func wordOverlap(a, b string) float64 {
	words := func(s string) map[string]bool {
		out := map[string]bool{}
		for _, word := range strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsNumber(r) }) {
			if len([]rune(word)) >= 4 {
				out[word] = true
			}
		}
		return out
	}
	x, y := words(a), words(b)
	if len(x) == 0 || len(y) == 0 {
		return 0
	}
	common := 0
	for word := range x {
		if y[word] {
			common++
		}
	}
	return float64(common) / float64(len(x)+len(y)-common)
}

func (w *workflow) relatedOperator(rw http.ResponseWriter, r *http.Request, complaintID string) (*complaintViewer, string, bool) {
	if _, err := uuid.Parse(complaintID); err != nil {
		http.NotFound(rw, r)
		return nil, "", false
	}
	viewer, municipality, _, agency, err := w.authorizeComplaintViewer(r.Context(), r, complaintID)
	if errors.Is(err, pgx.ErrNoRows) {
		http.NotFound(rw, r)
		return nil, "", false
	}
	if err != nil || !viewer.IsStaff || viewer.StaffScope == nil || viewer.StaffScope.MunicipalityID == "" || !viewer.StaffScope.Roles["operator"] || authorizeStaffComplaintAction(viewer.StaffScope, municipality, agency, actionVerifyComplaint) != nil {
		http.Error(rw, "forbidden", http.StatusForbidden)
		return nil, "", false
	}
	return viewer, municipality, true
}

func (w *workflow) listRelatedComplaintsHandler(rw http.ResponseWriter, r *http.Request) {
	id := r.PathValue("complaintId")
	_, municipality, ok := w.relatedOperator(rw, r, id)
	if !ok {
		return
	}
	var description, owner string
	var lat, lng *float64
	if err := w.db.QueryRow(r.Context(), `SELECT `+complaintMatchTextSQL+`, c.citizenSubject, c.effective_latitude, c.effective_longitude FROM laksaComplaints c WHERE c.id=$1 AND c.municipalityId=$2`, id, municipality).Scan(&description, &owner, &lat, &lng); err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	// Always return linked records; bound the separate candidate scan to recent reports.
	rows, err := w.db.Query(r.Context(), connectedComplaintsSQL+`
		SELECT c.id::text, COALESCE(c.official_number,''), c.effective_description, c.workflow_stage,
		       c.citizenSubject=$3, c.effective_latitude, c.effective_longitude,
		       EXISTS (SELECT 1 FROM complaint_related_links l WHERE l.complaint_low=LEAST(c.id,$1::uuid) AND l.complaint_high=GREATEST(c.id,$1::uuid)),
		       c.id IN (SELECT id FROM connected),
		       `+complaintMatchTextSQL+`
		FROM laksaComplaints c
		WHERE c.municipalityId=$2 AND c.id<>$1 AND (c.id IN
		  (SELECT id FROM connected)
		  OR (c.id IN (SELECT id FROM laksaComplaints WHERE municipalityId=$2 AND id<>$1 ORDER BY createdAt DESC LIMIT 300)
		      AND NOT EXISTS (SELECT 1 FROM complaint_related_dismissals d WHERE d.complaint_low=LEAST(c.id,$1::uuid) AND d.complaint_high=GREATEST(c.id,$1::uuid))))
		ORDER BY c.createdAt DESC`, id, municipality, owner)
	if err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	defer rows.Close()
	items := []relatedComplaint{}
	type candidate struct {
		item relatedComplaint
		text string
	}
	candidates := []candidate{}
	for rows.Next() {
		var item relatedComplaint
		var otherLat, otherLng *float64
		var matchText string
		if err := rows.Scan(&item.ID, &item.Number, &item.Description, &item.Stage, &item.SameReporter, &otherLat, &otherLng, &item.Linked, &item.CaseMember, &matchText); err != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
		if lat != nil && lng != nil && otherLat != nil && otherLng != nil {
			d := haversineMeters(*lat, *lng, *otherLat, *otherLng)
			item.Distance = &d
		}
		if item.CaseMember {
			items = append(items, item)
		} else if len(candidates) < 24 && (item.SameReporter || (item.Distance != nil && *item.Distance <= 150)) && strings.TrimSpace(matchText) != "" {
			candidates = append(candidates, candidate{item: item, text: limitSimilarityText(matchText)})
		}
	}
	if rows.Err() != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	rows.Close()
	unavailable := false
	if len(candidates) > 0 && strings.TrimSpace(description) != "" {
		texts := make([]string, len(candidates))
		for i := range candidates {
			texts[i] = candidates[i].text
		}
		scores, err := w.inference.similarity(r.Context(), limitSimilarityText(description), texts)
		if err != nil {
			unavailable = true
		} else {
			for i, score := range scores {
				if score >= 0.80 {
					candidates[i].item.Similarity = score
					items = append(items, candidates[i].item)
				}
			}
		}
	}
	sort.SliceStable(items, func(i, j int) bool {
		if items[i].CaseMember != items[j].CaseMember {
			return items[i].CaseMember
		}
		return items[i].Similarity > items[j].Similarity
	})
	writeJSON(rw, http.StatusOK, map[string]any{"complaints": items, "similarityUnavailable": unavailable, "method": "grace_encoder_cosine", "experimental": true, "candidateLimit": 24})
}

func limitSimilarityText(text string) string {
	r := []rune(strings.TrimSpace(text))
	if len(r) > 4000 {
		return string(r[:4000])
	}
	return string(r)
}

func (w *workflow) dismissedRelatedHandler(rw http.ResponseWriter, r *http.Request) {
	id := r.PathValue("complaintId")
	viewer, municipality, ok := w.relatedOperator(rw, r, id)
	if !ok {
		return
	}
	if r.Method == http.MethodGet {
		rows, err := w.db.Query(r.Context(), `SELECT c.id::text,COALESCE(c.official_number,''),c.effective_description FROM complaint_related_dismissals d JOIN laksaComplaints c ON c.id=CASE WHEN d.complaint_low=$1::uuid THEN d.complaint_high ELSE d.complaint_low END WHERE (d.complaint_low=$1 OR d.complaint_high=$1) AND d.municipality_id=$2 AND c.municipalityId=$2 ORDER BY d.dismissed_at DESC LIMIT 300`, id, municipality)
		if err != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
		defer rows.Close()
		items := []map[string]string{}
		for rows.Next() {
			var cid, number, description string
			if rows.Scan(&cid, &number, &description) != nil {
				http.Error(rw, "service unavailable", 503)
				return
			}
			items = append(items, map[string]string{"complaintId": cid, "officialNumber": number, "description": description})
		}
		if rows.Err() != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
		writeJSON(rw, 200, map[string]any{"complaints": items})
		return
	}
	var input struct {
		ComplaintID string `json:"complaintId"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	dec.DisallowUnknownFields()
	if dec.Decode(&input) != nil {
		http.Error(rw, "invalid payload", 400)
		return
	}
	first, _ := uuid.Parse(id)
	other, err := uuid.Parse(input.ComplaintID)
	if err != nil || first == other {
		http.Error(rw, "invalid complaintId", 400)
		return
	}
	_, otherMun, ok := w.relatedOperator(rw, r, other.String())
	if !ok {
		return
	}
	if municipality != otherMun {
		http.Error(rw, "forbidden", 403)
		return
	}
	low, high := first.String(), other.String()
	if low > high {
		low, high = high, low
	}
	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	defer tx.Rollback(r.Context())
	if err = lockCaseMemory(r.Context(), tx, municipality); err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	if r.Method == http.MethodPost {
		var linked bool
		if err = tx.QueryRow(r.Context(), connectedComplaintsSQL+` SELECT EXISTS(SELECT 1 FROM connected WHERE id=$3::uuid)`, id, municipality, other.String()).Scan(&linked); err != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
		if linked {
			http.Error(rw, "unlink confirmed case before dismissing", 409)
			return
		}
		_, err = tx.Exec(r.Context(), `INSERT INTO complaint_related_dismissals(complaint_low,complaint_high,municipality_id,dismissed_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, low, high, municipality, viewer.Identity.Subject)
	} else {
		_, err = tx.Exec(r.Context(), `DELETE FROM complaint_related_dismissals WHERE complaint_low=$1 AND complaint_high=$2 AND municipality_id=$3`, low, high, municipality)
	}
	if err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	if err = recordAuditEvent(r.Context(), tx, id, "complaint", nil, "related_suggestion_reviewed", viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &municipality, nil, map[string]any{"relatedComplaintId": other.String(), "dismissed": r.Method == http.MethodPost}, nil); err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	if tx.Commit(r.Context()) != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	writeJSON(rw, 200, map[string]any{"dismissed": r.Method == http.MethodPost})
}

// confirmRelatedGroupHandler links an operator-reviewed set atomically.
func (w *workflow) confirmRelatedGroupHandler(rw http.ResponseWriter, r *http.Request) {
	id := r.PathValue("complaintId")
	viewer, municipality, ok := w.relatedOperator(rw, r, id)
	if !ok {
		return
	}
	var input struct {
		ComplaintIDs []string `json:"complaintIds"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 8192))
	dec.DisallowUnknownFields()
	if dec.Decode(&input) != nil || len(input.ComplaintIDs) == 0 || len(input.ComplaintIDs) > 24 {
		http.Error(rw, "invalid complaintIds", 400)
		return
	}
	root, _ := uuid.Parse(id)
	id = root.String()
	seen := map[string]bool{}
	ids := make([]string, 0, len(input.ComplaintIDs))
	for _, raw := range input.ComplaintIDs {
		other, err := uuid.Parse(raw)
		if err != nil || other == root || seen[other.String()] {
			http.Error(rw, "invalid complaintIds", 400)
			return
		}
		seen[other.String()] = true
		ids = append(ids, other.String())
	}
	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	defer tx.Rollback(r.Context())
	if err = lockCaseMemory(r.Context(), tx, municipality); err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	var authorized int
	if err = tx.QueryRow(r.Context(), `SELECT count(*) FROM laksaComplaints WHERE id=ANY($1::uuid[]) AND municipalityId=$2`, ids, municipality).Scan(&authorized); err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	if authorized != len(ids) {
		http.Error(rw, "forbidden", 403)
		return
	}
	var dismissed bool
	if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM complaint_related_dismissals d JOIN unnest($2::uuid[]) v(id) ON d.complaint_low=LEAST($1::uuid,v.id) AND d.complaint_high=GREATEST($1::uuid,v.id))`, id, ids).Scan(&dismissed); err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	if dismissed {
		http.Error(rw, "a suggestion was dismissed; reload before linking", 409)
		return
	}
	linked := 0
	for _, other := range ids {
		low, high := id, other
		if low > high {
			low, high = high, low
		}
		result, err := tx.Exec(r.Context(), `INSERT INTO complaint_related_links (complaint_low,complaint_high,municipality_id,linked_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, low, high, municipality, viewer.Identity.Subject)
		if err != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
		if result.RowsAffected() == 0 {
			continue
		}
		linked++
		for _, pair := range [][2]string{{id, other}, {other, id}} {
			if err = recordAuditEvent(r.Context(), tx, pair[0], "complaint", nil, "complaint_related_linked", viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &municipality, nil, map[string]any{"relatedComplaintId": pair[1]}, nil); err != nil {
				http.Error(rw, "service unavailable", 503)
				return
			}
		}
	}
	if tx.Commit(r.Context()) != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	writeJSON(rw, 200, map[string]any{"linkedCount": linked})
}

func (w *workflow) changeRelatedComplaintHandler(rw http.ResponseWriter, r *http.Request) {
	id := r.PathValue("complaintId")
	viewer, municipality, ok := w.relatedOperator(rw, r, id)
	if !ok {
		return
	}
	var input struct {
		ComplaintID string `json:"complaintId"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(rw, r.Body, 4096))
	dec.DisallowUnknownFields()
	if dec.Decode(&input) != nil {
		http.Error(rw, "invalid payload", 400)
		return
	}
	other, err := uuid.Parse(input.ComplaintID)
	first, _ := uuid.Parse(id)
	if err != nil || first == other {
		http.Error(rw, "invalid complaintId", 400)
		return
	}
	_, otherMun, ok := w.relatedOperator(rw, r, other.String())
	if !ok {
		return
	}
	if municipality != otherMun {
		http.Error(rw, "forbidden", 403)
		return
	}
	low, high := first.String(), other.String()
	if low > high {
		low, high = high, low
	}
	tx, err := w.db.Begin(r.Context())
	if err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	defer tx.Rollback(r.Context())
	if err = lockCaseMemory(r.Context(), tx, municipality); err != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	var tag string
	if r.Method == http.MethodPost {
		result, err := tx.Exec(r.Context(), `INSERT INTO complaint_related_links (complaint_low, complaint_high, municipality_id, linked_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, low, high, municipality, viewer.Identity.Subject)
		if err != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
		if result.RowsAffected() == 0 {
			writeJSON(rw, 200, map[string]any{"linked": true})
			return
		}
		tag = "complaint_related_linked"
	} else {
		result, err := tx.Exec(r.Context(), `DELETE FROM complaint_related_links WHERE complaint_low=$1 AND complaint_high=$2 AND municipality_id=$3`, low, high, municipality)
		if err != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
		if result.RowsAffected() == 0 {
			writeJSON(rw, 200, map[string]any{"linked": false})
			return
		}
		tag = "complaint_related_unlinked"
		// A case may split. Never strand a reviewed cross-report message in another context.
		var invalid bool
		err = tx.QueryRow(r.Context(), `WITH RECURSIVE reach(root,id) AS (
			SELECT c.id,c.id FROM laksaComplaints c JOIN complaint_context_versions v ON v.complaint_id=c.id AND v.version=c.effective_context_version WHERE c.municipalityId=$1 AND cardinality(v.reviewed_chat_ids)>0
			UNION SELECT reach.root, CASE WHEN l.complaint_low=reach.id THEN l.complaint_high ELSE l.complaint_low END FROM reach JOIN complaint_related_links l ON (l.complaint_low=reach.id OR l.complaint_high=reach.id) WHERE l.municipality_id=$1
		) SELECT EXISTS(SELECT 1 FROM laksaComplaints c JOIN complaint_context_versions v ON v.complaint_id=c.id AND v.version=c.effective_context_version CROSS JOIN LATERAL unnest(v.reviewed_chat_ids) selected(id) JOIN complaint_messages m ON m.id=selected.id WHERE c.municipalityId=$1 AND NOT EXISTS(SELECT 1 FROM reach WHERE reach.root=c.id AND reach.id=m.complaint_id))`, municipality).Scan(&invalid)
		if err != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
		if invalid {
			http.Error(rw, "remove reviewed messages from disconnected reports before unlinking", 409)
			return
		}
	}
	for _, complaint := range []string{low, high} {
		if err := recordAuditEvent(r.Context(), tx, complaint, "complaint", nil, tag, viewer.Identity.Subject, viewer.StaffScope.PrimaryRole, &municipality, nil, map[string]any{"relatedComplaintId": map[bool]string{true: high, false: low}[complaint == low]}, nil); err != nil {
			http.Error(rw, "service unavailable", 503)
			return
		}
	}
	if tx.Commit(r.Context()) != nil {
		http.Error(rw, "service unavailable", 503)
		return
	}
	writeJSON(rw, 200, map[string]any{"linked": r.Method == http.MethodPost})
}
