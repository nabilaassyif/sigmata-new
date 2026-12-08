from unittest.mock import Mock

import pytest

from app.cpuRuntime import configureTorchThreads


def test_explicit_thread_limits_are_applied(monkeypatch):
    monkeypatch.setenv('GRACE_TORCH_THREADS', '2')
    monkeypatch.setenv('GRACE_TORCH_INTEROP_THREADS', '1')
    torch = Mock()
    configureTorchThreads(torch)
    torch.set_num_threads.assert_called_once_with(2)
    torch.set_num_interop_threads.assert_called_once_with(1)


@pytest.mark.parametrize('value', ['0', '-1', 'invalid'])
def test_invalid_thread_limit_is_rejected(monkeypatch, value):
    monkeypatch.setenv('GRACE_TORCH_THREADS', value)
    monkeypatch.delenv('GRACE_TORCH_INTEROP_THREADS', raising=False)
    with pytest.raises(ValueError, match='positive integer'):
        configureTorchThreads(Mock())


def test_unset_limits_leave_runtime_defaults(monkeypatch):
    monkeypatch.delenv('GRACE_TORCH_THREADS', raising=False)
    monkeypatch.delenv('GRACE_TORCH_INTEROP_THREADS', raising=False)
    torch = Mock()
    configureTorchThreads(torch)
    torch.set_num_threads.assert_not_called()
    torch.set_num_interop_threads.assert_not_called()


def test_invalid_interop_limit_does_not_apply_intraop_limit(monkeypatch):
    monkeypatch.setenv('GRACE_TORCH_THREADS', '2')
    monkeypatch.setenv('GRACE_TORCH_INTEROP_THREADS', 'invalid')
    torch = Mock()
    with pytest.raises(ValueError, match='GRACE_TORCH_INTEROP_THREADS'):
        configureTorchThreads(torch)
    torch.set_num_threads.assert_not_called()


def test_existing_interop_limit_is_not_set_twice(monkeypatch):
    monkeypatch.delenv('GRACE_TORCH_THREADS', raising=False)
    monkeypatch.setenv('GRACE_TORCH_INTEROP_THREADS', '1')
    torch = Mock()
    torch.get_num_interop_threads.return_value = 1
    configureTorchThreads(torch)
    torch.set_num_interop_threads.assert_not_called()
