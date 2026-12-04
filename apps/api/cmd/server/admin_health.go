package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"runtime"
	"strings"
	"sync"
	"time"
)

type integrationHealthService struct {
	Key              string         `json:"key"`
	Name             string         `json:"name"`
	Purpose          string         `json:"purpose"`
	Status           string         `json:"status"` // operational, degraded, unavailable, unknown, stale
	StatusLabel      string         `json:"statusLabel"`
	LastCheckedAt    time.Time      `json:"lastCheckedAt"`
	LastSuccessAt    *time.Time     `json:"lastSuccessAt,omitempty"`
	LatencyMs        *int64         `json:"latencyMs,omitempty"`
	Version          *string        `json:"version,omitempty"`
	ErrorSummary     *string        `json:"errorSummary,omitempty"`
	TechnicalService string         `json:"technicalService"`
	Details          map[string]any `json:"details,omitempty"`
}

type inferenceTelemetry struct {
	Available        bool       `json:"available"`
	Status           string     `json:"status"`
	ModelVersion     *string    `json:"modelVersion,omitempty"`
	PendingJobs      int        `json:"pendingJobs"`
	RunningJobs      int        `json:"runningJobs"`
	FailedJobs       int        `json:"failedJobs"`
	LastSuccessAt    *time.Time `json:"lastSuccessAt,omitempty"`
	AvgLatencyMs     *float64   `json:"avgLatencyMs,omitempty"`
	QueueDepth       *int64     `json:"queueDepth,omitempty"`
}

func statusLabelID(st string) string {
	switch st {
	case "operational":
		return "Operasional"
	case "degraded":
		return "Terdegradasi"
	case "unavailable":
		return "Tidak Tersedia"
	case "stale":
		return "Usang"
	default:
		return "Tidak Diketahui"
	}
}

func ptrTime(t time.Time) *time.Time {
	return &t
}

func ptrStr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func ptrInt64(v int64) *int64 {
	return &v
}

func (w *workflow) collectIntegrationHealth(ctx context.Context) ([]integrationHealthService, inferenceTelemetry) {
	now := time.Now().UTC()
	services := make([]integrationHealthService, 7)
	telemetry := inferenceTelemetry{Status: "unknown"}

	var wg sync.WaitGroup
	wg.Add(7)

	// 1. Application API (self)
	go func() {
		defer wg.Done()
		services[0] = integrationHealthService{
			Key:              "application_api",
			Name:             "Layanan Aplikasi Utama",
			Purpose:          "Orkestrasi API portal warga, operator, pengaduan, SLA, dan manajemen sistem",
			Status:           "operational",
			StatusLabel:      statusLabelID("operational"),
			LastCheckedAt:    now,
			LastSuccessAt:    ptrTime(now),
			LatencyMs:        ptrInt64(1),
			Version:          ptrStr(runtime.Version()),
			TechnicalService: "Go HTTP API Server (APP_MODE=" + envOr("APP_MODE", "api") + ")",
		}
	}()

	// 2. Identity Management (Keycloak)
	go func() {
		defer wg.Done()
		svc := integrationHealthService{
			Key:              "identity_management",
			Name:             "Manajemen Identitas & Akses",
			Purpose:          "Autentikasi OIDC staf dan warga, peran IAM, serta provisi akun terpusat",
			Status:           "unknown",
			StatusLabel:      statusLabelID("unknown"),
			LastCheckedAt:    now,
			TechnicalService: "Keycloak Realm Admin API",
		}
		if w.kcAdmin == nil {
			svc.ErrorSummary = ptrStr("Konfigurasi klien administratif identitas belum tersedia.")
			services[1] = svc
			return
		}
		cctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		started := time.Now()
		_, err := w.kcAdmin.getToken(cctx, false)
		lat := time.Since(started).Milliseconds()
		svc.LatencyMs = &lat
		if err != nil {
			svc.Status = "unavailable"
			svc.StatusLabel = statusLabelID("unavailable")
			svc.ErrorSummary = ptrStr("Gagal memperoleh token administratif penyedia identitas.")
			services[1] = svc
			return
		}
		statusCode, _, _, err := w.kcAdmin.doRequest(cctx, http.MethodGet, "/admin/realms/"+w.kcAdmin.realm+"/roles", nil)
		lat = time.Since(started).Milliseconds()
		svc.LatencyMs = &lat
		if err != nil || statusCode != http.StatusOK {
			svc.Status = "degraded"
			svc.StatusLabel = statusLabelID("degraded")
			svc.ErrorSummary = ptrStr(fmt.Sprintf("Koneksi identitas merespons kode status %d.", statusCode))
		} else {
			svc.Status = "operational"
			svc.StatusLabel = statusLabelID("operational")
			svc.LastSuccessAt = ptrTime(now)
			svc.Details = map[string]any{"realm": w.kcAdmin.realm}
		}
		services[1] = svc
	}()

	// 3. Database
	go func() {
		defer wg.Done()
		svc := integrationHealthService{
			Key:              "database",
			Name:             "Basis Data Operasional & Konfigurasi",
			Purpose:          "Penyimpanan transaksional pengaduan, profil instansi, aturan SLA, dan audit log",
			Status:           "unknown",
			StatusLabel:      statusLabelID("unknown"),
			LastCheckedAt:    now,
			TechnicalService: "PostgreSQL + PostGIS",
		}
		if w.db == nil {
			svc.ErrorSummary = ptrStr("Koneksi basis data tidak terinisialisasi.")
			services[2] = svc
			return
		}
		cctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		started := time.Now()
		var serverVer string
		err := w.db.QueryRow(cctx, `SELECT split_part(version(), ' ', 2)`).Scan(&serverVer)
		lat := time.Since(started).Milliseconds()
		svc.LatencyMs = &lat
		if err != nil {
			svc.Status = "unavailable"
			svc.StatusLabel = statusLabelID("unavailable")
			svc.ErrorSummary = ptrStr("Basis data gagal dijangkau dalam batas waktu.")
		} else {
			svc.Status = "operational"
			svc.StatusLabel = statusLabelID("operational")
			svc.LastSuccessAt = ptrTime(now)
			svc.Version = ptrStr(serverVer)
		}
		services[2] = svc
	}()

	// 4. Real-time communication & Cache Queue (Redis)
	go func() {
		defer wg.Done()
		svc := integrationHealthService{
			Key:              "realtime_communication",
			Name:             "Komunikasi Real-Time & Antrean",
			Purpose:          "Sesi autentikasi terenkripsi, pub/sub WebSocket, dan antrean pekerjaan asinkron",
			Status:           "unknown",
			StatusLabel:      statusLabelID("unknown"),
			LastCheckedAt:    now,
			TechnicalService: "Redis Session & Pub/Sub Store",
		}
		if w.redis == nil {
			svc.ErrorSummary = ptrStr("Koneksi cache & antrean belum tersedia.")
			services[3] = svc
			return
		}
		cctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		started := time.Now()
		err := w.redis.Ping(cctx).Err()
		lat := time.Since(started).Milliseconds()
		svc.LatencyMs = &lat
		if err != nil {
			svc.Status = "unavailable"
			svc.StatusLabel = statusLabelID("unavailable")
			svc.ErrorSummary = ptrStr("Layanan antrean real-time tidak merespons ping.")
		} else {
			qInf, _ := w.redis.LLen(cctx, inferenceJobQueueKey).Result()
			qLeg, _ := w.redis.LLen(cctx, queueKey).Result()
			svc.Status = "operational"
			svc.StatusLabel = statusLabelID("operational")
			svc.LastSuccessAt = ptrTime(now)
			svc.Details = map[string]any{
				"inferenceQueueLength": qInf,
				"legacyQueueLength":    qLeg,
			}
		}
		services[3] = svc
	}()

	// 5. AI Inference + Job Queue Telemetry
	go func() {
		defer wg.Done()
		svc := integrationHealthService{
			Key:              "ai_inference",
			Name:             "Layanan Klasifikasi & Prediksi AI",
			Purpose:          "Rekomendasi kategori laporan, tujuan OPD, dan estimasi risiko penyelesaian",
			Status:           "unknown",
			StatusLabel:      statusLabelID("unknown"),
			LastCheckedAt:    now,
			TechnicalService: "GRACE-LAKSA FastAPI Service",
		}
		if w.db != nil {
			dctx, dcancel := context.WithTimeout(ctx, 2*time.Second)
			_ = w.db.QueryRow(dctx, `
				SELECT
					COUNT(*) FILTER (WHERE status IN ('queued','retrying'))::int,
					COUNT(*) FILTER (WHERE status = 'running')::int,
					COUNT(*) FILTER (WHERE status = 'failed')::int
				FROM complaint_inference_jobs`,
			).Scan(&telemetry.PendingJobs, &telemetry.RunningJobs, &telemetry.FailedJobs)

			var modelVer string
			var lastSucc time.Time
			var avgLat float64
			if err := w.db.QueryRow(dctx, `
				SELECT COALESCE(model_version, ''), MAX(created_at), COALESCE(AVG(inference_latency_ms), 0)
				FROM complaint_predictions
				GROUP BY COALESCE(model_version, '')
				ORDER BY MAX(created_at) DESC
				LIMIT 1`,
			).Scan(&modelVer, &lastSucc, &avgLat); err == nil {
				if modelVer != "" {
					telemetry.ModelVersion = &modelVer
					svc.Version = &modelVer
				}
				if !lastSucc.IsZero() {
					telemetry.LastSuccessAt = &lastSucc
					svc.LastSuccessAt = &lastSucc
				}
				if avgLat > 0 {
					telemetry.AvgLatencyMs = &avgLat
				}
			}
			dcancel()
		}
		if w.redis != nil {
			rctx, rcancel := context.WithTimeout(ctx, 2*time.Second)
			if qLen, err := w.redis.LLen(rctx, inferenceJobQueueKey).Result(); err == nil {
				telemetry.QueueDepth = &qLen
			}
			rcancel()
		}

		if w.inference == nil || w.inference.baseURL == "" {
			svc.ErrorSummary = ptrStr("URL layanan inferensi AI belum dikonfigurasi.")
			telemetry.Status = "unknown"
			services[4] = svc
			return
		}
		cctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		started := time.Now()
		req, err := http.NewRequestWithContext(cctx, http.MethodGet, w.inference.baseURL+"/readyz", nil)
		if err != nil {
			svc.Status = "unavailable"
			svc.StatusLabel = statusLabelID("unavailable")
			svc.ErrorSummary = ptrStr("Konfigurasi endpoint inferensi tidak valid.")
			telemetry.Status = "unavailable"
			services[4] = svc
			return
		}
		resp, err := (&http.Client{Timeout: 2 * time.Second}).Do(req)
		lat := time.Since(started).Milliseconds()
		svc.LatencyMs = &lat
		if err != nil {
			svc.Status = "unavailable"
			svc.StatusLabel = statusLabelID("unavailable")
			svc.ErrorSummary = ptrStr("Layanan inferensi AI tidak dapat dijangkau.")
			telemetry.Status = "unavailable"
			services[4] = svc
			return
		}
		defer resp.Body.Close()
		var bodyObj map[string]any
		rawBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		_ = json.Unmarshal(rawBody, &bodyObj)

		if resp.StatusCode == http.StatusOK {
			svc.Status = "operational"
			svc.StatusLabel = statusLabelID("operational")
			svc.LastSuccessAt = ptrTime(now)
			telemetry.Available = true
			telemetry.Status = "operational"
		} else {
			svc.Status = "degraded"
			svc.StatusLabel = statusLabelID("degraded")
			svc.ErrorSummary = ptrStr("Model AI belum siap atau sedang dimuat ulang.")
			telemetry.Status = "degraded"
		}
		services[4] = svc
	}()

	// 6. Background Worker
	go func() {
		defer wg.Done()
		svc := integrationHealthService{
			Key:              "background_worker",
			Name:             "Pekerja Pemrosesan Latar",
			Purpose:          "Eksekusi klasifikasi otomatis, evaluasi jatuh tempo SLA, dan sinkronisasi antrean",
			Status:           "unknown",
			StatusLabel:      statusLabelID("unknown"),
			LastCheckedAt:    now,
			TechnicalService: "Go Asynchronous Queue Worker",
		}
		if w.redis == nil {
			svc.ErrorSummary = ptrStr("Telemetri pekerja latar tidak tersedia karena koneksi antrean mati.")
			services[5] = svc
			return
		}
		cctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		started := time.Now()
		rawHB, err := w.redis.Get(cctx, "laksa:worker:heartbeat").Result()
		lat := time.Since(started).Milliseconds()
		svc.LatencyMs = &lat
		if err != nil {
			svc.Status = "unavailable"
			svc.StatusLabel = statusLabelID("unavailable")
			svc.ErrorSummary = ptrStr("Detak jantung pekerja latar tidak terdeteksi dalam 45 detik terakhir.")
			services[5] = svc
			return
		}
		hbTime, parseErr := time.Parse(time.RFC3339, strings.TrimSpace(rawHB))
		if parseErr != nil {
			svc.Status = "unknown"
			svc.StatusLabel = statusLabelID("unknown")
			svc.ErrorSummary = ptrStr("Format telemetri pekerja latar tidak valid.")
			services[5] = svc
			return
		}
		svc.LastSuccessAt = &hbTime
		age := now.Sub(hbTime)
		if age <= 30*time.Second {
			svc.Status = "operational"
			svc.StatusLabel = statusLabelID("operational")
		} else if age <= 120*time.Second {
			svc.Status = "stale"
			svc.StatusLabel = statusLabelID("stale")
			svc.ErrorSummary = ptrStr(fmt.Sprintf("Telemetri pekerja latar terlambat %d detik.", int(age.Seconds())))
		} else {
			svc.Status = "unavailable"
			svc.StatusLabel = statusLabelID("unavailable")
			svc.ErrorSummary = ptrStr("Pekerja latar tidak melaporkan status terbaru.")
		}
		svc.Details = map[string]any{"lastHeartbeatSecondsAgo": int(age.Seconds())}
		services[5] = svc
	}()

	// 7. Evidence Storage (Garage S3)
	go func() {
		defer wg.Done()
		svc := integrationHealthService{
			Key:              "evidence_storage",
			Name:             "Penyimpanan Bukti & Lampiran",
			Purpose:          "Penyimpanan objek terverifikasi untuk foto pengaduan, RFI, tindak lanjut, dan avatar",
			Status:           "unknown",
			StatusLabel:      statusLabelID("unknown"),
			LastCheckedAt:    now,
			TechnicalService: "Garage S3-Compatible Object Storage",
		}
		if w.photos == nil || w.photos.client == nil {
			svc.ErrorSummary = ptrStr("Penyimpanan lampiran belum dikonfigurasi.")
			services[6] = svc
			return
		}
		cctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		started := time.Now()
		exists, err := w.photos.client.BucketExists(cctx, w.photos.bucket)
		lat := time.Since(started).Milliseconds()
		svc.LatencyMs = &lat
		if err != nil {
			svc.Status = "unavailable"
			svc.StatusLabel = statusLabelID("unavailable")
			svc.ErrorSummary = ptrStr("Layanan penyimpanan lampiran gagal dijangkau.")
		} else if !exists {
			svc.Status = "degraded"
			svc.StatusLabel = statusLabelID("degraded")
			svc.ErrorSummary = ptrStr("Bucket penyimpanan utama belum tersedia.")
		} else {
			svc.Status = "operational"
			svc.StatusLabel = statusLabelID("operational")
			svc.LastSuccessAt = ptrTime(now)
			svc.Details = map[string]any{"bucket": w.photos.bucket}
		}
		services[6] = svc
	}()

	wg.Wait()
	return services, telemetry
}

func (w *workflow) adminIntegrationsHealthHandler(rw http.ResponseWriter, r *http.Request) {
	services, telemetry := w.collectIntegrationHealth(r.Context())
	overall := "operational"
	for _, s := range services {
		if s.Status == "unavailable" {
			overall = "degraded"
			break
		}
		if s.Status == "degraded" || s.Status == "stale" || s.Status == "unknown" {
			overall = "degraded"
		}
	}
	writeJSON(rw, http.StatusOK, map[string]any{
		"checkedAt":          time.Now().UTC(),
		"overallStatus":      overall,
		"overallStatusLabel": statusLabelID(overall),
		"services":           services,
		"inferenceTelemetry": telemetry,
	})
}
