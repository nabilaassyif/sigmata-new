from __future__ import annotations

import json
import hashlib
import os
from collections import OrderedDict
from pathlib import Path
from threading import Lock
from uuid import uuid4

import jax
import jax.numpy as jnp
import numpy as np
import pandas as pd
import torch
from flax import nnx
from transformers import AutoModel, AutoTokenizer

from app.cpuRuntime import configureTorchThreads
from src.data.labels import load_label_encoders as loadLabelEncoders
from src.data.preprocess_raw import _clean_text as cleanText
from src.embeddings.cache import EmbeddingStore
from src.graph.assembler import AssemblerConfig, EgoGraphAssembler
from src.models.grace import GRACE, GraceConfig
from src.privacy.pii import PIIScrubber
from src.retrieval.semantic_index import SemanticIndex
from src.training.trainer import load_checkpoint as loadCheckpoint


def _top_k_candidates(probs: np.ndarray, classes: list[str], k: int = 3) -> list[dict[str, float | str]]:
    if probs.size == 0 or not classes:
        return []
    top_indices = np.argsort(probs)[::-1][:k]
    return [
        {'label': classes[int(idx)], 'confidence': float(probs[int(idx)])}
        for idx in top_indices
    ]


class GraceModel:
    def __init__(self, root: Path):
        configureTorchThreads(torch)
        modelDir = root / 'grace_core_ft'

        summary = json.loads((modelDir / 'training_summary.json').read_text(encoding='utf-8'))
        if summary['best_epoch'] < 0:
            raise ValueError('No trained checkpoint')
        revision = os.getenv('GRACE_MODEL_REVISION', '').strip()
        rev_tag = revision[:12] if revision else str(summary.get('model_version') or 'local')
        self.modelVersion = f'GRACE-Core-FT ({rev_tag})'
        self.encoders = loadLabelEncoders(modelDir / 'labels.json')
        self.trainIds = json.loads((modelDir / 'train_ids.json').read_text(encoding='utf-8'))
        self.metadata = pd.read_parquet(modelDir / 'training_metadata.parquet')
        self.store = EmbeddingStore.from_dir(root / 'embeddings')
        self.index = SemanticIndex.load(root / 'retrieval')
        self.inverted = json.loads((root / 'retrieval/inverted_lists.json').read_text(encoding='utf-8'))
        if len(self.trainIds) != len(set(self.trainIds)) or len(self.metadata) != len(self.trainIds) or set(self.trainIds) != set(self.metadata['complaintID'].astype(str)):
            raise ValueError('Training metadata does not match training IDs')
        if not set(self.trainIds).issubset(self.store.ids) or not set(self.trainIds).issubset(self.index.ids):
            raise ValueError('Training IDs missing from embeddings or retrieval index')
        if self.store.dim != self.index.dim:
            raise ValueError('Embedding and index dimensions differ')
        self.model = GRACE(GraceConfig(in_dim=self.store.dim, hidden=256,
                           num_category=len(self.encoders['category']), num_opd=len(self.encoders['opd'])), rngs=nnx.Rngs(42))
        loadCheckpoint(self.model, str(modelDir / 'best_checkpoint'))
        self.tokenizer = AutoTokenizer.from_pretrained(root / 'encoder', local_files_only=True)
        self.textModel = AutoModel.from_pretrained(root / 'encoder', local_files_only=True).eval()
        self.scrubber = PIIScrubber()
        self.lock = Lock()
        self._similarity_cache = OrderedDict()

    def similarity_scores(self, query: str, candidates: list[str]) -> list[float]:
        # Cache only scrubbed-text hashes and embeddings, bounded to this model process.
        def embed(text: str):
            cleaned = cleanText(text, self.scrubber)
            if not cleaned:
                return None
            key = hashlib.sha256(cleaned.encode('utf-8')).digest()
            if key in self._similarity_cache:
                self._similarity_cache.move_to_end(key)
                return self._similarity_cache[key]
            tokens = self.tokenizer('query: ' + cleaned, max_length=384, truncation=True, return_tensors='pt')
            hidden = self.textModel(**tokens).last_hidden_state
            mask = tokens['attention_mask'].unsqueeze(-1)
            pooled = (hidden * mask).sum(1) / mask.sum(1).clamp(min=1)
            vector = torch.nn.functional.normalize(pooled, p=2, dim=1).cpu().numpy()[0]
            self._similarity_cache[key] = vector
            if len(self._similarity_cache) > 512:
                self._similarity_cache.popitem(last=False)
            return vector

        with self.lock, torch.inference_mode():
            base = embed(query)
            if base is None:
                return [0.0] * len(candidates)
            scores = []
            for text in candidates:
                other = embed(text)
                score = float(np.dot(base, other)) if other is not None else 0.0
                scores.append(max(-1.0, min(1.0, score)) if np.isfinite(score) else 0.0)
            return scores

    def predict_detailed(self, text: str, latitude: float | None, longitude: float | None) -> dict:
        with self.lock, torch.inference_mode():
            text = cleanText(text, self.scrubber)
            tokens = self.tokenizer('query: ' + text, max_length=384, truncation=True, padding=True, return_overflowing_tokens=True, return_tensors='pt')
            tokens.pop('overflow_to_sample_mapping', None)
            if tokens['input_ids'].shape[0] > 16:
                raise ValueError('Complaint context exceeds the supported token limit')
            total = None
            count = 0
            for index in range(tokens['input_ids'].shape[0]):
                chunk = {key: value[index:index + 1] for key, value in tokens.items()}
                hidden = self.textModel(**chunk).last_hidden_state
                mask = chunk['attention_mask'].unsqueeze(-1)
                partial = (hidden * mask).sum(1)
                total = partial if total is None else total + partial
                count += int(mask.sum())
            vector = total / max(count, 1)
            vector = torch.nn.functional.normalize(vector, p=2, dim=1).cpu().numpy().astype(np.float32)
            queryId = 'inference-' + str(uuid4())
            row = {'complaintID': queryId, 'timestamp': pd.Timestamp.now(tz='UTC').tz_localize(None),
                   'source': 'app', 'category': '', 'label_opd_final': '', 'lat': latitude,
                   'lng': longitude, 'geo_valid': latitude is not None and longitude is not None}
            df = pd.concat([self.metadata, pd.DataFrame([row])], ignore_index=True)
            ids = [*self.store.ids, queryId]
            store = EmbeddingStore(ids, np.concatenate([self.store.embeddings, vector]), self.store.manifest)
            assembler = EgoGraphAssembler(df, store, self.index, self.trainIds, self.encoders,
                                           self.inverted, AssemblerConfig(strict=True, cache_graphs=False))
            batch = assembler.assemble_batch([queryId])
            output = self.model(batch.graph, jnp.asarray(batch.query_idx), train=False)
            cat = np.asarray(jax.nn.softmax(output['category'], axis=-1))[0]
            opd = np.asarray(jax.nn.softmax(output['opd'], axis=-1))[0]
            if not np.isfinite(cat).all() or not np.isfinite(opd).all():
                raise ValueError('Model returned non-finite predictions')

            cat_idx = int(cat.argmax())
            opd_idx = int(opd.argmax())
            cat_score = float(cat[cat_idx])
            opd_score = float(opd[opd_idx])

            resolution_risk = None
            if 'sla' in output:
                sla_probs = np.asarray(jax.nn.softmax(output['sla'], axis=-1))[0]
                if np.isfinite(sla_probs).all() and len(sla_probs) >= 2:
                    prob_gt7d = float(sla_probs[1])
                    resolution_risk = {
                        'probabilityGt7d': prob_gt7d,
                        'predictedExceeds7d': prob_gt7d >= 0.5,
                        'label': '>7d' if prob_gt7d >= 0.5 else '<=7d',
                        'target': 'gt_7d_research_target',
                        'statutoryComplianceIndependent': True,
                    }

            return {
                'category': self.encoders['category'].classes_[cat_idx],
                'categoryScore': cat_score,
                'categoryAlternatives': _top_k_candidates(cat, self.encoders['category'].classes_, k=3),
                'agency': self.encoders['opd'].classes_[opd_idx],
                'agencyScore': opd_score,
                'agencyAlternatives': _top_k_candidates(opd, self.encoders['opd'].classes_, k=3),
                'score': float(min(cat_score, opd_score)),
                'resolutionRisk': resolution_risk,
                'modelVersion': getattr(self, 'modelVersion', 'GRACE-Core-FT (local)'),
                'usedGeospatial': bool(latitude is not None and longitude is not None),
            }

    def predict(self, text: str, latitude: float | None, longitude: float | None):
        detailed = self.predict_detailed(text, latitude, longitude)
        return detailed['category'], detailed['agency'], detailed['score']
