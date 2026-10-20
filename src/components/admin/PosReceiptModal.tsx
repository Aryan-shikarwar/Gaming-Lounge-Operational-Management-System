import React from 'react';
import {
  Printer,
  CheckCircle2,
  X,
  RotateCcw
} from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { formatINR } from '../../lib/utils';
import { type PosReceipt, maskPhoneNumber } from '../../services/adminService';
import { ESPL_BUSINESS_INFO } from '../../config/esplData';

export interface PosReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  receipt: PosReceipt | null;
  onNewTransaction?: () => void;
}

export const PosReceiptModal: React.FC<PosReceiptModalProps> = ({
  isOpen,
  onClose,
  receipt,
  onNewTransaction
}) => {
  if (!isOpen || !receipt) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleNewOrder = () => {
    onClose();
    if (onNewTransaction) {
      onNewTransaction();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pos-receipt-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-surface border border-border/80 rounded-3xl shadow-2xl overflow-hidden text-foreground my-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Accent Bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-brand-cyan via-brand-primary to-status-success" />

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close receipt modal"
          className="absolute top-4 right-4 p-2 text-foreground-subtle hover:text-foreground rounded-xl hover:bg-surface-elevated transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-6 space-y-5">
          {/* Top Status Header */}
          <div className="flex items-center gap-2.5 text-status-success">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <h3 id="pos-receipt-title" className="text-base font-bold font-heading text-foreground">
              Transaction Succeeded
            </h3>
          </div>

          {/* Printable Receipt Paper Container */}
          <div
            id="espl-thermal-receipt"
            className="p-5 rounded-2xl bg-white text-zinc-900 border border-zinc-200 font-mono text-xs space-y-3.5 shadow-inner"
          >
            {/* Header */}
            <div className="text-center space-y-1 border-b border-dashed border-zinc-300 pb-3">
              <div className="font-bold text-base tracking-widest text-black">
                {ESPL_BUSINESS_INFO.name}
              </div>
              <div className="text-[10px] uppercase text-zinc-600 font-semibold">
                Esports • Pool Lounge • Snack Bar
              </div>
              <div className="text-[9px] text-zinc-500 leading-tight max-w-xs mx-auto">
                2nd Floor, Shivam Complex, Dhobi Mor, B.Ed. Road, Birsanagar, Jamshedpur 831004
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-2 gap-1 text-[10px] text-zinc-700 border-b border-dashed border-zinc-300 pb-2.5">
              <div>
                <span className="text-zinc-500">Receipt: </span>
                <span className="font-bold text-black">{receipt.receiptNumber}</span>
              </div>
              <div className="text-right">
                <span className="text-zinc-500">Date: </span>
                <span>{new Date(receipt.createdAt).toLocaleDateString()}</span>
              </div>
              <div>
                <span className="text-zinc-500">Customer: </span>
                <span className="font-bold text-black">{receipt.guestName}</span>
              </div>
              <div className="text-right">
                <span className="text-zinc-500">Time: </span>
                <span>{new Date(receipt.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
              {receipt.guestPhone && (
                <div>
                  <span className="text-zinc-500">Phone: </span>
                  <span>{maskPhoneNumber(receipt.guestPhone)}</span>
                </div>
              )}
              {receipt.stationCode && (
                <div className="text-right">
                  <span className="text-zinc-500">Bay: </span>
                  <span className="font-bold text-black">{receipt.stationCode}</span>
                </div>
              )}
              {receipt.bookingCode && (
                <div className="col-span-2">
                  <span className="text-zinc-500">Booking Ref: </span>
                  <span className="font-semibold text-black">{receipt.bookingCode}</span>
                </div>
              )}
              {receipt.orderCode && (
                <div className="col-span-2">
                  <span className="text-zinc-500">Kitchen Order: </span>
                  <span className="font-semibold text-black">{receipt.orderCode}</span>
                </div>
              )}
            </div>

            {/* Line Items Table */}
            <div className="space-y-1.5 border-b border-dashed border-zinc-300 pb-3">
              <div className="flex justify-between text-[10px] text-zinc-500 font-bold uppercase pb-1">
                <span>Item</span>
                <span>Qty x Rate</span>
                <span>Amount</span>
              </div>

              {receipt.items && receipt.items.length > 0 ? (
                receipt.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between items-center text-[11px] text-zinc-900">
                    <span className="truncate max-w-[150px] font-medium">{item.name}</span>
                    <span className="text-[10px] text-zinc-500">{item.quantity} x ₹{item.unitPrice}</span>
                    <span className="font-bold">{formatINR(item.total)}</span>
                  </div>
                ))
              ) : (
                <div className="flex justify-between items-center text-[11px] text-zinc-900">
                  <span className="font-medium">{receipt.categoryName || 'Gaming Session'}</span>
                  <span className="text-[10px] text-zinc-500">1 x ₹{receipt.totalAmount}</span>
                  <span className="font-bold">{formatINR(receipt.totalAmount)}</span>
                </div>
              )}
            </div>

            {/* Totals Summary */}
            <div className="space-y-1 text-xs text-zinc-800 border-b border-zinc-300 pb-2.5">
              {receipt.stationAmount > 0 && (
                <div className="flex justify-between text-[11px] text-zinc-600">
                  <span>Gaming Session Subtotal:</span>
                  <span>{formatINR(receipt.stationAmount)}</span>
                </div>
              )}
              {receipt.addonsAmount > 0 && (
                <div className="flex justify-between text-[11px] text-zinc-600">
                  <span>Peripherals / Addons:</span>
                  <span>{formatINR(receipt.addonsAmount)}</span>
                </div>
              )}
              {receipt.foodAmount > 0 && (
                <div className="flex justify-between text-[11px] text-zinc-600">
                  <span>Snack Bar & Chow:</span>
                  <span>{formatINR(receipt.foodAmount)}</span>
                </div>
              )}
              <div className="flex justify-between items-center text-sm font-bold text-black pt-1 border-t border-zinc-200">
                <span>TOTAL AMOUNT:</span>
                <span className="text-base">{formatINR(receipt.totalAmount)}</span>
              </div>
            </div>

            {/* Payment Details */}
            <div className="flex justify-between items-center text-[10px] text-zinc-600">
              <div>
                <span>Method: </span>
                <strong className="text-black uppercase">{receipt.paymentMethod}</strong>
              </div>
              <Badge variant="success" className="text-[9px] py-0">
                {receipt.paymentStatus}
              </Badge>
            </div>

            {/* Footer */}
            <div className="text-center text-[9px] text-zinc-500 pt-2 border-t border-dashed border-zinc-300">
              <div>Thank you for gaming with us!</div>
              <div>Follow @esplounge.jsr on Instagram</div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={handleNewOrder}
              className="text-xs gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>New Sale</span>
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={handlePrint}
              className="text-xs font-semibold gap-1.5 bg-brand-cyan text-black hover:bg-brand-cyan/90"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Receipt</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
