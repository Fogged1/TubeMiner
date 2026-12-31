import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface PresetPreviewOption<T extends string = string> {
  value: T;
  label: string;
  badge?: string;
  subtitle?: string;
  group?: string;
  miniImage: string;
  cardImage?: string;
  fallbackImage?: string;
}

interface PresetPreviewSelectProps<T extends string> {
  value: T;
  options: PresetPreviewOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  size?: 'default' | 'compact' | 'xs';
  ariaLabel?: string;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function PresetPreviewSelect<T extends string>({
  value,
  options,
  onChange,
  className = '',
  size = 'default',
  ariaLabel,
}: PresetPreviewSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number>(-1);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedIndex = useMemo(
    () => Math.max(0, options.findIndex((o) => o.value === value)),
    [options, value]
  );
  const selected = options[selectedIndex] ?? options[0];

  const groupedSections = useMemo(() => {
    const sections: Array<{ group?: string; items: Array<{ option: PresetPreviewOption<T>; flatIdx: number }> }> = [];
    options.forEach((option, flatIdx) => {
      const last = sections[sections.length - 1];
      if (!last || last.group !== option.group) {
        sections.push({ group: option.group, items: [{ option, flatIdx }] });
      } else {
        last.items.push({ option, flatIdx });
      }
    });
    return sections;
  }, [options]);

  const computePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const desiredWidth = Math.min(
      viewportW - margin * 2,
      Math.max(rect.width, size === 'xs' ? 280 : 300)
    );
    const left = Math.max(margin, Math.min(rect.left, viewportW - desiredWidth - margin));

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < 240 && spaceAbove > spaceBelow;

    if (openUpward) {
      setMenuPos({
        bottom: viewportH - rect.top + 6,
        left,
        width: desiredWidth,
        maxHeight: Math.min(360, Math.max(180, spaceAbove - 10)),
      });
    } else {
      setMenuPos({
        top: rect.bottom + 6,
        left,
        width: desiredWidth,
        maxHeight: Math.min(360, Math.max(180, spaceBelow - 10)),
      });
    }
  }, [size]);

  useEffect(() => {
    if (!open) return;
    computePosition();
    setHoveredIdx(selectedIndex);

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleResize = () => computePosition();
    const handleScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      computePosition();
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open, computePosition, selectedIndex]);

  useEffect(() => {
    if (!open || !menuRef.current) return;
    const activeEl = menuRef.current.querySelector<HTMLElement>('[data-selected="true"]');
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHoveredIdx((prev) => (prev + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHoveredIdx((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && hoveredIdx >= 0 && options[hoveredIdx]) {
      e.preventDefault();
      onChange(options[hoveredIdx].value);
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  const triggerThumbClasses =
    size === 'xs'
      ? 'w-6 h-4 rounded-[3px]'
      : size === 'compact'
        ? 'w-9 h-6 rounded'
        : 'w-11 h-[30px] rounded-md';

  const triggerPaddingClasses =
    size === 'xs'
      ? 'px-1.5 py-0.5 text-[10px] gap-1.5 rounded-md'
      : size === 'compact'
        ? 'px-2 py-1 text-xs gap-2 rounded-lg'
        : 'px-2.5 py-1.5 text-xs gap-2.5 rounded-lg';

  const activePreviewOption =
    open && hoveredIdx >= 0 && options[hoveredIdx] ? options[hoveredIdx] : selected;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`w-full bg-[#F7F7F9] border border-[#E2E2E7] hover:border-[#C7C7D1] focus:outline-none focus:bg-white focus:border-[#F58216] transition-all flex items-center justify-between text-left cursor-pointer ${triggerPaddingClasses} ${
          open ? 'bg-white border-[#F58216] ring-2 ring-[#F58216]/20' : ''
        } ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {selected && (
            <img
              src={selected.miniImage}
              alt=""
              onError={(e) => {
                if (selected.fallbackImage && e.currentTarget.src !== selected.fallbackImage) {
                  e.currentTarget.src = selected.fallbackImage;
                }
              }}
              className={`${triggerThumbClasses} object-cover border border-black/10 bg-[#ECECF0] shrink-0`}
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-semibold text-[#161618] truncate">{selected?.label}</span>
              {selected?.badge && size !== 'xs' && (
                <span className="text-[10px] font-mono font-semibold text-[#D96B0B] bg-[#FFF7ED] border border-[#F58216]/25 px-1.5 py-0.5 rounded shrink-0">
                  {selected.badge}
                </span>
              )}
            </div>
          </div>
        </div>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#6E6E73] shrink-0 transition-transform ${
            open ? 'rotate-180 text-[#D96B0B]' : ''
          }`}
        />
      </button>

      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            tabIndex={-1}
            onKeyDown={handleKeyDown}
            style={{
              position: 'fixed',
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.left,
              width: menuPos.width,
              zIndex: 9999,
            }}
            className="bg-white border border-[#DCDCE2] rounded-xl shadow-[0_16px_40px_rgba(0,0,0,0.16)] overflow-hidden flex flex-col"
          >
            {/* Compact live preview header for hovered/selected style */}
            {activePreviewOption?.cardImage && (
              <div className="px-2.5 py-2 bg-[#FAFAFC] border-b border-[#ECECF0] flex items-center gap-2.5 shrink-0">
                <img
                  src={activePreviewOption.cardImage}
                  alt={`${activePreviewOption.label} preview`}
                  onError={(e) => {
                    if (
                      activePreviewOption.fallbackImage &&
                      e.currentTarget.src !== activePreviewOption.fallbackImage
                    ) {
                      e.currentTarget.src = activePreviewOption.fallbackImage;
                    }
                  }}
                  className="w-[84px] h-[50px] rounded-md object-cover border border-black/10 bg-[#ECECF0] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-[#161618] truncate">
                      {activePreviewOption.label}
                    </span>
                    {activePreviewOption.badge && (
                      <span className="text-[10px] font-mono font-semibold text-[#D96B0B] shrink-0">
                        {activePreviewOption.badge}
                      </span>
                    )}
                  </div>
                  {activePreviewOption.subtitle && (
                    <p className="text-[11px] text-[#6E6E73] line-clamp-2 leading-snug mt-0.5">
                      {activePreviewOption.subtitle}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div
              style={{ maxHeight: menuPos.maxHeight }}
              className="overflow-y-auto py-1"
            >
              {groupedSections.map((section, sIdx) => (
                <div key={section.group || `sec-${sIdx}`}>
                  {section.group && (
                    <div className="sticky top-0 z-10 px-3 py-1.5 bg-[#F4F4F7]/95 backdrop-blur-xs border-y border-[#ECECF0] first:border-t-0 text-[10px] font-bold uppercase tracking-wider text-[#6E6E73]">
                      {section.group}
                    </div>
                  )}
                  {section.items.map(({ option, flatIdx }) => {
                    const isSelected = option.value === value;
                    const isHighlighted = flatIdx === hoveredIdx;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        data-selected={isSelected ? 'true' : undefined}
                        onMouseEnter={() => setHoveredIdx(flatIdx)}
                        onClick={() => {
                          onChange(option.value);
                          setOpen(false);
                          triggerRef.current?.focus();
                        }}
                        className={`w-full px-2.5 py-1.5 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#FFF7ED]'
                            : isHighlighted
                              ? 'bg-[#F5F5F7]'
                              : 'bg-white hover:bg-[#F5F5F7]'
                        }`}
                      >
                        <img
                          src={option.miniImage}
                          alt=""
                          loading="lazy"
                          onError={(e) => {
                            if (option.fallbackImage && e.currentTarget.src !== option.fallbackImage) {
                              e.currentTarget.src = option.fallbackImage;
                            }
                          }}
                          className="w-[54px] h-[36px] rounded-md object-cover border border-black/10 bg-[#ECECF0] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-xs truncate ${
                                isSelected ? 'font-bold text-[#B45309]' : 'font-semibold text-[#161618]'
                              }`}
                            >
                              {option.label}
                            </span>
                            {option.badge && (
                              <span className="text-[10px] font-mono text-[#6E6E73] shrink-0">
                                {option.badge}
                              </span>
                            )}
                          </div>
                          {option.subtitle && (
                            <div className="text-[10px] text-[#6E6E73] truncate mt-0.5">
                              {option.subtitle}
                            </div>
                          )}
                        </div>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-[#E57A17] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
