import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  children,
  className = '',
  disabled,
  ...props
}) => {
  const sizeClasses = {
    sm: 'px-2.5 py-1 text-xs',
    md: 'px-4 py-2 text-xs sm:text-sm',
    lg: 'px-6 py-3 text-sm sm:text-base',
  }[size];

  const variantClasses = {
    primary: 'bg-yellow-700 hover:bg-yellow-700 text-black font-extrabold shadow-md active:scale-95 border border-yellow-700',
    gold: 'bg-accent-gold hover:bg-yellow-700 text-black font-extrabold shadow-md active:scale-95 border border-accent-gold',
    secondary: 'bg-panel hover:bg-panel-alt text-foreground border border-border active:scale-95',
    ghost: 'bg-transparent hover:bg-neutral-200/5 text-neutral-700 hover:text-neutral-900 border border-transparent',
    danger: 'bg-status-error/20 hover:bg-status-error/30 text-status-error border border-status-error/40 active:scale-95',
  }[variant];

  return (
    <button
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 font-sans font-bold uppercase tracking-wider rounded-xl transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${sizeClasses} ${variantClasses} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};
