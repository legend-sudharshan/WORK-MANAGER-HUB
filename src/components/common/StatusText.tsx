import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  PlayCircle,
  FileEdit,
  CloudOff,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { translateStatus } from '../../i18n/translations';

export const StatusText: React.FC<{ status: string; pendingSync?: boolean }> = ({
  status,
  pendingSync = false,
}) => {
  const { language, t } = useApp();

  if (pendingSync) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2410C] whitespace-nowrap">
        <CloudOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t('pendingSync')}</span>
      </span>
    );
  }

  let color = 'text-[#52606D]';
  let Icon = Clock;

  switch (status) {
    case 'working':
    case 'checked_out':
    case 'present':
    case 'completed':
    case 'approved':
      color = 'text-[#15803D]';
      Icon = status === 'working' ? PlayCircle : CheckCircle2;
      break;
    case 'late':
    case 'assigned':
    case 'accepted':
    case 'in_progress':
    case 'high':
      color = 'text-[#C2410C]';
      Icon = status === 'in_progress' ? PlayCircle : Clock;
      break;
    case 'absent':
    case 'missed_checkout':
    case 'rejected':
    case 'urgent':
      color = 'text-[#B91C1C]';
      Icon = status === 'rejected' ? XCircle : AlertCircle;
      break;
    case 'corrected':
      color = 'text-[#1E4E79]';
      Icon = FileEdit;
      break;
    default:
      color = 'text-[#52606D]';
      Icon = Clock;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${color} whitespace-nowrap`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{translateStatus(language, status)}</span>
    </span>
  );
};
