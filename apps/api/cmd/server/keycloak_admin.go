package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

type keycloakAdminClient struct {
	baseURL      string
	realm        string
	username     string
	password     string
	clientID     string
	clientSecret string
	client       *http.Client

	mu          sync.Mutex
	cachedToken string
	expiresAt   time.Time
}

type kcUser struct {
	ID            string   `json:"id,omitempty"`
	Username      string   `json:"username"`
	Email         string   `json:"email"`
	FirstName     string   `json:"firstName"`
	LastName      string   `json:"lastName"`
	Enabled       bool     `json:"enabled"`
	EmailVerified bool     `json:"emailVerified"`
	CreatedAtMs   int64    `json:"createdTimestamp,omitempty"`
	Roles         []string `json:"roles,omitempty"`
}

type kcRole struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type createKCUserInput struct {
	Email     string
	FirstName string
	LastName  string
	Password  string
	Role      string
	Enabled   bool
}

type updateKCUserInput struct {
	FirstName   *string
	LastName    *string
	Enabled     *bool
	Role        string
	NewPassword string
}

var errKCNotFound = errors.New("keycloak user not found")
var errKCConflict = errors.New("keycloak user already exists")

func newKeycloakAdminClientFromEnv() *keycloakAdminClient {
	baseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("KEYCLOAK_ADMIN_URL")), "/")
	realm := strings.TrimSpace(os.Getenv("KEYCLOAK_REALM"))
	if realm == "" {
		realm = "sigmata"
	}
	user := strings.TrimSpace(os.Getenv("KEYCLOAK_ADMIN"))
	if user == "" {
		user = "admin"
	}
	pass := os.Getenv("KEYCLOAK_ADMIN_PASSWORD")
	clientID := strings.TrimSpace(os.Getenv("KEYCLOAK_ADMIN_CLIENT_ID"))
	clientSecret := os.Getenv("KEYCLOAK_ADMIN_CLIENT_SECRET")
	if (clientID == "") != (clientSecret == "") {
		return nil
	}
	if baseURL == "" || (pass == "" && (clientID == "" || clientSecret == "")) {
		return nil
	}
	return &keycloakAdminClient{
		baseURL:      baseURL,
		realm:        realm,
		username:     user,
		password:     pass,
		clientID:     clientID,
		clientSecret: clientSecret,
		client:       &http.Client{Timeout: 10 * time.Second},
	}
}

func isValidStaffRole(role string) bool {
	return role == "operator" || role == "opdStaff" || role == "sectionHead" || role == "admin"
}

func (k *keycloakAdminClient) getToken(ctx context.Context, forceRefresh bool) (string, error) {
	k.mu.Lock()
	if !forceRefresh && k.cachedToken != "" && time.Now().Before(k.expiresAt) {
		tok := k.cachedToken
		k.mu.Unlock()
		return tok, nil
	}
	k.mu.Unlock()

	form := url.Values{
		"grant_type": {"password"},
		"client_id":  {"admin-cli"},
		"username":   {k.username},
		"password":   {k.password},
	}
	tokenRealm := "master"
	if k.clientID != "" && k.clientSecret != "" {
		tokenRealm = k.realm
		form = url.Values{"grant_type": {"client_credentials"}, "client_id": {k.clientID}, "client_secret": {k.clientSecret}}
	}
	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		k.baseURL+"/realms/"+url.PathEscape(tokenRealm)+"/protocol/openid-connect/token",
		strings.NewReader(form.Encode()),
	)
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := k.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return "", fmt.Errorf("keycloak admin auth failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var tokResp struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 64*1024)).Decode(&tokResp); err != nil || tokResp.AccessToken == "" {
		return "", errors.New("invalid keycloak admin token response")
	}
	ttl := time.Duration(tokResp.ExpiresIn) * time.Second
	if ttl > 15*time.Second {
		ttl -= 15 * time.Second
	} else {
		ttl = 10 * time.Second
	}

	k.mu.Lock()
	k.cachedToken = tokResp.AccessToken
	k.expiresAt = time.Now().Add(ttl)
	k.mu.Unlock()
	return tokResp.AccessToken, nil
}

func (k *keycloakAdminClient) doRequest(ctx context.Context, method, path string, payload any) (int, []byte, http.Header, error) {
	var bodyBytes []byte
	if payload != nil {
		var err error
		bodyBytes, err = json.Marshal(payload)
		if err != nil {
			return 0, nil, nil, err
		}
	}

	for attempt := 0; attempt < 2; attempt++ {
		tok, err := k.getToken(ctx, attempt > 0)
		if err != nil {
			return 0, nil, nil, err
		}
		var reader io.Reader
		if bodyBytes != nil {
			reader = bytes.NewReader(bodyBytes)
		}
		req, err := http.NewRequestWithContext(ctx, method, k.baseURL+path, reader)
		if err != nil {
			return 0, nil, nil, err
		}
		req.Header.Set("Authorization", "Bearer "+tok)
		if payload != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		resp, err := k.client.Do(req)
		if err != nil {
			return 0, nil, nil, err
		}
		respBody, readErr := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
		resp.Body.Close()
		if readErr != nil {
			return 0, nil, nil, readErr
		}
		if resp.StatusCode == http.StatusUnauthorized && attempt == 0 {
			continue
		}
		return resp.StatusCode, respBody, resp.Header, nil
	}
	return 0, nil, nil, errors.New("keycloak admin request exhausted retries")
}

func (k *keycloakAdminClient) getRealmRole(ctx context.Context, roleName string) (kcRole, error) {
	status, body, _, err := k.doRequest(ctx, http.MethodGet, fmt.Sprintf("/admin/realms/%s/roles/%s", k.realm, url.PathEscape(roleName)), nil)
	if err != nil {
		return kcRole{}, err
	}
	if status != http.StatusOK {
		return kcRole{}, fmt.Errorf("fetch role %s failed (%d)", roleName, status)
	}
	var role kcRole
	if err := json.Unmarshal(body, &role); err != nil {
		return kcRole{}, err
	}
	return role, nil
}

func (k *keycloakAdminClient) getUserRealmRoles(ctx context.Context, userID string) ([]kcRole, error) {
	status, body, _, err := k.doRequest(ctx, http.MethodGet, fmt.Sprintf("/admin/realms/%s/users/%s/role-mappings/realm", k.realm, url.PathEscape(userID)), nil)
	if err != nil {
		return nil, err
	}
	if status == http.StatusNotFound {
		return nil, errKCNotFound
	}
	if status != http.StatusOK {
		return nil, fmt.Errorf("fetch user roles failed (%d)", status)
	}
	var roles []kcRole
	if err := json.Unmarshal(body, &roles); err != nil {
		return nil, err
	}
	return roles, nil
}

func (k *keycloakAdminClient) listStaffUsers(ctx context.Context) ([]kcUser, error) {
	status, body, _, err := k.doRequest(ctx, http.MethodGet, fmt.Sprintf("/admin/realms/%s/users?max=500", k.realm), nil)
	if err != nil {
		return nil, err
	}
	if status != http.StatusOK {
		return nil, fmt.Errorf("list users failed (%d)", status)
	}
	var allUsers []kcUser
	if err := json.Unmarshal(body, &allUsers); err != nil {
		return nil, err
	}
	staff := make([]kcUser, 0, len(allUsers))
	for _, u := range allUsers {
		roles, err := k.getUserRealmRoles(ctx, u.ID)
		if err != nil {
			continue
		}
		var staffRoles []string
		for _, r := range roles {
			if isValidStaffRole(r.Name) {
				staffRoles = append(staffRoles, r.Name)
			}
		}
		if len(staffRoles) == 0 {
			continue
		}
		u.Roles = staffRoles
		staff = append(staff, u)
	}
	return staff, nil
}

func (k *keycloakAdminClient) createStaffUser(ctx context.Context, in createKCUserInput) (kcUser, error) {
	if !isValidStaffRole(in.Role) {
		return kcUser{}, errors.New("invalid staff role")
	}
	payload := map[string]any{
		"username":      in.Email,
		"email":         in.Email,
		"firstName":     in.FirstName,
		"lastName":      in.LastName,
		"enabled":       in.Enabled,
		"emailVerified": true,
		"credentials": []map[string]any{{
			"type":      "password",
			"value":     in.Password,
			"temporary": false,
		}},
	}
	status, body, headers, err := k.doRequest(ctx, http.MethodPost, fmt.Sprintf("/admin/realms/%s/users", k.realm), payload)
	if err != nil {
		return kcUser{}, err
	}
	if status == http.StatusConflict {
		return kcUser{}, errKCConflict
	}
	if status != http.StatusCreated {
		return kcUser{}, fmt.Errorf("create user failed (%d): %s", status, strings.TrimSpace(string(body)))
	}
	loc := headers.Get("Location")
	idx := strings.LastIndex(loc, "/")
	if idx < 0 || idx+1 >= len(loc) {
		return kcUser{}, errors.New("keycloak did not return user ID")
	}
	userID := loc[idx+1:]

	roleObj, err := k.getRealmRole(ctx, in.Role)
	if err != nil {
		return kcUser{}, err
	}
	roleStatus, _, _, err := k.doRequest(
		ctx,
		http.MethodPost,
		fmt.Sprintf("/admin/realms/%s/users/%s/role-mappings/realm", k.realm, url.PathEscape(userID)),
		[]kcRole{roleObj},
	)
	if err != nil || (roleStatus != http.StatusNoContent && roleStatus != http.StatusOK) {
		return kcUser{}, fmt.Errorf("assign role failed (%d)", roleStatus)
	}

	return kcUser{
		ID:            userID,
		Username:      in.Email,
		Email:         in.Email,
		FirstName:     in.FirstName,
		LastName:      in.LastName,
		Enabled:       in.Enabled,
		EmailVerified: true,
		Roles:         []string{in.Role},
	}, nil
}

func (k *keycloakAdminClient) updateStaffUser(ctx context.Context, userID string, in updateKCUserInput) (kcUser, error) {
	status, body, _, err := k.doRequest(ctx, http.MethodGet, fmt.Sprintf("/admin/realms/%s/users/%s", k.realm, url.PathEscape(userID)), nil)
	if err != nil {
		return kcUser{}, err
	}
	if status == http.StatusNotFound {
		return kcUser{}, errKCNotFound
	}
	if status != http.StatusOK {
		return kcUser{}, fmt.Errorf("fetch user failed (%d)", status)
	}
	var user kcUser
	if err := json.Unmarshal(body, &user); err != nil {
		return kcUser{}, err
	}
	if in.FirstName != nil {
		user.FirstName = strings.TrimSpace(*in.FirstName)
	}
	if in.LastName != nil {
		user.LastName = strings.TrimSpace(*in.LastName)
	}
	if in.Enabled != nil {
		user.Enabled = *in.Enabled
	}

	updPayload := map[string]any{
		"username":      user.Username,
		"email":         user.Email,
		"firstName":     user.FirstName,
		"lastName":      user.LastName,
		"enabled":       user.Enabled,
		"emailVerified": user.EmailVerified,
	}
	updStatus, updBody, _, err := k.doRequest(ctx, http.MethodPut, fmt.Sprintf("/admin/realms/%s/users/%s", k.realm, url.PathEscape(userID)), updPayload)
	if err != nil {
		return kcUser{}, err
	}
	if updStatus != http.StatusNoContent && updStatus != http.StatusOK {
		return kcUser{}, fmt.Errorf("update user failed (%d): %s", updStatus, strings.TrimSpace(string(updBody)))
	}

	if in.Role != "" {
		if !isValidStaffRole(in.Role) {
			return kcUser{}, errors.New("invalid staff role")
		}
		currentRoles, err := k.getUserRealmRoles(ctx, userID)
		if err != nil {
			return kcUser{}, err
		}
		var toRemove []kcRole
		hasTarget := false
		for _, r := range currentRoles {
			if r.Name == in.Role {
				hasTarget = true
			} else if isValidStaffRole(r.Name) {
				toRemove = append(toRemove, r)
			}
		}
		if len(toRemove) > 0 {
			delStatus, _, _, err := k.doRequest(ctx, http.MethodDelete, fmt.Sprintf("/admin/realms/%s/users/%s/role-mappings/realm", k.realm, url.PathEscape(userID)), toRemove)
			if err != nil || (delStatus != http.StatusNoContent && delStatus != http.StatusOK) {
				return kcUser{}, fmt.Errorf("remove old staff roles failed (%d)", delStatus)
			}
		}
		if !hasTarget {
			targetRole, err := k.getRealmRole(ctx, in.Role)
			if err != nil {
				return kcUser{}, err
			}
			addStatus, _, _, err := k.doRequest(ctx, http.MethodPost, fmt.Sprintf("/admin/realms/%s/users/%s/role-mappings/realm", k.realm, url.PathEscape(userID)), []kcRole{targetRole})
			if err != nil || (addStatus != http.StatusNoContent && addStatus != http.StatusOK) {
				return kcUser{}, fmt.Errorf("assign new staff role failed (%d)", addStatus)
			}
		}
	}

	if in.NewPassword != "" {
		if len(in.NewPassword) < 8 {
			return kcUser{}, errors.New("password must be at least 8 characters")
		}
		pwPayload := map[string]any{
			"type":      "password",
			"value":     in.NewPassword,
			"temporary": false,
		}
		pwStatus, _, _, err := k.doRequest(ctx, http.MethodPut, fmt.Sprintf("/admin/realms/%s/users/%s/reset-password", k.realm, url.PathEscape(userID)), pwPayload)
		if err != nil || (pwStatus != http.StatusNoContent && pwStatus != http.StatusOK) {
			return kcUser{}, fmt.Errorf("reset password failed (%d)", pwStatus)
		}
	}

	updatedRoles, _ := k.getUserRealmRoles(ctx, userID)
	for _, r := range updatedRoles {
		if isValidStaffRole(r.Name) {
			user.Roles = append(user.Roles, r.Name)
		}
	}
	return user, nil
}

func (k *keycloakAdminClient) resetUserPassword(ctx context.Context, userID, password string, temporary bool) error {
	if len(password) < 8 {
		return errors.New("password must be at least 8 characters")
	}
	pwPayload := map[string]any{
		"type":      "password",
		"value":     password,
		"temporary": temporary,
	}
	pwStatus, _, _, err := k.doRequest(ctx, http.MethodPut, fmt.Sprintf("/admin/realms/%s/users/%s/reset-password", k.realm, url.PathEscape(userID)), pwPayload)
	if pwStatus == http.StatusNotFound {
		return errKCNotFound
	}
	if err != nil || (pwStatus != http.StatusNoContent && pwStatus != http.StatusOK) {
		return fmt.Errorf("reset password failed (%d)", pwStatus)
	}
	return nil
}

func (k *keycloakAdminClient) deleteStaffUser(ctx context.Context, userID string) error {
	status, _, _, err := k.doRequest(ctx, http.MethodDelete, fmt.Sprintf("/admin/realms/%s/users/%s", k.realm, url.PathEscape(userID)), nil)
	if err != nil {
		return err
	}
	if status == http.StatusNotFound {
		return errKCNotFound
	}
	if status != http.StatusNoContent && status != http.StatusOK {
		return fmt.Errorf("delete user failed (%d)", status)
	}
	return nil
}
