"""Optional CPU thread limits for the inference process."""
from __future__ import annotations

import os


def configureTorchThreads(torch_module) -> None:
    """Apply explicitly configured limits before the model is constructed."""
    limits = []
    for name, setter in (
        ('GRACE_TORCH_THREADS', torch_module.set_num_threads),
        ('GRACE_TORCH_INTEROP_THREADS', torch_module.set_num_interop_threads),
    ):
        value = os.getenv(name)
        if value is None:
            continue
        try:
            count = int(value)
        except ValueError as exc:
            raise ValueError(f'{name} must be a positive integer') from exc
        if count < 1:
            raise ValueError(f'{name} must be a positive integer')
        limits.append((name, setter, count))
    for name, setter, count in limits:
        if name == 'GRACE_TORCH_INTEROP_THREADS' and torch_module.get_num_interop_threads() == count:
            continue
        setter(count)
