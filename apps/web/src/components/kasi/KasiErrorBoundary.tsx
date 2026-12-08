import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface KasiErrorBoundaryProps {
  children: ReactNode;
  onNavigateDashboard?: () => void;
}

interface KasiErrorBoundaryState {
  error: Error | null;
}

export class KasiErrorBoundary extends Component<KasiErrorBoundaryProps, KasiErrorBoundaryState> {
  state: KasiErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): KasiErrorBoundaryState {
    return { error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error is surfaced cleanly in accessible diagnostic fallback UI.
  }

  private handleRetry = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="rounded-md border border-rose-300 bg-rose-50/90 p-5 text-rose-950"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <h2 className="text-sm font-bold text-rose-950">
                Terjadi Gangguan Tampilan atau Kontrak Data Portal Kasi
              </h2>
              <p className="text-xs text-rose-800">
                Halaman gagal dirender karena respons server tidak sesuai atau terjadi kesalahan
                komponen. Silakan muat ulang tampilan atau kembali ke ringkasan utama.
              </p>
              <div className="rounded-lg border border-rose-200 bg-white px-3 py-2 font-mono text-[11px] text-rose-900">
                {this.state.error.message || 'Kesalahan rendering tidak terduga'}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="inline-flex items-center gap-1.5 rounded bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Coba Lagi
                </button>
                {this.props.onNavigateDashboard && (
                  <button
                    type="button"
                    onClick={() => {
                      this.handleRetry();
                      this.props.onNavigateDashboard?.();
                    }}
                    className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100"
                  >
                    Kembali ke Dashboard
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
