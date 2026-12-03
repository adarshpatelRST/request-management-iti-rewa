import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type ActionButtonVariant =
  | 'primary'
  | 'indigo'
  | 'teal'
  | 'emerald'
  | 'amber'
  | 'danger'
  | 'neutral'
  | 'ghost';

export interface ActionIconButtonProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  variant?: ActionButtonVariant;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

const VARIANT_CLASSES: Record<ActionButtonVariant, string> = {
  primary:
    'bg-[#1e3a8a] hover:bg-[#172554] text-white border-[#1e3a8a] shadow-2xs',
  indigo:
    'text-[#1e3a8a] bg-indigo-50 hover:bg-indigo-100 border-indigo-200',
  teal: 'bg-[#0f766e] hover:bg-[#115e59] text-white border-[#0f766e] shadow-2xs',
  emerald:
    'text-emerald-800 bg-emerald-100 hover:bg-emerald-200 border-emerald-300',
  amber:
    'text-amber-900 bg-amber-100 hover:bg-amber-200 border-amber-300',
  danger: 'text-rose-600 bg-rose-50 hover:bg-rose-100 border-rose-200',
  neutral: 'text-slate-700 bg-slate-100 hover:bg-slate-200 border-slate-200',
  ghost:
    'text-slate-500 hover:text-[#1e3a8a] bg-transparent hover:bg-indigo-50 border-transparent',
};

interface TooltipCoords {
  top: number;
  left?: number;
  right?: number;
  placement: 'top' | 'bottom';
}

export const ActionIconButton: React.FC<ActionIconButtonProps> = ({
  icon,
  label,
  onClick,
  variant = 'indigo',
  ariaLabel,
  disabled = false,
  className = '',
}) => {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);

  const showTooltip = () => {
    const el = btnRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const placement: 'top' | 'bottom' = rect.top < 46 ? 'bottom' : 'top';
    const top = placement === 'top' ? rect.top - 8 : rect.bottom + 8;

    if (window.innerWidth - rect.right < 130) {
      setCoords({
        top,
        right: Math.max(8, window.innerWidth - rect.right),
        placement,
      });
    } else {
      setCoords({
        top,
        left: Math.min(
          Math.max(rect.left + rect.width / 2, 16),
          window.innerWidth - 16
        ),
        placement,
      });
    }
  };

  const hideTooltip = () => setCoords(null);

  useEffect(() => {
    if (!coords) return;
    const handleScrollOrResize = () => setCoords(null);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [coords]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || label}
        onClick={() => {
          hideTooltip();
          onClick();
        }}
        onMouseEnter={showTooltip}
        onMouseLeave={hideTooltip}
        onFocus={showTooltip}
        onBlur={hideTooltip}
        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer shrink-0 disabled:opacity-50 disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${className}`}
      >
        {icon}
      </button>
      {coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              top: `${coords.top}px`,
              left: coords.left !== undefined ? `${coords.left}px` : undefined,
              right:
                coords.right !== undefined ? `${coords.right}px` : undefined,
              transform:
                coords.left !== undefined
                  ? coords.placement === 'top'
                    ? 'translate(-50%, -100%)'
                    : 'translate(-50%, 0)'
                  : coords.placement === 'top'
                  ? 'translateY(-100%)'
                  : 'translateY(0)',
            }}
            className="fixed z-[120] pointer-events-none px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-semibold shadow-lg whitespace-nowrap"
          >
            {label}
          </div>,
          document.body
        )}
    </>
  );
};
