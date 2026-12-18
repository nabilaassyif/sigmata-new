package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestProtectDemoStaff(t *testing.T) {
	for _, tc := range []struct {
		identity string
		status   int
		allowed  bool
	}{
		{"DEMO.OPERATOR@sigmata.com", http.StatusOK, false},
		{"demo.sectionhead@sigmata.com", http.StatusOK, false},
		{"demo.opdstaff@sigmata.com", http.StatusOK, false},
		{"demo.admin@sigmata.com", http.StatusOK, false},
		{"other@sigmata.com", http.StatusOK, true},
		{"other@sigmata.com", http.StatusInternalServerError, false},
	} {
		t.Run(fmt.Sprintf("%s-%d", tc.identity, tc.status), func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.status)
				if tc.status == http.StatusOK {
					_, _ = fmt.Fprintf(w, `{"username":%q}`, tc.identity)
				}
			}))
			defer server.Close()
			client := &keycloakAdminClient{baseURL: server.URL, realm: "sigmata-internal", client: server.Client(), cachedToken: "token", expiresAt: time.Now().Add(time.Minute)}
			w := &workflow{kcAdmin: client}
			got := w.protectDemoStaff(httptest.NewRecorder(), httptest.NewRequest(http.MethodPatch, "/", nil), "user-id")
			if got != tc.allowed {
				t.Fatalf("allowed = %t, want %t", got, tc.allowed)
			}
		})
	}
}

func TestKeycloakAdminServiceAccountToken(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/realms/sigmata-internal/protocol/openid-connect/token" {
			t.Errorf("unexpected token endpoint: %s", r.URL.Path)
		}
		if err := r.ParseForm(); err != nil {
			t.Fatal(err)
		}
		if r.Form.Get("grant_type") != "client_credentials" || r.Form.Get("client_id") != "staff-manager" || r.Form.Get("client_secret") != "test-secret" {
			t.Error("incorrect service account token request")
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"access_token":"test-token","expires_in":60}`))
	}))
	defer server.Close()
	t.Setenv("KEYCLOAK_ADMIN_URL", server.URL)
	t.Setenv("KEYCLOAK_REALM", "sigmata-internal")
	t.Setenv("KEYCLOAK_ADMIN_CLIENT_ID", "staff-manager")
	t.Setenv("KEYCLOAK_ADMIN_CLIENT_SECRET", "test-secret")
	t.Setenv("KEYCLOAK_ADMIN_PASSWORD", "")
	client := newKeycloakAdminClientFromEnv()
	if client == nil {
		t.Fatal("service account configuration rejected")
	}
	token, err := client.getToken(context.Background(), false)
	if err != nil || token != "test-token" {
		t.Fatalf("token request failed: %v", err)
	}
}
