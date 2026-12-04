import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';

interface AdminTableFiltersProps {
  searchPlaceholder?: string;
  searchValue: string;
  onSearchChange: (next: string) => void;
  children?: ReactNode;
  actions?: ReactNode;
}

export function AdminTableFilters({
  searchPlaceholder = 'Cari data...',
  searchValue,
  onSearchChange,
  children,
  actions,
}: AdminTableFiltersProps) {
  const [draft, setDraft] = useState(searchValue);

  useEffect(() => {
    setDraft(searchValue);
  }, [searchValue]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (draft !== searchValue) {
        onSearchChange(draft);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draft, searchValue, onSearchChange]);

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-neutral-200 bg-white p-3 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full rounded-lg border border-neutral-300 bg-white py-1.5 pl-8 pr-7 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-[#007a7a] focus:outline-none"
          />
          {draft && (
            <button
              type="button"
              onClick={() => {
                setDraft('');
                onSearchChange('');
              }}
              aria-label="Bersihkan pencarian"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {children}
      </div>

      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
