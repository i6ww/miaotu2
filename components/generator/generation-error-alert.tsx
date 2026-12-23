'use client';

import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getGenerationErrorCopy, type FriendlyGenerationError } from '@/lib/polling-utils';

type GenerationErrorAlertProps = {
  error: unknown;
  className?: string;
  compact?: boolean;
};

export function GenerationErrorAlert({
  error,
  className,
  compact = false,
}: GenerationErrorAlertProps) {
  const copy: FriendlyGenerationError = getGenerationErrorCopy(error);
  const originalMessage = error instanceof Error ? error.message : String(error || '');

  return (
    <div
      className={cn(
        'rounded-xl border border-[#81404b] bg-[#171c27] text-[#e7edf5] shadow-[0_12px_36px_#0009]',
        compact ? 'px-3 py-2' : 'px-4 py-3',
        className
      )}
    >
      <div className="flex gap-3">
        <AlertCircle className={cn('shrink-0 text-[#ff8795]', compact ? 'mt-0.5 h-4 w-4' : 'mt-0.5 h-5 w-5')} />
        <div className="min-w-0 space-y-1">
          <p className={cn('font-semibold text-[#fff0f2]', compact ? 'text-sm' : 'text-base')}>
            {copy.title}
          </p>
          <p className={cn('text-[#e6edf6]', compact ? 'text-xs leading-relaxed' : 'text-sm')}>
            {copy.reason}
          </p>
          <p className={cn('text-[#b9c8d8]', compact ? 'text-xs leading-relaxed' : 'text-sm')}>
            {copy.suggestion}
          </p>
          {originalMessage && (
            <details className="pt-1">
              <summary className={cn('cursor-pointer text-[#8edcff] hover:text-white', compact ? 'text-xs' : 'text-sm')}>
                完整错误信息
              </summary>
              <pre className={cn('mt-1 whitespace-pre-wrap break-words font-sans text-[#d7e2f0]', compact ? 'text-[11px]' : 'text-xs')}>
                {originalMessage}
              </pre>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
