import pytest

from app.context import serialize_effective_context


def test_long_context_keeps_reviewed_tail():
    description = 'jalan rusak ' * 900
    result = serialize_effective_context(description, accepted_amendments=[{'fieldKey': 'chat_warga', 'value': 'jembatan ambruk'}])
    assert 'jembatan ambruk' in result
    assert len(result) > 4000


def test_context_above_limit_fails_instead_of_silently_truncating():
    with pytest.raises(ValueError, match='character limit'):
        serialize_effective_context('x' * 32001)


def test_short_original_remains_unchanged():
    assert serialize_effective_context('Jalan rusak.') == 'Jalan rusak.'
