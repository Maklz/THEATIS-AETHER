import React from 'react';

interface StatusDotProps {
  status?: 'active' | 'online' | 'warning' | 'error' | 'offline' | 'idle';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  pulse?: boolean;
}

export const StatusDot: React.FC<StatusDotProps> = ({
  status = 'active',
  size = 'md',
  className = '',
  pulse = true,
}) => {
  const sizeClasses = {
    sm: 'w-1.5 h-1.5',
    md: 'w-2 h-2',
    lg: 'w-3 h-3',
  }[size];

  const colorClasses = {
    active: 'bg-emerald-700',
    online: 'bg-emerald-700',
    warning: 'bg-yellow-700',
    error: 'bg-status-error',
    offline: 'bg-neutral-500',
    idle: 'bg-status-info',
  }[status];

  return (
    <span
      className={`inline-block rounded-full shrink-0 ${sizeClasses} ${colorClasses} ${
        pulse ? 'animate-pulse' : ''
      } ${className}`}
    />
  );
};
