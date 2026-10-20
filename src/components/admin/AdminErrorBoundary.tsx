import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface Props {
  children: ReactNode;
  moduleName?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class AdminErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('AdminErrorBoundary caught exception:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 max-w-2xl mx-auto my-8">
          <Card variant="interactive" className="p-8 border-status-error/40 bg-surface/90 space-y-5 text-center shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-status-error/10 border border-status-error/30 text-status-error flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <div className="space-y-2">
              <span className="text-[11px] font-mono uppercase tracking-widest text-status-error font-semibold">
                Operational Module Error
              </span>
              <h2 className="text-xl font-bold font-heading text-foreground">
                {this.props.moduleName || 'Administrative Module'} Encountered an Error
              </h2>
              <p className="text-xs text-foreground-subtle max-w-md mx-auto leading-relaxed">
                A runtime exception occurred while rendering this module. Your authenticated session is intact. You can retry rendering or return to the dashboard.
              </p>
            </div>

            {this.state.error && (
              <div className="text-left bg-black/40 border border-border/60 p-3.5 rounded-xl font-mono text-[11px] text-status-error overflow-x-auto max-h-40">
                <p className="font-semibold">{this.state.error.name}: {this.state.error.message}</p>
                {this.state.errorInfo?.componentStack && (
                  <pre className="text-[10px] text-foreground-subtle mt-2 whitespace-pre-wrap">
                    {this.state.errorInfo.componentStack}
                  </pre>
                )}
              </div>
            )}

            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                variant="primary"
                size="sm"
                onClick={this.handleReset}
                className="text-xs gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Module</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => (window.location.href = '/admin/dashboard')}
                className="text-xs gap-1.5"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Return to Dashboard</span>
              </Button>
            </div>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
