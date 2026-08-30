import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'gold' | 'info' | 'success' | 'danger' | 'sage' | 'outline';
  size?: 'sm' | 'md';
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'default',
  size = 'md',
  className = '',
}) => {
  const sizeClasses = size === 'sm' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs';
  
  const variantClasses = {
    default: 'bg-panel-alt text-foreground border-border',
    gold: 'bg-primary/10 text-foreground border-primary/30',
    info: 'bg-status-info/10 text-status-info border-status-info/30',
    success: 'bg-status-ok/10 text-status-ok border-status-ok/30',
    danger: 'bg-status-error/10 text-status-error border-status-error/30',
    sage: 'bg-primary/10 text-foreground border-primary/30 font-bold',
    outline: 'bg-transparent text-muted-foreground border-border',
  }[variant];

  return (
    <span className={`inline-flex items-center gap-1 font-sans font-bold uppercase tracking-wider border rounded-md ${sizeClasses} ${variantClasses} ${className}`}>
      {children}
    </span>
  );
};
