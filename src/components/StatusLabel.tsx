import {AlertTriangle, CheckCircle2, Clock, PackageCheck, Truck} from 'lucide-react';
import type {OrderStatus} from '../types/sikurir';

interface StatusLabelProps {
  status: OrderStatus | string;
  compact?: boolean;
}

export function StatusLabel({status, compact = false}: StatusLabelProps) {
  const config: Record<
    string,
    {icon: typeof Clock; textClass: string; bgClass: string; borderClass: string}
  > = {
    Menunggu: {
      icon: Clock,
      textClass: 'text-slate-700 dark:text-slate-300',
      bgClass: 'bg-slate-100 dark:bg-slate-800',
      borderClass: 'border-slate-200 dark:border-slate-700',
    },
    Diambil: {
      icon: PackageCheck,
      textClass: 'text-amber-800 dark:text-amber-300',
      bgClass: 'bg-amber-50 dark:bg-amber-950/50',
      borderClass: 'border-amber-200 dark:border-amber-800/70',
    },
    'Dalam Perjalanan': {
      icon: Truck,
      textClass: 'text-blue-800 dark:text-blue-300',
      bgClass: 'bg-blue-50 dark:bg-blue-950/60',
      borderClass: 'border-blue-200 dark:border-blue-800/70',
    },
    Terkirim: {
      icon: CheckCircle2,
      textClass: 'text-emerald-800 dark:text-emerald-300',
      bgClass: 'bg-emerald-50 dark:bg-emerald-950/50',
      borderClass: 'border-emerald-200 dark:border-emerald-800/70',
    },
    Gagal: {
      icon: AlertTriangle,
      textClass: 'text-rose-800 dark:text-rose-300',
      bgClass: 'bg-rose-50 dark:bg-rose-950/50',
      borderClass: 'border-rose-200 dark:border-rose-800/70',
    },
  };

  const current = config[status] || config.Menunggu;
  const Icon = current.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-medium whitespace-nowrap shrink-0 ${current.bgClass} ${current.borderClass} ${current.textClass} ${
        compact ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
