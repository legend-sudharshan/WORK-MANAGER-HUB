import React from 'react';

export interface BarDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  unit?: string;
}

interface SimpleBarChartProps {
  data: BarDatum[];
  maxValue?: number;
  primaryLabel?: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  height?: number;
  emptyText?: string;
}

export const SimpleBarChart: React.FC<SimpleBarChartProps> = ({
  data,
  maxValue,
  primaryLabel,
  secondaryLabel,
  primaryColor = '#1E4E79',
  secondaryColor = '#CBD2D9',
  height = 180,
  emptyText = 'No chart data yet',
}) => {
  if (data.length === 0) {
    return (
      <div className="h-[160px] flex items-center justify-center text-sm text-[#52606D]">
        {emptyText}
      </div>
    );
  }

  const computedMax = Math.max(
    1,
    maxValue ??
      Math.max(...data.map((d) => Math.max(d.value, d.secondaryValue ?? 0)))
  );

  return (
    <div className="w-full">
      {(primaryLabel || secondaryLabel) && (
        <div className="flex flex-wrap items-center gap-4 mb-4 text-xs text-[#52606D]">
          {primaryLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: primaryColor }} />
              <span>{primaryLabel}</span>
            </span>
          )}
          {secondaryLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: secondaryColor }} />
              <span>{secondaryLabel}</span>
            </span>
          )}
        </div>
      )}

      <div
        className="w-full flex items-end gap-2 sm:gap-3 pt-4 border-b border-[#E2E6EC]"
        style={{ height }}
        role="img"
        aria-label={primaryLabel || 'Bar chart'}
      >
        {data.map((item, idx) => {
          const pct = Math.min(100, Math.round((item.value / computedMax) * 100));
          const secPct =
            item.secondaryValue !== undefined
              ? Math.min(100, Math.round((item.secondaryValue / computedMax) * 100))
              : null;

          return (
            <div
              key={`${item.label}-${idx}`}
              className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1.5"
            >
              <div className="w-full flex items-end justify-center gap-1 flex-1 min-h-0">
                <div
                  className="w-full max-w-[28px] rounded-t-xs transition-opacity hover:opacity-85 relative group"
                  style={{
                    height: `${Math.max(item.value > 0 ? 6 : 0, pct)}%`,
                    backgroundColor: primaryColor,
                  }}
                  title={`${item.label}: ${item.value}${item.unit || ''}`}
                />
                {secPct !== null && (
                  <div
                    className="w-full max-w-[20px] rounded-t-xs transition-opacity hover:opacity-85"
                    style={{
                      height: `${Math.max((item.secondaryValue ?? 0) > 0 ? 6 : 0, secPct)}%`,
                      backgroundColor: secondaryColor,
                    }}
                    title={`${item.label} (${secondaryLabel || 'Other'}): ${item.secondaryValue}${item.unit || ''}`}
                  />
                )}
              </div>
              <span className="font-mono text-[11px] font-medium text-[#182026] tabular-nums">
                {item.value}
                {item.unit || ''}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 sm:gap-3 mt-2">
        {data.map((item, idx) => (
          <div key={`${item.label}-${idx}`} className="flex-1 min-w-0 text-center">
            <span className="block text-[11px] text-[#52606D] truncate">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
