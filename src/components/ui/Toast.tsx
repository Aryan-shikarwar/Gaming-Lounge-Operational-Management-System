import React, { useState, useCallback } from 'react';
import { cn } from '../../lib/utils';
import { ToastContext, type ToastMessage } from './ToastContext';

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = Math.random().toString(36).substring(2, 9);
    const newToast: ToastMessage = { ...toast, id };
    setToasts((prev) => [...prev, newToast]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, toast.duration || 4000);
  }, []);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="assertive"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4"
      >
        {toasts.map((toast) => {
          const typeBorder = {
            info: 'border-brand-blue/50 text-brand-blue',
            success: 'border-success/50 text-success',
            warning: 'border-warning/50 text-warning',
            error: 'border-error/50 text-error'
          };

          return (
            <div
              key={toast.id}
              role="status"
              className={cn(
                'pointer-events-auto rounded-xl bg-surface-elevated/95 backdrop-blur-md border p-4 shadow-xl shadow-black/60 text-foreground transition-all duration-200 animate-in slide-in-from-bottom-2',
                typeBorder[toast.type]
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-white">{toast.title}</h4>
                  {toast.message && (
                    <p className="text-xs text-foreground-muted mt-1 leading-relaxed">
                      {toast.message}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Dismiss toast"
                  onClick={() => removeToast(toast.id)}
                  className="text-foreground-subtle hover:text-white p-1 text-xs cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
