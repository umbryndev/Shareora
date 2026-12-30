import React from 'react';
import { Check } from 'lucide-react';
import './CustomControls.css';

interface CustomCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  variant?: 'blue' | 'emerald' | 'amber' | 'rose';
  className?: string;
  size?: 'sm' | 'md';
  'aria-label'?: string;
}

export const CustomCheckbox: React.FC<CustomCheckboxProps> = ({
  checked, onChange, className = '', size = 'md', 'aria-label': label = 'Toggle option',
}) => <button type="button" role="checkbox" aria-checked={checked} aria-label={label}
  className={`app-checkbox ${size} ${className}`}
  onClick={event => { event.stopPropagation(); onChange(!checked); }}>
  <Check size={size === 'sm' ? 11 : 13} strokeWidth={2.5} aria-hidden="true" />
</button>;
