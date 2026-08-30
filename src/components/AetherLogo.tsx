import React from 'react';

interface AetherLogoProps {
  className?: string;
  size?: number | string;
  glow?: boolean;
}

export const AetherLogo: React.FC<AetherLogoProps> = ({ 
  className = "w-8 h-8", 
  size,
  glow = true 
}) => {
  const style = size ? { width: typeof size === 'number' ? `${size}px` : size, height: typeof size === 'number' ? `${size}px` : size } : undefined;

  return (
    <div 
      className={`relative flex items-center justify-center shrink-0 select-none ${className}`}
      style={style}
    >
      {/* Soft signal glow */}
      {glow && (
        <div className="absolute inset-0 rounded-full bg-[#4D7CFF]/25 blur-md animate-pulse pointer-events-none" />
      )}

      <svg 
        viewBox="0 0 100 100" 
        fill="none" 
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full relative z-10 drop-shadow-md"
      >
        <defs>
          {/* Outer titanium gradient */}
          <linearGradient id="titaniumRing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3A4256" />
            <stop offset="50%" stopColor="#C7D2E6" />
            <stop offset="100%" stopColor="#1A2233" />
          </linearGradient>

          {/* Inner matte disk gradient */}
          <radialGradient id="matteSurface" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#1C2840" />
            <stop offset="85%" stopColor="#0E1422" />
            <stop offset="100%" stopColor="#070B14" />
          </radialGradient>

          {/* Glowing Trajectory Curve 1 (Left stream ascending to apex) */}
          <linearGradient id="streamLeft" x1="0%" y1="100%" x2="50%" y2="0%">
            <stop offset="0%" stopColor="#4F75FF" stopOpacity="0.4" />
            <stop offset="60%" stopColor="#3A5FCC" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#C6D4FF" stopOpacity="1" />
          </linearGradient>

          {/* Glowing Trajectory Curve 2 (Right stream converging & crossing) */}
          <linearGradient id="streamRight" x1="100%" y1="100%" x2="30%" y2="20%">
            <stop offset="0%" stopColor="#0369A1" stopOpacity="0.3" />
            <stop offset="70%" stopColor="#3A5FCC" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#93C5FD" stopOpacity="1" />
          </linearGradient>

          {/* Horizontal correlation bridge (A crossbar) */}
          <linearGradient id="correlationBridge" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#3A5FCC" stopOpacity="0.2" />
            <stop offset="50%" stopColor="#C6D4FF" stopOpacity="1" />
            <stop offset="100%" stopColor="#3A5FCC" stopOpacity="0.2" />
          </linearGradient>

          <filter id="glowFilter" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Outer Titanium Ring */}
        <circle cx="50" cy="50" r="46" fill="url(#matteSurface)" stroke="url(#titaniumRing)" strokeWidth="3" />
        <circle cx="50" cy="50" r="44.5" stroke="#3A5FCC" strokeOpacity="0.15" strokeWidth="1" />

        {/* Outer subtle orbital tick marks */}
        <circle cx="50" cy="50" r="41" stroke="#33415C" strokeWidth="1" strokeDasharray="3 6" />

        {/* Trajectory Stream 1: Ascending curves forming left leg of stylized 'A' */}
        <path 
          d="M 28 72 C 32 54, 40 34, 50 24" 
          stroke="url(#streamLeft)" 
          strokeWidth="5" 
          strokeLinecap="round"
          filter="url(#glowFilter)"
        />

        {/* Trajectory Stream 2: Ascending curves forming right leg of stylized 'A' */}
        <path 
          d="M 72 72 C 68 54, 60 34, 50 24" 
          stroke="url(#streamRight)" 
          strokeWidth="5" 
          strokeLinecap="round"
          filter="url(#glowFilter)"
        />

        {/* Signal Correlation Bridge (Horizontal A-crossbar with pulse nodes) */}
        <path 
          d="M 33 55 L 67 55" 
          stroke="url(#correlationBridge)" 
          strokeWidth="3.5" 
          strokeLinecap="round"
        />

        {/* Convergence Pulse Apex Node at Top (50, 24) */}
        <circle cx="50" cy="24" r="4.5" fill="#E7ECF4" filter="url(#glowFilter)" />
        <circle cx="50" cy="24" r="2" fill="#4D7CFF" />

        {/* Signal Nodes along the trajectory */}
        <circle cx="33" cy="55" r="2.5" fill="#3A5FCC" />
        <circle cx="67" cy="55" r="2.5" fill="#3A5FCC" />
        <circle cx="50" cy="55" r="3" fill="#E2E8F0" />
      </svg>
    </div>
  );
};
