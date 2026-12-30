import React from 'react';
import './CustomControls.css';

interface CustomToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  variant?: 'blue' | 'amber';
  className?: string;
  'aria-label'?: string;
}

export const CustomToggle: React.FC<CustomToggleProps> = ({
  checked, onChange, className = '', 'aria-label': label = 'Toggle option',
}) => <button type="button" role="switch" aria-checked={checked} aria-label={label}
  className={`app-toggle ${className}`}
  onClick={event => { event.stopPropagation(); onChange(!checked); }}>
  <span aria-hidden="true" />
</button>;
