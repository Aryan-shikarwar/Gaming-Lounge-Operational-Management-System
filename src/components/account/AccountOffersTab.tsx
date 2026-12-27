import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Tag,
  Copy,
  Check,
  Sparkles,
  ArrowRight
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../ui/useToast';
import {
  validateOfferEligibility,
  type OfferRow,
  type OfferEligibilityResult
} from '../../services/offersService';
import { formatDateDisplay } from '../../lib/utils';
import { ARENAOS_BUSINESS_INFO } from '../../config/arenaosData';

interface AccountOffersTabProps {
  offers: OfferRow[];
}

export const AccountOffersTab: React.FC<AccountOffersTabProps> = ({ offers }) => {
  const { showToast } = useToast();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Promo code test tool state
  const [testCode, setTestCode] = useState('');
  const [testAmount, setTestAmount] = useState<number>(200);
  const [testResult, setTestResult] = useState<OfferEligibilityResult | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    showToast({ type: 'info', title: 'Code Copied', message: `Promo code "${code}" copied!` });
    setTimeout(() => setCopiedCode(null), 2500);
  };

  const handleTestEligibility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testCode.trim()) return;

    setIsValidating(true);
    const result = await validateOfferEligibility(testCode, testAmount);
    setTestResult(result);
    setIsValidating(false);
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold font-heading text-white">
          Active Offers & Promotions
        </h2>
        <p className="text-xs text-foreground-muted">
          Current coupon codes and promotional rates applicable during reservation checkout.
        </p>
      </div>

      {/* Offers Grid */}
      {offers.length === 0 ? (
        <Card className="p-8 text-center border-border/60 bg-surface/60">
          <Tag className="w-10 h-10 text-foreground-muted mx-auto mb-3 opacity-50" />
          <h3 className="text-base font-bold text-white">No Active Offers Currently Running</h3>
          <p className="text-xs text-foreground-muted max-w-md mx-auto mt-1 mb-4">
            {ARENAOS_BUSINESS_INFO.instagramHandle ? <>Follow <strong>{ARENAOS_BUSINESS_INFO.instagramHandle}</strong> for updates, or check back for seasonal bundles.</> : 'Social links will appear here once they have been configured.'}
          </p>
          <Link to="/book">
            <Button variant="outline" size="sm" className="text-xs font-semibold">
              Browse Regular Pricing
            </Button>
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {offers.map((offer) => (
            <Card
              key={offer.id}
              className="p-5 border-border/70 flex flex-col justify-between hover:border-brand-primary/50 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <Badge variant="success" className="text-[10px] font-mono uppercase">
                    ACTIVE OFFER
                  </Badge>
                  <span className="text-xs font-mono font-bold text-brand-cyan uppercase">
                    {offer.discount_type === 'flat' ? `₹${offer.discount_value} OFF` : `${offer.discount_value}% OFF`}
                  </span>
                </div>

                <div className="flex items-center justify-between bg-surface-subtle p-2.5 rounded-xl border border-border/60 my-2">
                  <span className="font-mono text-sm font-extrabold text-white tracking-wider">
                    {offer.code}
                  </span>
                  <button
                    onClick={() => handleCopyCode(offer.code)}
                    aria-label={`Copy promo code ${offer.code}`}
                    className="p-1.5 text-foreground-muted hover:text-white transition-colors"
                  >
                    {copiedCode === offer.code ? (
                      <Check className="w-3.5 h-3.5 text-status-success" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                <h3 className="text-base font-bold text-white mt-2">{offer.title}</h3>
                {offer.description && (
                  <p className="text-xs text-foreground-muted mt-1 mb-3 line-clamp-2">
                    {offer.description}
                  </p>
                )}

                <div className="space-y-1 text-[11px] font-mono text-foreground-subtle border-t border-border/40 pt-2.5 mt-3">
                  <div>Min Spend: <strong className="text-foreground">₹{offer.min_spend || 0}</strong></div>
                  <div>Valid Until: <strong className="text-foreground">{formatDateDisplay(offer.valid_until)}</strong></div>
                </div>
              </div>

              <div className="pt-4 border-t border-border/40 mt-4">
                <Link to="/book" className="w-full">
                  <Button variant="secondary" size="sm" className="w-full text-xs font-semibold flex items-center justify-center gap-1.5">
                    <span>Use Code in Booking</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Interactive Code Eligibility Checker */}
      <Card className="p-6 border-border/80 bg-surface/90 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-brand-cyan" />
          <h3 className="text-base font-bold font-heading text-white">
            Check Promo Code Eligibility
          </h3>
        </div>
        <p className="text-xs text-foreground-muted">
          Test whether a promotional code qualifies for your planned booking subtotal.
        </p>

        <form onSubmit={handleTestEligibility} className="flex flex-wrap items-end gap-3 text-xs">
          <div className="flex-1 min-w-[150px]">
            <label className="block text-foreground-subtle mb-1 font-medium">Coupon Code</label>
            <input
              type="text"
              required
              placeholder="e.g. WELCOME50"
              value={testCode}
              onChange={(e) => setTestCode(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white font-mono uppercase focus:border-brand-primary outline-none"
            />
          </div>

          <div className="w-36">
            <label className="block text-foreground-subtle mb-1 font-medium">Booking Amount (₹)</label>
            <input
              type="number"
              min={1}
              required
              value={testAmount}
              onChange={(e) => setTestAmount(parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-border/80 text-white font-mono focus:border-brand-primary outline-none"
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={isValidating}
            className="font-semibold text-xs h-[38px]"
          >
            {isValidating ? 'Validating...' : 'Check Code'}
          </Button>
        </form>

        {testResult && (
          <div
            className={`p-4 rounded-2xl border text-xs font-mono space-y-1.5 ${
              testResult.isValid
                ? 'bg-status-success/10 border-status-success/30 text-green-300'
                : 'bg-status-warning/10 border-status-warning/30 text-amber-300'
            }`}
          >
            <div className="font-bold flex items-center gap-2">
              <span>{testResult.isValid ? '✓ Offer Valid' : '✕ Ineligible'}</span>
              <span>• {testResult.message}</span>
            </div>
            {testResult.isValid && (
              <div className="text-foreground-muted text-[11px] pt-1 border-t border-border/30 flex gap-4">
                <span>Discount: <strong>₹{testResult.calculatedDiscount}</strong></span>
                <span>Final Payable: <strong>₹{testResult.finalAmount}</strong></span>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
};
