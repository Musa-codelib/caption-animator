import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface CollapsiblePanelProps {
  title: string;
  summary?: React.ReactNode;
  headerRight?: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: () => void;
  tone?: 'a' | 'b';
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

export const CollapsiblePanel: React.FC<CollapsiblePanelProps> = ({
  title,
  summary,
  headerRight,
  defaultOpen = true,
  open: controlledOpen,
  onToggle,
  tone = 'a',
  className = '',
  bodyClassName = 'p-3.5 space-y-3',
  children,
}) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const handleToggle = () => {
    if (onToggle) {
      onToggle();
    } else if (!isControlled) {
      setUncontrolledOpen((prev) => !prev);
    }
  };

  const surfaceBg = tone === 'a' ? 'bg-[#161920]' : 'bg-[#1B1F28]';
  const headerBg = tone === 'a' ? 'bg-[#1D212B]' : 'bg-[#232834]';

  return (
    <section
      className={`shrink-0 rounded-lg border border-white/[0.08] ${surfaceBg} ${className}`}
    >
      <div
        className={`px-3 py-2.5 flex items-center justify-between gap-2 ${headerBg} ${
          open ? 'rounded-t-lg border-b border-white/[0.07]' : 'rounded-lg'
        }`}
      >
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={open}
          className="flex items-center gap-1.5 min-w-0 flex-1 text-left group cursor-pointer"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 group-hover:text-white shrink-0 transition-transform duration-150 ${
              open ? 'rotate-0' : '-rotate-90'
            }`}
          />
          <span className="text-xs font-semibold text-slate-200 group-hover:text-white tracking-wide truncate">
            {title}
          </span>
          {summary && (
            <span className="text-[11px] font-mono-tabular text-slate-400 truncate ml-1">
              {summary}
            </span>
          )}
        </button>

        {headerRight && (
          <div className="flex items-center gap-1.5 shrink-0">{headerRight}</div>
        )}
      </div>

      {open && <div className={bodyClassName}>{children}</div>}
    </section>
  );
};
