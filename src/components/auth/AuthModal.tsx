import React, { useState } from 'react';
import { X, Lock, Mail, User, Phone, Gamepad2, AlertCircle, CheckCircle2, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { Button } from '../ui/Button';
import { signInWithEmail, signUpWithEmail, resetPasswordForEmail } from '../../services/authService';

export interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMode?: 'signin' | 'signup';
  onSuccess?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  defaultMode = 'signin',
  onSuccess
}) => {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>(defaultMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [fullName, setFullName] = useState('');
  const [gamerTag, setGamerTag] = useState('');
  const [phone, setPhone] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const resetFields = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleModeSwitch = (newMode: 'signin' | 'signup' | 'forgot') => {
    resetFields();
    setMode(newMode);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);

    try {
      if (mode === 'signin') {
        const res = await signInWithEmail(email.trim(), password);
        if (res.error) {
          setErrorMsg(res.error.message);
        } else {
          setSuccessMsg('Signed in successfully! Loading your lounge dashboard...');
          setTimeout(() => {
            onSuccess?.();
            onClose();
          }, 600);
        }
      } else if (mode === 'signup') {
        if (!fullName.trim()) {
          setErrorMsg('Full name is required.');
          setIsLoading(false);
          return;
        }
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters.');
          setIsLoading(false);
          return;
        }

        const res = await signUpWithEmail(
          email.trim(),
          password,
          fullName.trim(),
          phone.trim() || undefined,
          gamerTag.trim() || undefined
        );

        if (res.error) {
          setErrorMsg(res.error.message);
        } else {
          setSuccessMsg(
            'Account created! If email confirmation is required, please check your inbox, or sign in now.'
          );
          setTimeout(() => {
            onSuccess?.();
            onClose();
          }, 1200);
        }
      } else if (mode === 'forgot') {
        const res = await resetPasswordForEmail(email.trim());
        if (res.error) {
          setErrorMsg(res.error.message);
        } else {
          setSuccessMsg('Password reset instructions sent! Please check your email.');
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication error.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in"
    >
      <div
        className="relative w-full max-w-md bg-surface border border-border/80 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Strip */}
        <div className="h-1.5 w-full bg-gradient-to-r from-brand-cyan via-brand-primary to-brand-purple" />

        {/* Close Button */}
        <button
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-4 right-4 p-2 text-foreground-muted hover:text-white rounded-lg hover:bg-white/5 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="space-y-1 text-center sm:text-left">
            <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
              LOUNGE MEMBER ACCESS
            </div>
            <h2 id="auth-modal-title" className="text-2xl font-bold font-heading text-white">
              {mode === 'signin' && 'Sign in to ArenaOS'}
              {mode === 'signup' && 'Create Gamer Account'}
              {mode === 'forgot' && 'Reset Password'}
            </h2>
            <p className="text-xs text-foreground-muted">
              {mode === 'signin' && 'Access your digital tickets, loyalty XP, and active reservations.'}
              {mode === 'signup' && 'Earn XP on every gaming session and track your live lounge passes.'}
              {mode === 'forgot' && 'Enter your email to receive a password reset link.'}
            </p>
          </div>

          {/* Mode Switcher Tabs */}
          {mode !== 'forgot' && (
            <div className="grid grid-cols-2 p-1 bg-surface-subtle border border-border/60 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleModeSwitch('signin')}
                className={`py-2 rounded-lg transition-all ${
                  mode === 'signin'
                    ? 'bg-brand-primary text-white shadow-md'
                    : 'text-foreground-muted hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('signup')}
                className={`py-2 rounded-lg transition-all ${
                  mode === 'signup'
                    ? 'bg-brand-primary text-white shadow-md'
                    : 'text-foreground-muted hover:text-white'
                }`}
              >
                Sign Up
              </button>
            </div>
          )}

          {/* Feedback Banners */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-status-error/15 border border-status-error/40 flex items-start gap-2.5 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 text-status-error shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-status-success/15 border border-status-success/40 flex items-start gap-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-status-success shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="block text-foreground-subtle font-medium mb-1">
                    Full Name <span className="text-status-error">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-foreground-muted absolute left-3 top-3" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      className="w-full pl-9 pr-3 py-2.5 bg-surface-subtle border border-border/80 rounded-xl text-foreground focus:outline-none focus:border-brand-primary focus:ring-1 focus:ring-brand-primary"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-foreground-subtle font-medium mb-1">
                      Gamer Tag <span className="text-foreground-muted text-[10px]">(Optional)</span>
                    </label>
                    <div className="relative">
                      <Gamepad2 className="w-4 h-4 text-foreground-muted absolute left-3 top-3" />
                      <input
                        type="text"
                        value={gamerTag}
                        onChange={(e) => setGamerTag(e.target.value)}
                        placeholder="e.g. ShadowStriker"
                        className="w-full pl-9 pr-3 py-2.5 bg-surface-subtle border border-border/80 rounded-xl text-foreground focus:outline-none focus:border-brand-primary focus:ring-1 focus:ring-brand-primary"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-foreground-subtle font-medium mb-1">
                      Phone Number <span className="text-foreground-muted text-[10px]">(Optional)</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-foreground-muted absolute left-3 top-3" />
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="10-digit mobile"
                        className="w-full pl-9 pr-3 py-2.5 bg-surface-subtle border border-border/80 rounded-xl text-foreground focus:outline-none focus:border-brand-primary focus:ring-1 focus:ring-brand-primary"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-foreground-subtle font-medium mb-1">
                Email Address <span className="text-status-error">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-foreground-muted absolute left-3 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="gamer@example.com"
                  className="w-full pl-9 pr-3 py-2.5 bg-surface-subtle border border-border/80 rounded-xl text-foreground focus:outline-none focus:border-brand-primary focus:ring-1 focus:ring-brand-primary"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-foreground-subtle font-medium">
                    Password <span className="text-status-error">*</span>
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => handleModeSwitch('forgot')}
                      className="text-[11px] text-brand-cyan hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-foreground-muted absolute left-3 top-3" />
                  <input
                    type={isPasswordVisible ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-10 py-2.5 bg-surface-subtle border border-border/80 rounded-xl text-foreground focus:outline-none focus:border-brand-primary focus:ring-1 focus:ring-brand-primary"
                  />
                  <button
                    type="button"
                    aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
                    onClick={() => setIsPasswordVisible((visible) => !visible)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-foreground-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary rounded-sm"
                  >
                    {isPasswordVisible ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              className="w-full py-3 font-semibold mt-2 shadow-lg shadow-brand-primary/20"
              disabled={isLoading}
            >
              {isLoading ? (
                <span className="flex items-center gap-2 justify-center">
                  <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                  Processing...
                </span>
              ) : (
                <span className="flex items-center gap-2 justify-center">
                  {mode === 'signin' && 'Sign In'}
                  {mode === 'signup' && 'Create Account'}
                  {mode === 'forgot' && 'Send Reset Link'}
                  <ArrowRight className="w-4 h-4" />
                </span>
              )}
            </Button>
          </form>

          {/* Footer Navigation */}
          {mode === 'forgot' && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => handleModeSwitch('signin')}
                className="text-xs text-brand-cyan hover:underline font-medium"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
