import React from 'react'

export default function BrandLogo({ className = 'h-11 w-11' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="FaceGuard AI Logo"
    >
      <defs>
        <linearGradient id="brandBg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#020617" />
        </linearGradient>
        <linearGradient id="brandAccent" x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#brandBg)" />
      <rect x="2" y="2" width="60" height="60" rx="14" stroke="url(#brandAccent)" strokeOpacity="0.45" strokeWidth="2" />
      <path
        d="M32 10L50 17.5V31.5C50 42.8 42.1 51.9 32 55C21.9 51.9 14 42.8 14 31.5V17.5L32 10Z"
        fill="#0b1324"
        stroke="url(#brandAccent)"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path
        d="M21 28C21 21.9 25.9 17 32 17C38.1 17 43 21.9 43 28H21Z"
        fill="url(#brandAccent)"
      />
      <path
        d="M18.5 28.5H45.5"
        stroke="#e2e8f0"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M23.5 34.5C23.5 39.2 27.3 43 32 43C36.7 43 40.5 39.2 40.5 34.5"
        stroke="#22d3ee"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <circle cx="32" cy="35" r="2.6" fill="#10b981" />
    </svg>
  )
}
