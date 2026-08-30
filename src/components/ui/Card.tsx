import React from 'react';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'panel' | 'dark' | 'sage';
  onClick?: () => void;
  role?: string;
  'aria-label'?: string;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  variant = 'default',
  onClick,
  role,
  'aria-label': ariaLabel,
}) => {
  const variantClasses = {
    default: 'bg-card border-border text-foreground',
    panel: 'bg-panel border-border text-foreground',
    dark: 'bg-panel-alt border-border text-foreground',
    sage: 'bg-accent-green/10 text-foreground border-accent-green/30',
  }[variant];

  return (
    <div
      onClick={onClick}
      role={role || (onClick ? 'button' : undefined)}
      tabIndex={onClick ? 0 : undefined}
      aria-label={ariaLabel}
      className={`rounded-2xl border p-4 sm:p-5 shadow-lg transition-all duration-200 ${variantClasses} ${className}`}
    >
      {children}
    </div>
  );
};

export const Panel = Card;
