import React from 'react';
export function StudyGraph() {
  return (
    <svg className="nn-graph" aria-hidden="true" viewBox="0 0 320 280" preserveAspectRatio="xMidYMid slice">
      <defs>
        <pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M28 0H0V28" fill="none" stroke="#918aff" strokeOpacity=".19" />
        </pattern>
        <linearGradient id="fade">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".5" stopColor="white" />
        </linearGradient>
        <mask id="ms">
          <rect width="100%" height="100%" fill="url(#fade)" />
        </mask>
        <linearGradient id="paint" x2="0" y2="1">
          <stop stopColor="#9486ff" stopOpacity=".46" />
          <stop offset="1" stopColor="#7b6bf9" stopOpacity="0" />
        </linearGradient>
        <filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      <g mask="url(#ms)">
        <rect width="100%" height="100%" fill="url(#grid)" />
        <path d="M0 224H320 M112 0V280" stroke="#ada5ed" opacity=".42" />
        <path d="M0 187 C103 285 144 70 217 112 S275 217 346 5 L346 250H0Z" fill="url(#paint)" opacity=".3" />
        <path d="M0 187 C103 285 144 70 217 112 S275 217 346 5 L346 250H0Z" fill="url(#paint)" />
        <path d="M55 253L261 13" stroke="#cac1ff" strokeWidth="1.5" strokeDasharray="5 6" />
        <path
          id="curve"
          d="M0 187 C103 285 144 70 217 112 S275 217 346 5"
          fill="none"
          stroke="#c6b9ff"
          strokeWidth="3"
        />
        <use href="#curve" filter="url(#glow)" strokeWidth="9" />
        <circle cx="157" cy="130" r="16" fill="#8e82ff" filter="url(#glow)" />
        <circle cx="157" cy="130" r="6" fill="white" stroke="#9b89ff" strokeWidth="3" />
        <text x="110" y="94" fill="#d6caff" fontFamily="Georgia" fontStyle="italic" fontSize="22">
          f′(x)
        </text>
      </g>
    </svg>
  );
}
