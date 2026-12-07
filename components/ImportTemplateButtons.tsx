'use client';

import { Download } from 'lucide-react';

const BRANDS = ['hitachi', 'godrej', 'samsung', 'incentive'] as const;
const LABEL: Record<string, string> = { hitachi: 'Hitachi', godrej: 'Godrej', samsung: 'Samsung', incentive: 'Incentive' };

export default function ImportTemplateButtons() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {BRANDS.map((brand) => (
        <a
          key={brand}
          href={`/lookupdost/api/template/${brand}`}
          download
          className="flex h-8 items-center gap-1.5 rounded-[6px] border border-line bg-surface px-3 text-xs font-medium text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
        >
          <Download size={12} />
          {LABEL[brand]} Template
        </a>
      ))}
    </div>
  );
}
