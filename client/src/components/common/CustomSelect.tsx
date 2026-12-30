import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import './CustomSelect.css';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
}

interface CustomSelectProps {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  'aria-label'?: string;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  options, value, onChange, placeholder = 'Select option', className = '', 'aria-label': label,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const selected = options.findIndex(option => option.value === value);

  const open = () => {
    setActive(Math.max(0, selected));
    setIsOpen(true);
  };
  const choose = (index: number) => {
    if (!options[index]) return;
    onChange(options[index].value);
    setIsOpen(false);
    trigger.current?.focus();
  };

  useEffect(() => {
    if (!isOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, id, isOpen]);

  const handleKey = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
    } else if (event.key === 'Tab') {
      setIsOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) open();
      else setActive(index => Math.max(0, Math.min(options.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (isOpen && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      setActive(event.key === 'Home' ? 0 : Math.max(0, options.length - 1));
    } else if (isOpen && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      choose(active);
    }
  };

  return <div ref={container} className={`custom-select ${className}`}>
    <button ref={trigger} type="button" role="combobox" aria-label={label || placeholder}
      aria-expanded={isOpen} aria-controls={isOpen ? `${id}-list` : undefined}
      aria-haspopup="listbox" aria-activedescendant={isOpen && options[active] ? `${id}-option-${active}` : undefined}
      className="custom-select-trigger" onKeyDown={handleKey} onClick={() => isOpen ? setIsOpen(false) : open()}>
      <span className="custom-select-value">{options[selected]?.icon}{options[selected]?.label || placeholder}</span>
      <ChevronDown size={16} className={isOpen ? 'is-open' : ''} />
    </button>
    {isOpen && <div id={`${id}-list`} role="listbox" aria-label={label || placeholder} className="custom-select-menu">
      {options.map((option, index) => <div key={option.value} id={`${id}-option-${index}`} role="option"
        aria-selected={index === selected} className={`custom-select-option ${active === index ? 'is-active' : ''}`}
        onPointerMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
        <span className="custom-option-copy">{option.icon}<span>{option.label}
          {option.description && <small>{option.description}</small>}</span></span>
        {index === selected && <Check size={16} />}
      </div>)}
    </div>}
  </div>;
};
