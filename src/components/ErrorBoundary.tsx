import { Component, ReactNode, ErrorInfo } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import * as Sentry from '@sentry/react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = {
    hasError: false,
  };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
    if (import.meta.env.VITE_SENTRY_DSN) {
      Sentry.captureException(error, { extra: { errorInfo } });
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: undefined });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div className="bg-card border border-status-error/40 rounded-xl p-6 my-4 text-foreground font-mono flex flex-col gap-4 shadow-none">
          <div className="flex items-center gap-3 text-status-error">
            <AlertTriangle className="w-6 h-6 shrink-0 animate-pulse" />
            <h3 className="text-base font-semibold uppercase tracking-wide">
              {this.props.fallbackTitle || 'ОШИБКА МОДУЛЯ ДАШБОРДА // MODULE FAILURE'}
            </h3>
          </div>
          <p className="text-xs text-muted-foreground font-sans leading-relaxed">
            Произошла ошибка при отрисовке модуля. Остальная часть системы продолжает функционировать.
          </p>
          {this.state.error && (
            <div className="bg-panel p-3 rounded-lg border border-border text-[11px] text-muted-foreground overflow-x-auto">
              <code>{this.state.error.message}</code>
            </div>
          )}
          <button
            onClick={this.handleReset}
            className="self-start px-4 py-2 bg-primary hover:opacity-90 text-primary-foreground text-xs font-black uppercase rounded-lg flex items-center gap-2 cursor-pointer transition-all shadow-none active:scale-95"
          >
            <RefreshCw className="w-4 h-4" />
            <span>ПЕРЕЗАПУСТИТЬ МОДУЛЬ</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
