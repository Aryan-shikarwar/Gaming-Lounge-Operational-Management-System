import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  Clock,
  User
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { fetchAuditLogs, type AuditLogItem } from '../../services/adminService';

export const AdminAuditPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    const data = await fetchAuditLogs(30);
    setLogs(data);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let isMounted = true;
    fetchAuditLogs(30)
      .then((data) => {
        if (isMounted) {
          setLogs(data || []);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Failed to load audit logs:', err);
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-widest text-brand-cyan font-semibold">
            IMMUTABLE SECURITY LEDGER
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground mt-0.5">
            Security & Audit Trail
          </h1>
          <p className="text-xs text-foreground-subtle mt-1">
            Authoritative log of administrative actions, station mutations, pricing updates, and overrides.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={loadLogs}
          disabled={isLoading}
          className="text-xs gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Audit</span>
        </Button>
      </div>

      {/* Audit List */}
      {logs.length === 0 && !isLoading ? (
        <Card variant="interactive" className="p-12 text-center space-y-3 max-w-md mx-auto">
          <ShieldCheck className="w-10 h-10 text-brand-cyan mx-auto opacity-60" />
          <h3 className="text-base font-bold text-foreground">No Audit Records Logged Yet</h3>
          <p className="text-xs text-foreground-subtle leading-relaxed">
            Administrative mutations (station bay creation, pricing modifications, and slot overrides) will automatically record immutable audit entries in `public.audit_logs`.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {logs.map((log) => (
            <Card key={log.id} variant="interactive" className="p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2">
                <div className="flex items-center gap-2">
                  <Badge variant="blue" className="font-mono text-[10px] uppercase">
                    {log.action}
                  </Badge>
                  <span className="font-mono text-foreground font-semibold">
                    {log.resourceType} : {log.resourceId}
                  </span>
                </div>

                <div className="flex items-center gap-2 font-mono text-[11px] text-foreground-subtle">
                  <Clock className="w-3.5 h-3.5 text-brand-cyan" />
                  <span>{new Date(log.createdAt).toLocaleString()}</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-foreground-subtle">
                <span className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-brand-cyan" />
                  <span>Actor: {log.actorEmail}</span>
                </span>
              </div>

              {log.details && Object.keys(log.details).length > 0 && (
                <div className="p-2.5 rounded-lg bg-surface-subtle border border-border/40 font-mono text-[11px] text-foreground overflow-x-auto">
                  <pre className="whitespace-pre-wrap">{JSON.stringify(log.details, null, 2)}</pre>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
