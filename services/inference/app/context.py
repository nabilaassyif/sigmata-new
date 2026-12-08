from __future__ import annotations

from typing import Any, Mapping, Sequence

DEFAULT_MAX_CONTEXT_CHARS = 32000


def serialize_effective_context(
    description: str,
    title: str | None = None,
    accepted_amendments: Sequence[Mapping[str, Any]] | None = None,
    max_chars: int = DEFAULT_MAX_CONTEXT_CHARS,
) -> str:
    """Deterministically serialize effective complaint text for GRACE-LAKSA.

    When neither title nor accepted amendments are provided, the original
    description is returned verbatim to preserve exact prediction parity.
    """
    clean_title = (title or '').strip()
    amendments = [
        item for item in (accepted_amendments or [])
        if str(item.get('value') or '').strip() != ''
    ]
    if not clean_title and not amendments:
        if len(description) <= max_chars:
            return description
        raise ValueError('Complaint context exceeds the supported character limit')

    sections: list[str] = []
    if clean_title:
        sections.append(f'Judul: {clean_title}')
    sections.append(description.strip())

    if amendments:
        ordered = sorted(
            amendments,
            key=lambda a: (
                int(a.get('sequenceNumber') or 0),
                str(a.get('fieldKey') or ''),
                str(a.get('acceptedAt') or ''),
                str(a.get('value') or ''),
            ),
        )
        for item in ordered:
            field_key = str(item.get('fieldKey') or 'tambahan').strip()
            val = str(item.get('value') or '').strip()
            sections.append(f'[Tambahan Terverifikasi - {field_key}]: {val}')

    combined = '\n\n'.join(part for part in sections if part)
    if len(combined) <= max_chars:
        return combined
    raise ValueError('Complaint context exceeds the supported character limit')
