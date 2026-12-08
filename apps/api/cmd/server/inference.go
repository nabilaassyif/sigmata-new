package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strings"
	"time"
)

type inferenceClient struct {
	baseURL string
	http    *http.Client
}

type inferenceAmendmentPayload struct {
	FieldKey       string  `json:"fieldKey"`
	Value          string  `json:"value"`
	SequenceNumber int     `json:"sequenceNumber,omitempty"`
	AcceptedAt     *string `json:"acceptedAt,omitempty"`
}

type inferenceRequest struct {
	RequestID          string                      `json:"requestId,omitempty"`
	ComplaintID        string                      `json:"complaintId"`
	MunicipalityID     string                      `json:"municipalityId"`
	ContextVersion     int                         `json:"contextVersion,omitempty"`
	TriggerType        string                      `json:"triggerType,omitempty"`
	Title              *string                     `json:"title,omitempty"`
	Description        string                      `json:"description"`
	AcceptedAmendments []inferenceAmendmentPayload `json:"acceptedAmendments,omitempty"`
	MunicipalityCode   *string                     `json:"municipalityCode,omitempty"`
	TaxonomyHints      map[string][]string         `json:"taxonomyHints,omitempty"`
	GeospatialContext  map[string]any              `json:"geospatialContext,omitempty"`
}

type inferenceCandidate struct {
	Label      string  `json:"label"`
	Confidence float64 `json:"confidence"`
}

type inferenceAlternatives struct {
	Categories []inferenceCandidate `json:"categories"`
	Agencies   []inferenceCandidate `json:"agencies"`
}

type inferenceResolutionRisk struct {
	ProbabilityGt7d                float64 `json:"probabilityGt7d"`
	PredictedExceeds7d             bool    `json:"predictedExceeds7d"`
	Label                          string  `json:"label"`
	Target                         string  `json:"target"`
	StatutoryComplianceIndependent bool    `json:"statutoryComplianceIndependent"`
}

type inferenceError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

type inferenceResponse struct {
	RequestID              string                   `json:"requestId"`
	ComplaintID            string                   `json:"complaintId"`
	ContextVersion         int                      `json:"contextVersion"`
	PredictedCategoryID    *string                  `json:"predictedCategoryId"`
	PredictedAgencyID      *string                  `json:"predictedAgencyId"`
	PredictedCategoryLabel *string                  `json:"predictedCategoryLabel"`
	PredictedAgencyLabel   *string                  `json:"predictedAgencyLabel"`
	Confidence             *float64                 `json:"confidence"`
	CategoryConfidence     *float64                 `json:"categoryConfidence,omitempty"`
	AgencyConfidence       *float64                 `json:"agencyConfidence,omitempty"`
	ResolutionRisk         *inferenceResolutionRisk `json:"resolutionRisk,omitempty"`
	Alternatives           *inferenceAlternatives   `json:"alternatives,omitempty"`
	ModelVersion           *string                  `json:"modelVersion"`
	InferenceLatencyMs     *float64                 `json:"inferenceLatencyMs"`
	RequiresHumanReview    bool                     `json:"requiresHumanReview"`
	FallbackUsed           bool                     `json:"fallbackUsed"`
	ExecutionStatus        string                   `json:"executionStatus,omitempty"`
	Error                  *inferenceError          `json:"error,omitempty"`
	DecisionReason         string                   `json:"decisionReason"`
}

func newInferenceClient(url string) *inferenceClient {
	return &inferenceClient{baseURL: strings.TrimRight(url, "/"), http: &http.Client{Timeout: 120 * time.Second}}
}

func (c *inferenceClient) similarity(ctx context.Context, query string, candidates []string) ([]float64, error) {
	if c == nil || c.baseURL == "" {
		return nil, errors.New("similarity unavailable")
	}
	body, err := json.Marshal(map[string]any{"query": query, "candidates": candidates})
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, 35*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/v1/inference/similarity", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, errors.New("similarity unavailable")
	}
	var result struct {
		Scores []float64 `json:"scores"`
		Method string    `json:"method"`
	}
	if err = json.NewDecoder(io.LimitReader(resp.Body, 16384)).Decode(&result); err != nil {
		return nil, err
	}
	if result.Method != "grace_encoder_cosine" || len(result.Scores) != len(candidates) {
		return nil, errors.New("invalid similarity response")
	}
	for _, score := range result.Scores {
		if math.IsNaN(score) || math.IsInf(score, 0) || score < -1 || score > 1 {
			return nil, errors.New("invalid similarity score")
		}
	}
	return result.Scores, nil
}

func (c *inferenceClient) predict(ctx context.Context, input inferenceRequest) (inferenceResponse, error) {
	var result inferenceResponse
	if c.baseURL == "" {
		return result, errors.New("inference URL is not configured")
	}
	body, err := json.Marshal(input)
	if err != nil {
		return result, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/v1/inference/predict", bytes.NewReader(body))
	if err != nil {
		return result, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return result, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		_ = json.NewDecoder(io.LimitReader(resp.Body, 16384)).Decode(&result)
		if result.Error != nil {
			return result, fmt.Errorf("inference error (%s): %s", result.Error.Code, result.Error.Message)
		}
		return result, fmt.Errorf("inference returned status %d", resp.StatusCode)
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 65536)).Decode(&result); err != nil {
		return result, err
	}
	if result.ComplaintID != input.ComplaintID {
		return inferenceResponse{}, errors.New("inference complaint ID mismatch")
	}
	if !result.RequiresHumanReview {
		return inferenceResponse{}, errors.New("inference response omitted required review")
	}
	return result, nil
}

func (b *bff) predictPreview(w http.ResponseWriter, r *http.Request) {
	if b.inference == nil {
		http.Error(w, "inference unavailable", http.StatusServiceUnavailable)
		return
	}
	var input inferenceRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}
	input.TriggerType = "preview"
	result, err := b.inference.predict(r.Context(), input)
	if err != nil {
		http.Error(w, "inference unavailable", http.StatusBadGateway)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(result)
}
