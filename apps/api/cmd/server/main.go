package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/redis/go-redis/v9"
)

func newHandler(v verifier, backends ...*bff) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if len(backends) == 0 || backends[0] == nil || backends[0].workflow == nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"status":"not_ready"}`))
			return
		}
		workflow := backends[0].workflow
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		var schemaReady bool
		if workflow.db.Ping(ctx) != nil || workflow.redis.Ping(ctx).Err() != nil || workflow.db.QueryRow(ctx, "SELECT to_regclass('laksacomplaints') IS NOT NULL").Scan(&schemaReady) != nil || !schemaReady {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"status":"not_ready"}`))
			return
		}
		_, _ = w.Write([]byte(`{"status":"ready"}`))
	})
	if len(backends) > 0 && backends[0] != nil {
		backend := backends[0]
		mux.HandleFunc("GET /api/auth/{app}/login", backend.start)
		mux.HandleFunc("GET /api/auth/{app}/callback", backend.callback)
		mux.Handle("GET /api/auth/{app}/session", backend.authenticateSession(http.HandlerFunc(backend.current)))
		mux.HandleFunc("POST /api/auth/{app}/logout", backend.logout)
		mux.Handle("POST /api/{app}/inference/predict", backend.authenticateSession(requireRoles(http.HandlerFunc(backend.predictPreview), "operator", "opdStaff", "sectionHead", "admin")))
		if backend.workflow != nil {
			w := backend.workflow
			register := func(method, path, app string, handler http.Handler) {
				mux.Handle(method+" /api/"+app+path, http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
					r.SetPathValue("app", app)
					backend.authenticateSession(handler).ServeHTTP(rw, r)
				}))
			}
			for _, app := range []string{"citizen", "internal"} {
				register("GET", "/complaints/{id}", app, http.HandlerFunc(w.getComplaint))
				register("GET", "/complaints/{id}/photo", app, http.HandlerFunc(w.getPhoto))
			}
			register("POST", "/complaints", "citizen", http.HandlerFunc(w.createComplaint))
			register("GET", "/complaints", "citizen", http.HandlerFunc(w.listMyComplaints))
			register("GET", "/feed", "citizen", http.HandlerFunc(w.listPublicFeed))
			register("POST", "/complaints/{id}/upvote", "citizen", http.HandlerFunc(w.toggleUpvote))
			register("POST", "/complaints/{id}/corroborate", "citizen", http.HandlerFunc(w.corroborateComplaint))
			register("GET", "/complaints/{id}/sla", "citizen", http.HandlerFunc(w.getComplaintSLAHandler))
			register("POST", "/complaints/{id}/sla/citizen-response", "citizen", http.HandlerFunc(w.postSLAEventHandler))
			register("GET", "/profile", "citizen", http.HandlerFunc(w.getCitizenProfile))
			register("POST", "/profile", "citizen", http.HandlerFunc(w.upsertCitizenProfile))
			register("PUT", "/profile", "citizen", http.HandlerFunc(w.upsertCitizenProfile))
			register("POST", "/profile/avatar", "citizen", http.HandlerFunc(w.uploadCitizenAvatar))
			register("GET", "/profile/avatar", "citizen", http.HandlerFunc(w.getCitizenAvatar))
			register("GET", "/complaints", "internal", requireRoles(http.HandlerFunc(w.listPendingReview), "operator", "sectionHead", "admin"))
			register("GET", "/organizations", "internal", requireRoles(http.HandlerFunc(w.getInternalOrganizations), "operator", "opdStaff", "sectionHead", "admin"))
			register("GET", "/profile", "internal", requireRoles(http.HandlerFunc(w.getOperatorProfile), "operator", "opdStaff", "sectionHead", "admin"))
			register("POST", "/profile", "internal", requireRoles(http.HandlerFunc(w.upsertOperatorProfile), "operator", "opdStaff", "sectionHead", "admin"))
			register("PUT", "/profile", "internal", requireRoles(http.HandlerFunc(w.upsertOperatorProfile), "operator", "opdStaff", "sectionHead", "admin"))
			register("PATCH", "/profile/availability", "internal", requireRoles(http.HandlerFunc(w.updateOperatorAvailability), "operator", "opdStaff", "sectionHead", "admin"))
			register("POST", "/profile/avatar", "internal", requireRoles(http.HandlerFunc(w.uploadOperatorAvatar), "operator", "opdStaff", "sectionHead", "admin"))
			register("GET", "/profile/avatar", "internal", requireRoles(http.HandlerFunc(w.getOperatorAvatar), "operator", "opdStaff", "sectionHead", "admin"))
			register("GET", "/complaints/{id}/sla", "internal", requireRoles(http.HandlerFunc(w.getComplaintSLAHandler), "operator", "opdStaff", "sectionHead", "admin"))
			register("POST", "/complaints/{id}/sla/events", "internal", requireRoles(http.HandlerFunc(w.postSLAEventHandler), "operator", "opdStaff", "sectionHead", "admin"))
			register("GET", "/sla/policies", "internal", requireRoles(http.HandlerFunc(w.listSLAPoliciesHandler), "operator", "opdStaff", "sectionHead", "admin"))
			register("POST", "/complaints/{id}/decision", "internal", requireRoles(http.HandlerFunc(w.decideComplaint), "operator"))
			register("GET", "/routing/catalog", "internal", requireRoles(http.HandlerFunc(w.getCatalog), "operator", "opdStaff", "sectionHead", "admin"))
			register("POST", "/routing/catalog", "internal", requireRoles(http.HandlerFunc(w.updateCatalog), "admin"))
			register("GET", "/analytics/kpi", "internal", requireRoles(http.HandlerFunc(w.getKPIAnalyticsHandler), "operator", "opdStaff", "sectionHead", "admin"))
			register("GET", "/operators", "internal", requireRoles(http.HandlerFunc(w.listAvailableOperatorsHandler), "operator", "sectionHead"))
			register("GET", "/admin/staff", "internal", requireRoles(http.HandlerFunc(w.adminListStaffHandler), "admin"))
			register("POST", "/admin/staff", "internal", requireRoles(http.HandlerFunc(w.adminCreateStaffHandler), "admin"))
			register("PUT", "/admin/staff/{userId}", "internal", requireRoles(http.HandlerFunc(w.adminUpdateStaffHandler), "admin"))
			register("DELETE", "/admin/staff/{userId}", "internal", requireRoles(http.HandlerFunc(w.adminDeleteStaffHandler), "admin"))
			register("GET", "/admin/catalog", "internal", requireRoles(http.HandlerFunc(w.adminGetCatalogHandler), "admin"))
			register("POST", "/admin/catalog/categories", "internal", requireRoles(http.HandlerFunc(w.adminCreateCategoryHandler), "admin"))
			register("PUT", "/admin/catalog/categories", "internal", requireRoles(http.HandlerFunc(w.adminUpdateCategoryHandler), "admin"))
			register("DELETE", "/admin/catalog/categories", "internal", requireRoles(http.HandlerFunc(w.adminDeleteCategoryHandler), "admin"))
			register("POST", "/admin/catalog/agencies", "internal", requireRoles(http.HandlerFunc(w.adminCreateAgencyHandler), "admin"))
			register("PUT", "/admin/catalog/agencies/{id}", "internal", requireRoles(http.HandlerFunc(w.adminUpdateAgencyHandler), "admin"))
			register("DELETE", "/admin/catalog/agencies/{id}", "internal", requireRoles(http.HandlerFunc(w.adminDeleteAgencyHandler), "admin"))

			// Extended Administrator (ADM-01 .. ADM-10) routes
			register("GET", "/admin/dashboard", "internal", requireRoles(http.HandlerFunc(w.adminDashboardHandler), "admin"))
			register("POST", "/admin/staff/{userId}/reset-password", "internal", requireRoles(http.HandlerFunc(w.adminResetStaffPasswordHandler), "admin"))
			register("GET", "/admin/roles", "internal", requireRoles(http.HandlerFunc(w.adminRolesHandler), "admin"))
			register("GET", "/admin/municipalities", "internal", requireRoles(http.HandlerFunc(w.adminListMunicipalitiesHandler), "admin"))
			register("POST", "/admin/municipalities", "internal", requireRoles(http.HandlerFunc(w.adminCreateMunicipalityHandler), "admin"))
			register("GET", "/admin/municipalities/{code}", "internal", requireRoles(http.HandlerFunc(w.adminGetMunicipalityDetailHandler), "admin"))
			register("PUT", "/admin/municipalities/{code}", "internal", requireRoles(http.HandlerFunc(w.adminUpdateMunicipalityHandler), "admin"))
			register("GET", "/admin/municipalities/{code}/dependencies", "internal", requireRoles(http.HandlerFunc(w.adminMunicipalityDependenciesHandler), "admin"))
			register("POST", "/admin/municipalities/{code}/deactivate", "internal", requireRoles(http.HandlerFunc(w.adminDeactivateMunicipalityHandler), "admin"))
			register("GET", "/admin/organizations", "internal", requireRoles(http.HandlerFunc(w.adminListOrganizationsHandler), "admin"))
			register("POST", "/admin/organizations", "internal", requireRoles(http.HandlerFunc(w.adminCreateOrganizationHandler), "admin"))
			register("GET", "/admin/organizations/{id}", "internal", requireRoles(http.HandlerFunc(w.adminGetOrganizationDetailHandler), "admin"))
			register("PUT", "/admin/organizations/{id}", "internal", requireRoles(http.HandlerFunc(w.adminUpdateOrganizationHandler), "admin"))
			register("GET", "/admin/organizations/{id}/dependencies", "internal", requireRoles(http.HandlerFunc(w.adminOrganizationDependenciesHandler), "admin"))
			register("POST", "/admin/organizations/{id}/deactivate", "internal", requireRoles(http.HandlerFunc(w.adminDeactivateOrganizationHandler), "admin"))
			register("POST", "/admin/organizations/{id}/departments", "internal", requireRoles(http.HandlerFunc(w.adminCreateDepartmentHandler), "admin"))
			register("POST", "/admin/organizations/{id}/staff", "internal", requireRoles(http.HandlerFunc(w.adminAssociateOrgStaffHandler), "admin"))
			register("GET", "/admin/categories", "internal", requireRoles(http.HandlerFunc(w.adminListCategoriesHandler), "admin"))
			register("POST", "/admin/categories", "internal", requireRoles(http.HandlerFunc(w.adminUpsertCategoryRichHandler), "admin"))
			register("PUT", "/admin/categories", "internal", requireRoles(http.HandlerFunc(w.adminUpsertCategoryRichHandler), "admin"))
			register("GET", "/admin/routing-mappings", "internal", requireRoles(http.HandlerFunc(w.adminListRoutingMappingsHandler), "admin"))
			register("POST", "/admin/routing-mappings", "internal", requireRoles(http.HandlerFunc(w.adminCreateRoutingMappingHandler), "admin"))
			register("PUT", "/admin/routing-mappings/{id}", "internal", requireRoles(http.HandlerFunc(w.adminUpdateRoutingMappingHandler), "admin"))
			register("DELETE", "/admin/routing-mappings/{id}", "internal", requireRoles(http.HandlerFunc(w.adminDeleteRoutingMappingHandler), "admin"))
			register("GET", "/admin/routing/validate", "internal", requireRoles(http.HandlerFunc(w.adminValidateRoutingHandler), "admin"))
			register("GET", "/admin/sla/policies", "internal", requireRoles(http.HandlerFunc(w.adminListSLAPoliciesHandler), "admin"))
			register("POST", "/admin/sla/policies", "internal", requireRoles(http.HandlerFunc(w.adminCreateSLAPolicyHandler), "admin"))
			register("POST", "/admin/sla/policies/{policyId}/versions", "internal", requireRoles(http.HandlerFunc(w.adminCloneSLAPolicyVersionHandler), "admin"))
			register("PUT", "/admin/sla/versions/{versionId}", "internal", requireRoles(http.HandlerFunc(w.adminUpdateSLADraftVersionHandler), "admin"))
			register("POST", "/admin/sla/versions/{versionId}/publish", "internal", requireRoles(http.HandlerFunc(w.adminPublishSLAPolicyVersionHandler), "admin"))
			register("POST", "/admin/sla/versions/{versionId}/archive", "internal", requireRoles(http.HandlerFunc(w.adminArchiveSLAPolicyVersionHandler), "admin"))
			register("POST", "/admin/sla/preview", "internal", requireRoles(http.HandlerFunc(w.adminPreviewSLAPolicyHandler), "admin"))
			register("GET", "/admin/calendars", "internal", requireRoles(http.HandlerFunc(w.adminListCalendarsHandler), "admin"))
			register("PUT", "/admin/calendars/{calendarId}", "internal", requireRoles(http.HandlerFunc(w.adminUpdateCalendarHandler), "admin"))
			register("POST", "/admin/calendars/{calendarId}/exceptions", "internal", requireRoles(http.HandlerFunc(w.adminAddCalendarExceptionHandler), "admin"))
			register("DELETE", "/admin/calendars/{calendarId}/exceptions/{exceptionId}", "internal", requireRoles(http.HandlerFunc(w.adminDeleteCalendarExceptionHandler), "admin"))
			register("POST", "/admin/calendars/{calendarId}/import-preview", "internal", requireRoles(http.HandlerFunc(w.adminImportCalendarPreviewHandler), "admin"))
			register("POST", "/admin/calendars/{calendarId}/import", "internal", requireRoles(http.HandlerFunc(w.adminImportCalendarCommitHandler), "admin"))
			register("GET", "/admin/audit-logs", "internal", requireRoles(http.HandlerFunc(w.adminListAuditLogsHandler), "admin"))
			register("GET", "/admin/integrations/health", "internal", requireRoles(http.HandlerFunc(w.adminIntegrationsHealthHandler), "admin"))

			// v1 Immutable Complaint Lifecycle, Drafts, RFI & Reclassification Endpoints
			registerV1 := func(method, path string, handler func(http.ResponseWriter, *http.Request)) {
				mux.Handle(method+" /api/v1"+path, backend.authenticateAnySession(http.HandlerFunc(handler)))
			}
			// Draft collection routes
			registerV1("POST", "/complaints/drafts", w.createDraftHandler)
			registerV1("GET", "/complaints/drafts", w.listDraftsHandler)
			// Nested /api/v1/complaints/* routes dispatched cleanly to avoid Go ServeMux literal/wildcard intersection (/complaints/drafts/{draftId} vs /complaints/{complaintId}/sla)
			mux.Handle("/api/v1/complaints/", backend.authenticateAnySession(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
				trimmed := strings.TrimPrefix(r.URL.Path, "/api/v1/complaints/")
				parts := strings.Split(strings.Trim(trimmed, "/"), "/")
				if len(parts) == 0 || parts[0] == "" {
					http.NotFound(rw, r)
					return
				}
				if parts[0] == "drafts" {
					switch {
					case len(parts) == 2 && r.Method == http.MethodGet:
						r.SetPathValue("draftId", parts[1])
						w.getDraftHandler(rw, r)
					case len(parts) == 2 && r.Method == http.MethodPatch:
						r.SetPathValue("draftId", parts[1])
						w.patchDraftHandler(rw, r)
					case len(parts) == 2 && r.Method == http.MethodDelete:
						r.SetPathValue("draftId", parts[1])
						w.deleteDraftHandler(rw, r)
					case len(parts) == 3 && parts[2] == "attachments" && r.Method == http.MethodPost:
						r.SetPathValue("draftId", parts[1])
						w.uploadDraftAttachmentHandler(rw, r)
					case len(parts) == 3 && parts[2] == "submit" && r.Method == http.MethodPost:
						r.SetPathValue("draftId", parts[1])
						w.submitDraftHandler(rw, r)
					case len(parts) == 4 && parts[2] == "attachments" && r.Method == http.MethodGet:
						r.SetPathValue("draftId", parts[1])
						r.SetPathValue("attachmentId", parts[3])
						w.getDraftAttachmentHandler(rw, r)
					case len(parts) == 4 && parts[2] == "attachments" && r.Method == http.MethodDelete:
						r.SetPathValue("draftId", parts[1])
						r.SetPathValue("attachmentId", parts[3])
						w.deleteDraftAttachmentHandler(rw, r)
					default:
						http.NotFound(rw, r)
					}
					return
				}
				complaintID := parts[0]
				r.SetPathValue("complaintId", complaintID)
				if len(parts) < 2 {
					http.NotFound(rw, r)
					return
				}
				switch parts[1] {
				case "related-complaints":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.listRelatedComplaintsHandler(rw, r)
						return
					}
					if len(parts) == 2 && (r.Method == http.MethodPost || r.Method == http.MethodDelete) {
						w.changeRelatedComplaintHandler(rw, r)
						return
					}
				case "dismissed-related":
					if len(parts) == 2 && (r.Method == http.MethodGet || r.Method == http.MethodPost || r.Method == http.MethodDelete) {
						w.dismissedRelatedHandler(rw, r)
						return
					}
				case "related-group":
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.confirmRelatedGroupHandler(rw, r)
						return
					}
				case "case-timeline":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.caseTimelineHandler(rw, r)
						return
					}
				case "image-description":
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.imageDescriptionHandler(rw, r)
						return
					}
				case "featherless-review":
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.featherlessReviewHandler(rw, r)
						return
					}
				case "reviewed-chat":
					if len(parts) == 2 && (r.Method == http.MethodPost || r.Method == http.MethodDelete) {
						w.reviewChatContextHandler(rw, r)
						return
					}
				case "sla":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.getComplaintSLAHandler(rw, r)
						return
					}
				case "rfis":
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.createRFIHandler(rw, r)
						return
					}
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.listComplaintRFIsHandler(rw, r)
						return
					}
				case "reclassifications":
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.triggerReclassificationHandler(rw, r)
						return
					}
				case "predictions":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.listPredictionsHandler(rw, r)
						return
					}
				case "classification-history":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.listClassificationHistoryHandler(rw, r)
						return
					}
				case "classification-decisions":
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.decideClassificationHandler(rw, r)
						return
					}
				case "original":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.getOriginalComplaintHandler(rw, r)
						return
					}
				case "effective":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.getEffectiveComplaintHandler(rw, r)
						return
					}
				case "timeline":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.getComplaintTimelineHandler(rw, r)
						return
					}
				case "evidence":
					if len(parts) == 3 && r.Method == http.MethodGet {
						r.SetPathValue("evidenceId", parts[2])
						w.getComplaintEvidenceHandler(rw, r)
						return
					}
				case "verify":
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.verifyComplaintHandler(rw, r)
						return
					}
				case "assignments":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.listAssignmentsHandler(rw, r)
						return
					}
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.assignOPDHandler(rw, r)
						return
					}
					if len(parts) == 4 && parts[3] == "accept" && r.Method == http.MethodPost {
						r.SetPathValue("assignmentId", parts[2])
						w.acceptAssignmentHandler(rw, r)
						return
					}
					if len(parts) == 4 && parts[3] == "return" && r.Method == http.MethodPost {
						r.SetPathValue("assignmentId", parts[2])
						w.returnAssignmentHandler(rw, r)
						return
					}
				case "operator-assignment":
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.reassignOperatorHandler(rw, r)
						return
					}
				case "resolution":
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.submitResolutionHandler(rw, r)
						return
					}
					if len(parts) == 3 && parts[2] == "evidence" && r.Method == http.MethodPost {
						w.uploadResolutionEvidenceHandler(rw, r)
						return
					}
					if len(parts) == 3 && parts[2] == "verify" && r.Method == http.MethodPost {
						w.verifyResolutionHandler(rw, r)
						return
					}
				case "messages":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.listMessagesHandler(rw, r)
						return
					}
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.postMessageHandler(rw, r)
						return
					}
					if len(parts) == 3 && parts[2] == "attachments" && r.Method == http.MethodPost {
						w.uploadMessageAttachmentHandler(rw, r)
						return
					}
					if len(parts) == 4 && parts[2] == "attachments" && r.Method == http.MethodGet {
						r.SetPathValue("attachmentId", parts[3])
						w.getMessageAttachmentHandler(rw, r)
						return
					}
					if len(parts) == 3 && parts[2] == "receipts" && r.Method == http.MethodPost {
						w.updateMessageReceiptHandler(rw, r)
						return
					}
					if len(parts) == 4 && parts[3] == "redact" && r.Method == http.MethodPost {
						r.SetPathValue("messageId", parts[2])
						w.redactMessageHandler(rw, r)
						return
					}
				case "ws":
					if len(parts) == 2 && r.Method == http.MethodGet {
						backend.complaintWSHandler(rw, r)
						return
					}
				case "feedback":
					if len(parts) == 2 && r.Method == http.MethodGet {
						w.getComplaintFeedbackHandler(rw, r)
						return
					}
					if len(parts) == 2 && r.Method == http.MethodPost {
						w.submitComplaintFeedbackHandler(rw, r)
						return
					}
					if len(parts) == 3 && parts[2] == "eligibility" && r.Method == http.MethodGet {
						w.getFeedbackEligibilityHandler(rw, r)
						return
					}
				}
				http.NotFound(rw, r)
			})))

			// RFI item-level routes (separate prefix, zero mux conflict)
			registerV1("GET", "/rfis/{rfiId}", w.getRFIHandler)
			registerV1("PUT", "/rfis/{rfiId}/response-draft", w.saveRFIResponseDraftHandler)
			registerV1("POST", "/rfis/{rfiId}/attachments", w.uploadRFIAttachmentHandler)
			registerV1("POST", "/rfis/{rfiId}/responses", w.submitRFIResponseHandler)
			registerV1("POST", "/rfis/{rfiId}/review", w.reviewRFIHandler)
			registerV1("POST", "/rfis/{rfiId}/cancel", w.cancelRFIHandler)
			registerV1("GET", "/internal/complaints", requireRoles(http.HandlerFunc(w.listInternalQueueHandler), "operator", "sectionHead", "opdStaff").ServeHTTP)
			registerV1("GET", "/internal/operator/dashboard", requireRoles(http.HandlerFunc(w.operatorDashboardHandler), "operator").ServeHTTP)
			registerV1("GET", "/conversations", w.listConversationsHandler)

			// Section Head (Kasi) tactical supervision, analytics, geospatial, and intervention endpoints
			registerKasi := func(method, path string, handler func(http.ResponseWriter, *http.Request)) {
				mux.Handle(method+" /api/v1/kasi"+path, backend.authenticateAnySession(requireRoles(http.HandlerFunc(handler), "sectionHead")))
			}
			registerKasi("GET", "/dashboard", w.kasiDashboardHandler)
			registerKasi("GET", "/complaints", w.kasiComplaintsHandler)
			registerKasi("GET", "/operators/performance", w.kasiOperatorPerformanceHandler)
			registerKasi("GET", "/opd/performance", w.kasiOpdPerformanceHandler)
			registerKasi("GET", "/sla/analytics", w.kasiSlaAnalyticsHandler)
			registerKasi("GET", "/workload", w.kasiWorkloadHandler)
			registerKasi("GET", "/complaints/{complaintId}/reassignment-options", w.kasiReassignmentOptionsHandler)
			registerKasi("POST", "/complaints/{complaintId}/reassign", w.kasiReassignOperatorHandler)
			registerKasi("GET", "/trends", w.kasiTrendsHandler)
			registerKasi("GET", "/geospatial", w.kasiGeospatialHandler)
			registerKasi("GET", "/viral", w.kasiViralHandler)
			registerKasi("GET", "/interventions", w.kasiInterventionsHandler)
			registerKasi("GET", "/feedback/overview", w.kasiFeedbackOverviewHandler)
			registerKasi("GET", "/feedback/trends", w.kasiFeedbackTrendsHandler)
			registerKasi("GET", "/feedback/opd", w.kasiFeedbackOpdHandler)
			registerKasi("GET", "/feedback/aspects", w.kasiFeedbackAspectsHandler)
			registerKasi("GET", "/feedback/excerpts", w.kasiFeedbackExcerptsHandler)
		}
	}
	return mux
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	startCtx, startCancel := startupContext()
	db, err := openDatabase(startCtx)
	startCancel()
	if err != nil {
		logger.Error("database unavailable", "error", err)
		os.Exit(1)
	}
	defer db.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	err = migrate(ctx, db)
	cancel()
	if err != nil {
		logger.Error("migration failed", "error", err)
		os.Exit(1)
	}
	logger.Info("migration complete")
	redisOpts, err := redisOptions()
	if err != nil {
		logger.Error("redis configuration invalid", "error", err)
		os.Exit(1)
	}
	redisClient := redis.NewClient(redisOpts)
	defer redisClient.Close()
	w, err := initWorkflow(context.Background(), db, redisClient)
	if err != nil {
		logger.Error("workflow configuration invalid", "error", err)
		os.Exit(1)
	}
	if os.Getenv("APP_MODE") == "worker" {
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer stop()
		w.runWorker(ctx, logger)
		return
	}
	v := verifier{issuer: os.Getenv("OIDC_ISSUER"), jwksURL: os.Getenv("OIDC_JWKS_URL"), audience: os.Getenv("OIDC_AUDIENCE"), client: &http.Client{Timeout: 5 * time.Second}}
	if v.issuer == "" || v.jwksURL == "" || v.audience == "" {
		logger.Error("OIDC_ISSUER, OIDC_JWKS_URL and OIDC_AUDIENCE are required")
		os.Exit(1)
	}
	citizenOrigin := envOr("CITIZEN_ORIGIN", "http://localhost:5173")
	internalOrigin := envOr("INTERNAL_ORIGIN", "http://localhost:5174")
	secureCookie := os.Getenv("SESSION_COOKIE_SECURE") != "false"
	if !secureCookie && (citizenOrigin != "http://localhost:5173" || internalOrigin != "http://localhost:5174") {
		logger.Error("insecure cookies are allowed only for local development")
		os.Exit(1)
	}
	tokenURL := os.Getenv("OIDC_TOKEN_URL")
	if tokenURL == "" {
		logger.Error("OIDC_TOKEN_URL is required")
		os.Exit(1)
	}
	internalIssuer := envOr("OIDC_INTERNAL_ISSUER", v.issuer)
	internalJWKSURL := envOr("OIDC_INTERNAL_JWKS_URL", v.jwksURL)
	internalTokenURL := envOr("OIDC_INTERNAL_TOKEN_URL", tokenURL)
	internalVerifier := verifier{
		issuer:   internalIssuer,
		jwksURL:  internalJWKSURL,
		audience: v.audience,
		client:   &http.Client{Timeout: 5 * time.Second},
	}
	backend := &bff{
		verifier:     v,
		redis:        redisStore{client: redisClient},
		issuer:       v.issuer,
		tokenURL:     tokenURL,
		secureCookie: secureCookie,
		httpClient:   &http.Client{Timeout: 5 * time.Second},
		inference:    w.inference,
		workflow:     w,
		apps: map[string]bffApp{
			"citizen": {clientID: "citizenWeb", origin: citizenOrigin},
			"internal": {
				clientID: "internalWeb",
				origin:   internalOrigin,
				issuer:   internalIssuer,
				tokenURL: internalTokenURL,
				verifier: &internalVerifier,
			},
		},
	}
	server := &http.Server{Addr: ":8080", Handler: newHandler(v, backend), ReadHeaderTimeout: 5 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if w.wsHub != nil {
		w.wsHub.startSubscriber(ctx, logger)
	}
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			logger.Error("shutdown", "error", err)
		}
	}()
	logger.Info("starting api", "address", server.Addr)
	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		logger.Error("server failed", "error", err)
		os.Exit(1)
	}
}

func envOr(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}
