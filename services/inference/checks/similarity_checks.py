import pytest
from pydantic import ValidationError
from app.main import SimilarityRequest


def test_similarity_contract_and_limits():
    request = SimilarityRequest(query='laporan sampah', candidates=['sampah berserakan'])
    assert request.candidates == ['sampah berserakan']
    with pytest.raises(ValidationError):
        SimilarityRequest(query='x', candidates=['x'] * 25)
    with pytest.raises(ValidationError):
        SimilarityRequest(query='x' * 4001, candidates=['x'])
    with pytest.raises(ValidationError):
        SimilarityRequest(query='x', candidates=[])
