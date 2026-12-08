from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
from time import perf_counter as perfCounter
from typing import Annotated, Literal, Protocol
from uuid import UUID, uuid4
from weakref import WeakKeyDictionary

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from app.context import serialize_effective_context


class AcceptedAmendmentInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    fieldKey: str = Field(min_length=1, max_length=64)
    value: str = Field(min_length=1, max_length=4000)
    sequenceNumber: int = Field(default=0, ge=0)
    acceptedAt: str | None = None


class GeospatialContextInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    latitude: float | None = None
    longitude: float | None = None
    district: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, max_length=200)


class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    requestId: str | None = Field(default=None, min_length=1, max_length=128)
    complaintId: UUID
    municipalityId: UUID
    contextVersion: int = Field(default=1, ge=1)
    triggerType: Literal[
        'initial_submission',
        'accepted_rfi_amendment',
        'manual_operator',
        'manual_opd',
        'jurisdiction_review',
        'preview',
    ] = 'initial_submission'
    title: str | None = Field(default=None, max_length=500)
    description: str = Field(min_length=1, max_length=10000, pattern=r'.*\S.*')
    acceptedAmendments: list[AcceptedAmendmentInput] = Field(default_factory=list, max_length=100)
    categoryHints: list[UUID] = Field(default_factory=list, max_length=100)
    taxonomyHints: dict[str, list[str]] | None = None
    municipalityCode: str | None = Field(default=None, max_length=64)
    geospatialContext: GeospatialContextInput | None = None


class SimilarityRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    query: Annotated[str, Field(min_length=1, max_length=4000)]
    candidates: list[Annotated[str, Field(min_length=1, max_length=4000)]] = Field(min_length=1, max_length=24)


class InferenceErrorInfo(BaseModel):
    code: str
    message: str


class CandidatePrediction(BaseModel):
    label: str
    confidence: float


class AlternativePredictions(BaseModel):
    categories: list[CandidatePrediction] = Field(default_factory=list)
    agencies: list[CandidatePrediction] = Field(default_factory=list)


class ResolutionRiskPrediction(BaseModel):
    probabilityGt7d: float
    predictedExceeds7d: bool
    label: str
    target: str = 'gt_7d_research_target'
    statutoryComplianceIndependent: bool = True


class PredictionResponse(BaseModel):
    requestId: str
    complaintId: UUID
    contextVersion: int = 1
    predictedCategoryId: UUID | None = None
    predictedAgencyId: UUID | None = None
    predictedCategoryLabel: str | None = None
    predictedAgencyLabel: str | None = None
    confidence: float | None = None
    categoryConfidence: float | None = None
    agencyConfidence: float | None = None
    resolutionRisk: ResolutionRiskPrediction | None = None
    alternatives: AlternativePredictions = Field(default_factory=AlternativePredictions)
    modelVersion: str | None = None
    inferenceLatencyMs: float | None = None
    requiresHumanReview: bool = True
    fallbackUsed: bool = False
    executionStatus: Literal['succeeded', 'failed', 'timeout', 'model_unavailable'] = 'succeeded'
    error: InferenceErrorInfo | None = None
    decisionReason: str = 'Model unavailable; human review required.'


class ModelAdapter(Protocol):
    def predict(self, request: PredictionRequest) -> PredictionResponse: ...


logger = logging.getLogger(__name__)
MAX_CONCURRENCY = max(1, int(os.getenv('INFERENCE_MAX_CONCURRENCY', '4')))
INFERENCE_TIMEOUT_SECONDS = max(0.05, float(os.getenv('INFERENCE_TIMEOUT_SECONDS', '30.0')))
_loop_semaphores: WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Semaphore] = WeakKeyDictionary()


def get_inference_semaphore() -> asyncio.Semaphore:
    loop = asyncio.get_running_loop()
    sem = _loop_semaphores.get(loop)
    if sem is None:
        sem = asyncio.Semaphore(MAX_CONCURRENCY)
        _loop_semaphores[loop] = sem
    return sem


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.model = None
    modelPath = Path(os.getenv('GRACE_ARTIFACTS', str(Path(__file__).resolve().parents[1] / 'artifacts')))
    if os.getenv('GRACE_MODEL_DOWNLOAD', '').lower() == 'true':
        from app.downloadModel import prepare
        modelRoot = Path(os.environ['GRACE_MODEL_ROOT'])
        modelPath = prepare(modelRoot, os.environ['GRACE_MODEL_REPO'],
                            os.environ['GRACE_MODEL_REVISION'], os.getenv('HF_TOKEN'))
        logger.info('Model artifacts ready at %s', modelPath)
    try:
        from app.graceModel import GraceModel
        app.state.model = GraceModel(modelPath)
    except Exception:
        logger.exception('GRACE model could not be loaded')
    yield


app = FastAPI(title='SIGMATA inference', lifespan=lifespan)


@app.get('/healthz')
def health():
    return {'status': 'ok'}


@app.get('/readyz')
def ready():
    available = getattr(app.state, 'model', None) is not None
    return JSONResponse(status_code=200 if available else 503,
                        content={'status': 'ready' if available else 'model_unavailable'})


def _run_model(model, serialized_text: str, lat: float | None, lng: float | None) -> dict:
    if hasattr(model, 'predict_detailed'):
        out = model.predict_detailed(serialized_text, lat, lng)
        if isinstance(out, dict):
            return out
    cat, agency, score = model.predict(serialized_text, lat, lng)
    return {
        'category': cat,
        'categoryScore': score,
        'categoryAlternatives': [{'label': cat, 'confidence': score}] if cat else [],
        'agency': agency,
        'agencyScore': score,
        'agencyAlternatives': [{'label': agency, 'confidence': score}] if agency else [],
        'score': score,
        'resolutionRisk': None,
        'modelVersion': getattr(model, 'modelVersion', 'GRACE-Core-FT'),
    }


@app.post('/v1/inference/similarity')
async def similarity(request: SimilarityRequest):
    model = getattr(app.state, 'model', None)
    if model is None or not hasattr(model, 'similarity_scores'):
        raise HTTPException(status_code=503, detail='Similarity model unavailable')
    async with get_inference_semaphore():
        try:
            scores = await asyncio.wait_for(asyncio.to_thread(model.similarity_scores, request.query, request.candidates), timeout=INFERENCE_TIMEOUT_SECONDS)
        except asyncio.TimeoutError as exc:
            raise HTTPException(status_code=504, detail='Similarity request timed out') from exc
    return {'scores': scores, 'method': 'grace_encoder_cosine', 'experimental': True}


@app.post('/v1/inference/predict', response_model=PredictionResponse)
async def predict(request: PredictionRequest):
    req_id = request.requestId or str(uuid4())
    model = getattr(app.state, 'model', None)
    if model is None:
        return PredictionResponse(
            requestId=req_id,
            complaintId=request.complaintId,
            contextVersion=request.contextVersion,
            executionStatus='model_unavailable',
            error=InferenceErrorInfo(code='model_unavailable', message='GRACE-LAKSA model is not loaded.'),
        )

    lat = request.geospatialContext.latitude if request.geospatialContext else None
    lng = request.geospatialContext.longitude if request.geospatialContext else None
    if (lat is None) != (lng is None) or (lat is not None and (not -90 <= lat <= 90 or not -180 <= lng <= 180)):
        raise HTTPException(status_code=422, detail='Invalid coordinates: latitude and longitude must be paired valid WGS84 coordinates.')

    amendment_dicts = [item.model_dump() for item in request.acceptedAmendments]
    try:
        serialized_text = serialize_effective_context(
            description=request.description,
            title=request.title,
            accepted_amendments=amendment_dicts,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    started = perfCounter()
    timeout_s = max(0.05, float(os.getenv('INFERENCE_TIMEOUT_SECONDS', str(INFERENCE_TIMEOUT_SECONDS))))

    async with get_inference_semaphore():
        try:
            out = await asyncio.wait_for(
                asyncio.to_thread(_run_model, model, serialized_text, lat, lng),
                timeout=timeout_s,
            )
            latency_ms = (perfCounter() - started) * 1000.0
            alternatives = AlternativePredictions(
                categories=[CandidatePrediction(**c) for c in out.get('categoryAlternatives', [])],
                agencies=[CandidatePrediction(**a) for a in out.get('agencyAlternatives', [])],
            )
            risk_data = out.get('resolutionRisk')
            risk_obj = ResolutionRiskPrediction(**risk_data) if isinstance(risk_data, dict) else None
            return PredictionResponse(
                requestId=req_id,
                complaintId=request.complaintId,
                contextVersion=request.contextVersion,
                predictedCategoryLabel=out.get('category'),
                predictedAgencyLabel=out.get('agency'),
                confidence=out.get('score'),
                categoryConfidence=out.get('categoryScore'),
                agencyConfidence=out.get('agencyScore'),
                resolutionRisk=risk_obj,
                alternatives=alternatives,
                modelVersion=out.get('modelVersion') or getattr(model, 'modelVersion', 'GRACE-Core-FT'),
                inferenceLatencyMs=latency_ms,
                requiresHumanReview=True,
                executionStatus='succeeded',
                decisionReason='Trained on Tangerang complaints; advisory recommendation only. Human verification and jurisdiction confirmation required.',
            )
        except asyncio.TimeoutError:
            latency_ms = (perfCounter() - started) * 1000.0
            logger.warning('GRACE prediction timed out after %.2fs for complaint=%s', timeout_s, request.complaintId)
            return JSONResponse(
                status_code=504,
                content=PredictionResponse(
                    requestId=req_id,
                    complaintId=request.complaintId,
                    contextVersion=request.contextVersion,
                    inferenceLatencyMs=latency_ms,
                    executionStatus='timeout',
                    error=InferenceErrorInfo(code='inference_timeout', message=f'Inference timed out after {timeout_s:.2f}s'),
                    decisionReason='Inference timed out; complaint preserved for manual review or retry.',
                ).model_dump(mode='json'),
            )
        except Exception as exc:
            logger.exception('GRACE prediction failed')
            return PredictionResponse(
                requestId=req_id,
                complaintId=request.complaintId,
                contextVersion=request.contextVersion,
                inferenceLatencyMs=(perfCounter() - started) * 1000.0,
                executionStatus='failed',
                error=InferenceErrorInfo(code='inference_error', message=str(exc)[:300]),
                decisionReason='Inference execution failed; human review required.',
            )
