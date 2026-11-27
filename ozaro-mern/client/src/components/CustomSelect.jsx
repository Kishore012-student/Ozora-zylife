import React, { useState, useRef, useEffect } from 'react';

/**
 * Ozora CustomSelect Component
 * - Accessible, keyboard friendly (Enter, Space, Escape, Arrow keys)
 * - Beautiful brand emerald & warm orange accent styling
 * - Smooth animated chevron & floating option list with click-outside listener
 * - Works identically in both Client pages and Admin forms/tables
 */
export default function CustomSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Select an option',
  disabled = false,
  className = '',
  size = 'md', // 'sm' | 'md'
  ariaLabel,
  name,
  id,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  // Normalize options: string array or array of { value, label }
  const normalized = options.map(opt =>
    typeof opt === 'object' && opt !== null
      ? { value: opt.value !== undefined ? opt.value : opt.label, label: opt.label || opt.value }
      : { value: opt, label: String(opt) }
  );

  const selectedOpt = normalized.find(opt => String(opt.value) === String(value));
  const displayText = selectedOpt ? selectedOpt.label : placeholder;

  useEffect(() => {
    if (!open) return;
    const onDocClick = e => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = e => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('click', onDocClick, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleSelect = (e, optVal) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (disabled) return;
    setOpen(false);
    if (onChange) {
      onChange({
        target: { value: optVal, name },
        currentTarget: { value: optVal, name },
      });
    }
  };

  const handleKeyDown = e => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setOpen(o => !o);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else {
        const currIdx = normalized.findIndex(o => String(o.value) === String(value));
        const next = normalized[Math.min(normalized.length - 1, currIdx + 1)];
        if (next) handleSelect(next.value);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) setOpen(true);
      else {
        const currIdx = normalized.findIndex(o => String(o.value) === String(value));
        const prev = normalized[Math.max(0, currIdx - 1)];
        if (prev) handleSelect(prev.value);
      }
    }
  };

  return (
    <div
      ref={rootRef}
      className={`oz-select-wrap ${size ? `oz-select--${size}` : ''} ${open ? 'is-open' : ''} ${disabled ? 'is-disabled' : ''} ${className}`}
      id={id}
    >
      <button
        type="button"
        className="oz-select-trigger"
        onClick={() => !disabled && setOpen(o => !o)}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
      >
        <span className={`oz-select-value ${!selectedOpt ? 'is-ph' : ''}`}>
          {displayText}
        </span>
        <span className="oz-select-arrow" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M2.5 4.5L6 8L9.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>

      {open && (
        <ul className="oz-select-menu" role="listbox">
          {normalized.map(opt => {
            const isSelected = String(opt.value) === String(value);
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                className={`oz-select-option ${isSelected ? 'is-selected' : ''}`}
                onMouseDown={e => handleSelect(e, opt.value)}
                onClick={e => handleSelect(e, opt.value)}
              >
                <span>{opt.label}</span>
                {isSelected && (
                  <span className="oz-select-check" aria-hidden="true">✓</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
