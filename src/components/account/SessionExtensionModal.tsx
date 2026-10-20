import React, { useState } from 'react';
import { X, Clock, AlertCircle, ShieldAlert, CheckCircle2, ArrowRight } from 'lucide-react';
import { Button } from '../ui/Button';
import {
  requestSessionExtension,
  type ActiveSessionDetails,
  type ExtensionResult
} from '../../services/customerAccountService';
import { formatTimeDisplay } from '../../lib/utils';

export interface SessionExtensionModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeSession: ActiveSessionDetails | null;
  onExtensionComplete?: () => void;
}

export const SessionExtensionModal: React.FC<SessionExtensionModalProps> = ({
  isOpen,
  onClose,
  activeSession,
  onExtensionComplete
}) => {
  const [selectedMinutes, setSelectedMinutes] = useState<number>(30);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<ExtensionResult | null>(null);

  if (!isOpen || !activeSession) return null;

  const handleRequestExtension = async () => {
    setIsSubmitting(true);
    setResult(null);

    const res = await requestSessionExtension(activeSession.booking.id, selectedMinutes);
    setIsSubmitting(false);
    setResult(res);

    if (res.success) {
      onExtensionComplete?.();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="extension-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in"
    >
      <div
        className="relative w-full max-w-md bg-surface border border-border/80 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Accent Strip */}
        <div className="h-1.5 w-full bg-gradient-to-r from-brand-cyan to-brand-primary" />

        {/* Close Button */}
        <button
          onClick={onClose}
          aria-label="Close extension modal"
          className="absolute top-4 right-4 p-2 text-foreground-muted hover:text-white rounded-lg hover:bg-white/5 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="space-y-1">
            <span className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
              LIVE SESSION MANAGEMENT
            </span>
            <h2 id="extension-modal-title" className="text-2xl font-bold font-heading text-white">
              Extend Gaming Session
            </h2>
            <p className="text-xs text-foreground-muted">
              Add more playtime to your current session subject to station slot availability.
            </p>
          </div>

          {/* Current Session Summary */}
          <div className="p-4 rounded-2xl bg-surface-subtle/80 border border-border/60 space-y-2 text-xs">
            <div className="flex justify-between items-center text-foreground-subtle">
              <span>Experience:</span>
              <span className="font-semibold text-white">{activeSession.booking.categoryName}</span>
            </div>
            <div className="flex justify-between items-center text-foreground-subtle">
              <span>Station:</span>
              <span className="font-mono text-brand-cyan">{activeSession.stationDisplay}</span>
            </div>
            <div className="flex justify-between items-center text-foreground-subtle">
              <span>Current Scheduled End:</span>
              <span className="font-mono text-white font-semibold">
                {formatTimeDisplay(activeSession.endTime)}
              </span>
            </div>
          </div>

          {/* Duration Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-foreground-subtle">
              Select Additional Duration
            </label>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSelectedMinutes(30);
                  setResult(null);
                }}
                className={`p-3.5 rounded-2xl border text-center transition-all ${
                  selectedMinutes === 30
                    ? 'border-brand-primary bg-brand-primary/10 text-white font-bold ring-1 ring-brand-primary'
                    : 'border-border/60 bg-surface-subtle text-foreground-muted hover:text-white'
                }`}
              >
                <div className="font-heading text-base font-bold">+30 Mins</div>
                <div className="text-[11px] text-foreground-subtle mt-0.5">Quick Reload</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedMinutes(60);
                  setResult(null);
                }}
                className={`p-3.5 rounded-2xl border text-center transition-all ${
                  selectedMinutes === 60
                    ? 'border-brand-primary bg-brand-primary/10 text-white font-bold ring-1 ring-brand-primary'
                    : 'border-border/60 bg-surface-subtle text-foreground-muted hover:text-white'
                }`}
              >
                <div className="font-heading text-base font-bold">+60 Mins</div>
                <div className="text-[11px] text-foreground-subtle mt-0.5">Full Hour</div>
              </button>
            </div>
          </div>

          {/* Outcome / Feedback Banner */}
          {result && (
            <div
              className={`p-4 rounded-2xl border text-xs space-y-1.5 ${
                result.success
                  ? 'bg-status-success/15 border-status-success/40 text-emerald-200'
                  : result.code === 'PAYMENT_REQUIRED'
                  ? 'bg-brand-primary/15 border-brand-primary/40 text-blue-200'
                  : 'bg-status-warning/15 border-status-warning/40 text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {result.success ? (
                  <CheckCircle2 className="w-4 h-4 text-status-success shrink-0" />
                ) : result.code === 'PAYMENT_REQUIRED' ? (
                  <ShieldAlert className="w-4 h-4 text-brand-cyan shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-status-warning shrink-0" />
                )}
                <span>
                  {result.success
                    ? 'Extension Confirmed'
                    : result.code === 'PAYMENT_REQUIRED'
                    ? 'Payment Required'
                    : result.code === 'EXTENSION_NOT_CONFIGURED'
                    ? 'Extension Unavailable'
                    : 'Unable to Extend'}
                </span>
              </div>
              <p className="leading-relaxed text-[11px]">{result.message}</p>
              {result.code === 'PAYMENT_REQUIRED' && (
                <p className="text-[10px] text-foreground-subtle pt-1 border-t border-border/40">
                  Online payments are currently parked. Please inform the lounge attendant at the counter to authorize your session extension.
                </p>
              )}
            </div>
          )}

          {/* Action Button */}
          {!result?.success && (
            <Button
              type="button"
              variant="primary"
              className="w-full py-3 font-semibold shadow-lg shadow-brand-primary/20 flex items-center justify-center gap-2"
              disabled={isSubmitting}
              onClick={handleRequestExtension}
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                  Checking Station Availability...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <Clock className="w-4 h-4" />
                  <span>Request +{selectedMinutes}m Extension</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              )}
            </Button>
          )}

          {result?.success && (
            <Button
              type="button"
              variant="secondary"
              className="w-full py-3 font-semibold"
              onClick={onClose}
            >
              Close
            </Button>
          )}

          <div className="text-center">
            <p className="text-[10px] text-foreground-subtle">
              Extension pricing is authoritative and verified server-side. Station availability is checked against upcoming reservations.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
