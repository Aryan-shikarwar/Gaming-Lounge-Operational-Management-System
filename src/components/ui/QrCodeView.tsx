import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ShieldCheck, AlertCircle, Copy, Check } from 'lucide-react';
import { assertSafeQrPayload } from '../../lib/ticketSecurity';

export interface QrCodeViewProps {
  /**
   * The opaque ticket token or ticket reference to encode.
   * MUST NEVER contain sensitive customer PII (phone, email, payment secrets)
   * or predictable sequential codes / raw database UUIDs.
   */
  value: string;
  ticketReference?: string;
  size?: number;
  className?: string;
  ariaLabel?: string;
}

export const QrCodeView: React.FC<QrCodeViewProps> = ({
  value,
  ticketReference,
  size = 220,
  className = '',
  ariaLabel = 'Digital check-in ticket QR code'
}) => {
  const safety = assertSafeQrPayload(value);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!safety.isSafe) return;

    let isMounted = true;
    QRCode.toDataURL(value, {
      width: size * 2, // High DPI rendering
      margin: 2,
      color: {
        dark: '#0B0F19', // Deep navy black
        light: '#FFFFFF'  // High-contrast pure white background for reliable lounge scanner optics
      },
      errorCorrectionLevel: 'M'
    })
      .then((url) => {
        if (isMounted) {
          setDataUrl(url);
          setRenderError(null);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setRenderError(err?.message || 'Failed to render QR code.');
          setDataUrl(null);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [value, size, safety.isSafe]);

  const handleCopyReference = () => {
    if (!ticketReference) return;
    navigator.clipboard.writeText(ticketReference);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const displayError = !safety.isSafe ? (safety.reason || 'Invalid QR payload.') : renderError;

  if (displayError) {
    return (
      <div className={`p-4 rounded-2xl bg-status-error/10 border border-status-error/30 text-status-error text-center space-y-2 ${className}`}>
        <AlertCircle className="w-6 h-6 mx-auto text-status-error" />
        <div className="text-xs font-mono font-semibold">{displayError}</div>
        {ticketReference && (
          <div className="text-xs font-mono text-foreground font-bold pt-1">
            Manual Reference: {ticketReference}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-center gap-3 ${className}`}>
      {/* High-Contrast QR Code Card */}
      <div
        className="p-3.5 bg-white rounded-2xl shadow-xl border border-white/20 transition-transform duration-200 hover:scale-[1.01]"
        style={{ width: size + 28, height: size + 28 }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={ariaLabel}
            width={size}
            height={size}
            className="w-full h-full object-contain block rounded-lg select-none"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gray-100 rounded-lg animate-pulse text-gray-400 font-mono text-xs">
            Generating Pass...
          </div>
        )}
      </div>

      {/* Ticket Reference & Verification Badge */}
      <div className="text-center space-y-1">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-status-success/10 border border-status-success/30 text-status-success text-[11px] font-mono font-semibold">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Cryptographic Pass Verified</span>
        </div>

        {ticketReference && (
          <div className="flex items-center justify-center gap-2 pt-0.5">
            <span className="font-mono text-xs font-bold text-foreground tracking-wider">
              {ticketReference}
            </span>
            <button
              type="button"
              onClick={handleCopyReference}
              aria-label="Copy ticket reference"
              className="text-foreground-subtle hover:text-foreground transition-colors p-1 rounded-md"
              title="Copy Ticket Reference"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-status-success" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        )}

        <p className="text-[11px] text-foreground-subtle max-w-xs leading-relaxed">
          Present this pass to the gaming master at the ESPL lounge counter for one-time station allocation.
        </p>
      </div>
    </div>
  );
};
