import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Reusable accessible dialog/drawer behavior:
 * - Captures previously focused element and restores focus on close
 * - Moves initial focus inside dialog container
 * - Traps Tab / Shift+Tab navigation inside container
 * - Dismisses on Escape key press when allowed
 * - Locks body scroll cleanly while open
 */
export function useAccessibleDialog({
  isOpen,
  onClose,
  trapFocus = true,
  lockScroll = true,
  closeOnEscape = true,
  initialFocusRef = null,
}) {
  const containerRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined;

    const prevFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;

    if (lockScroll) {
      document.body.style.overflow = 'hidden';
    }

    const focusInitial = () => {
      const target = initialFocusRef?.current;
      if (target && typeof target.focus === 'function') {
        target.focus();
        return;
      }
      const root = containerRef.current;
      if (!root) return;
      const focusables = Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
        (el) => el instanceof HTMLElement && el.offsetParent !== null
      );
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
        root.focus();
      }
    };

    const timerId = window.setTimeout(focusInitial, 10);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && closeOnEscape) {
        e.stopPropagation();
        onCloseRef.current?.();
        return;
      }

      if (e.key !== 'Tab' || !trapFocus) return;
      const root = containerRef.current;
      if (!root) return;

      const focusables = Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
        (el) => el instanceof HTMLElement && el.offsetParent !== null
      );
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (!root.contains(active)) {
        e.preventDefault();
        first.focus();
        return;
      }

      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('keydown', handleKeyDown, true);
      if (lockScroll) {
        document.body.style.overflow = prevOverflow;
      }
      if (prevFocused && typeof prevFocused.focus === 'function' && prevFocused.isConnected) {
        prevFocused.focus();
      }
    };
  }, [isOpen, trapFocus, lockScroll, closeOnEscape, initialFocusRef]);

  return containerRef;
}
