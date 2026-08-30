import React from 'react';

interface SectionHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  icon: Icon,
  action,
  className = '',
}) => {
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-900/10 pb-4 ${className}`}>
      <div className="flex items-center gap-3">
        {Icon && (
          <div className="w-9 h-9 rounded-xl bg-yellow-700/10 border border-yellow-700/30 flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5 text-yellow-800" />
          </div>
        )}
        <div>
          <h2 className="text-base sm:text-lg font-extrabold font-sans uppercase text-neutral-900 tracking-wide">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs font-sans text-neutral-600 mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};
