import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Moon, PanelLeft, Search, Sun, X } from 'lucide-react';
import { modalVariants, MOTION_DURATION, MOTION_SPRING } from '../../lib/motion';
import type { StaffNavGroup } from '../operator/StaffSidebar';

interface CommandAction {
  id: string;
  section: string;
  label: string;
  keywords: string;
  onSelect: () => void;
  kind: 'route' | 'action';
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  navGroups: StaffNavGroup[];
  onNavigate: (to: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onToggleSidebar: () => void;
}

export function CommandPalette({
  open,
  onClose,
  navGroups,
  onNavigate,
  theme,
  onToggleTheme,
  onToggleSidebar,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const actions = useMemo<CommandAction[]>(() => {
    const routeActions: CommandAction[] = [];
    for (const group of navGroups) {
      for (const item of group.items) {
        routeActions.push({
          id: `nav:${item.to}`,
          section: group.title,
          label: item.label,
          keywords: `${group.title} ${item.label} ${item.to}`.toLowerCase(),
          onSelect: () => {
            onNavigate(item.to);
            onClose();
          },
          kind: 'route',
        });
      }
    }

    const shellActions: CommandAction[] = [
      {
        id: 'action:theme',
        section: 'Tampilan & Ruang Kerja',
        label: theme === 'dark' ? 'Alihkan ke Tema Terang' : 'Alihkan ke Tema Gelap',
        keywords: 'tema theme gelap terang dark light mode',
        onSelect: () => {
          onToggleTheme();
          onClose();
        },
        kind: 'action',
      },
      {
        id: 'action:sidebar',
        section: 'Tampilan & Ruang Kerja',
        label: 'Ciutkan / Perluas Sidebar Navigasi',
        keywords: 'sidebar navigasi menu ciutkan perluas',
        onSelect: () => {
          onToggleSidebar();
          onClose();
        },
        kind: 'action',
      },
    ];

    return [...routeActions, ...shellActions];
  }, [navGroups, onNavigate, onClose, theme, onToggleTheme, onToggleSidebar]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.keywords.includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (activeIndex >= filtered.length) {
      setActiveIndex(0);
    }
  }, [filtered.length, activeIndex]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
      return;
    }
    if (e.key === 'Enter') {
      const target = filtered[activeIndex];
      if (target) {
        e.preventDefault();
        target.onSelect();
      }
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: MOTION_DURATION.micro }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--surface-overlay)] px-4 pt-16 sm:pt-24"
          onClick={onClose}
        >
          <motion.div
            key="cmd-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Palet Perintah & Navigasi"
            variants={modalVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            className="w-full max-w-lg overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] shadow-lg"
          >
            <div className="flex h-11 items-center gap-2 border-b border-[var(--border)] px-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder="Ketik halaman tujuan atau tindakan..."
                aria-label="Cari halaman atau perintah"
                className="w-full border-0 bg-transparent text-[13px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup palet perintah"
                className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-1.5" role="listbox" aria-label="Daftar perintah">
              {filtered.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-[var(--ink-muted)]">
                  Tidak ada halaman atau perintah yang cocok dengan &ldquo;{query}&rdquo;.
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const isSelected = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={item.onSelect}
                      className={`relative flex w-full items-center justify-between gap-3 rounded px-2.5 py-2 text-left text-xs transition-colors ${
                        isSelected
                          ? 'text-[var(--ink)]'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="cmd-active-row"
                          transition={MOTION_SPRING.snappy}
                          className="absolute inset-0 rounded bg-[var(--primary-subtle)]"
                          aria-hidden="true"
                        />
                      )}
                      <div className="relative z-10 flex min-w-0 items-center gap-2">
                        {item.id === 'action:theme' ? (
                          theme === 'dark' ? (
                            <Sun className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                          ) : (
                            <Moon className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                          )
                        ) : item.id === 'action:sidebar' ? (
                          <PanelLeft className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
                        ) : (
                          <ArrowRight
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isSelected ? 'text-[var(--primary)]' : 'text-[var(--ink-muted)]'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate font-medium text-[var(--ink)]">{item.label}</span>
                      </div>
                      <span className="relative z-10 shrink-0 text-[11px] text-[var(--ink-muted)]">
                        {item.section}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-[11px] text-[var(--ink-muted)]">
              <div className="flex items-center gap-3">
                <span>
                  <kbd className="font-data rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0.5 text-[11px]">
                    ↑↓
                  </kbd>{' '}
                  Pilih
                </span>
                <span>
                  <kbd className="font-data rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0.5 text-[11px]">
                    Enter
                  </kbd>{' '}
                  Buka
                </span>
              </div>
              <span>
                <kbd className="font-data rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0.5 text-[11px]">
                  Esc
                </kbd>{' '}
                Tutup
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
