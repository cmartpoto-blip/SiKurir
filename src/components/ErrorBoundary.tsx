import {AlertTriangle, RefreshCw} from 'lucide-react';
import {Component} from 'react';
import type {ErrorInfo, ReactNode} from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  areaName?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi kesalahan saat merender tampilan.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[ErrorBoundary${this.props.areaName ? ` - ${this.props.areaName}` : ''}]`, error, info);
  }

  private handleReload = () => {
    if (this.props.onReset) {
      this.setState({hasError: false, errorMessage: ''});
      this.props.onReset();
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="mx-auto my-8 max-w-lg px-4">
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-white p-6 shadow-sm dark:border-rose-900/70 dark:bg-slate-900"
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Terjadi Kendala pada {this.props.areaName || 'Tampilan'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Maaf, sebagian data belum siap atau mengalami gangguan saat ditampilkan. Klik tombol di bawah untuk memuat ulang halaman.
              </p>
              {this.state.errorMessage && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600 break-words dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  {this.state.errorMessage}
                </div>
              )}
              <div className="mt-5 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={this.handleReload}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Muat Ulang</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
