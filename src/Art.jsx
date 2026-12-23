import React from 'react'
export function Genie({ small = false }) {
  return (
    <svg
      className={small ? 'mini' : 'mascot'}
      viewBox={small ? '48 4 114 110' : '0 0 210 120'}
      aria-hidden="true"
    >
      {!small && (
        <g fill="none" strokeLinecap="round" strokeWidth="3">
          <ellipse cx="106" cy="113" rx="33" ry="3.6" fill="#f4e9dd" />
          <path d="M46 36l-10-6m18-4-6-11m115 57 11-4m-9 13 9 3" stroke="#ff8351" />
          <path
            d="M42 85c-4 5-15 1-12-4 5-8 15 13-5 17M170 41c14-2 16-13 11-15-7-2-9 11 7 15"
            stroke="#e6c5ac"
            strokeWidth="2"
          />
          <path
            d="m66 95 2 6 6 2-6 2-2 6-2-6-6-2 6-2zM152 12l3 8 8 3-8 3-3 8-3-8-8-3 8-3z"
            fill="#ffb52e"
          />
          <circle cx="22" cy="52" r="3" fill="#ffc155" />
          <circle cx="151" cy="99" r="2.5" fill="#f77c46" />
        </g>
      )}
      <g transform="rotate(-9 105 57)">
        <path
          fill="#fa501c"
          d="M98 13q7-14 14 0c8 21 16 30 37 37q15 6 0 14c-19 6-31 18-37 37q-7 16-14 0C92 83 82 71 61 64q-15-7 0-14C82 43 92 33 98 13Z"
        />
        <path
          d="M71 55q19-6 27-21"
          fill="none"
          stroke="#ff9157"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <g fill="#281e1a">
          <ellipse cx="95" cy="54" rx="3.3" ry="5.6" />
          <ellipse cx="116" cy="54" rx="3.3" ry="5.6" />
        </g>
        <path
          d="M98 65q7 10 15 0"
          stroke="#281e1a"
          strokeWidth="3.4"
          fill="none"
          strokeLinecap="round"
        />
        <path d="M84 62h5m33 0h5" stroke="#ffab78" strokeWidth="5" strokeLinecap="round" />
      </g>
    </svg>
  )
}
export function Bag() {
  return (
    <svg className="bag" viewBox="0 0 190 144" aria-hidden="true">
      <ellipse cx="96" cy="126" rx="55" ry="6" fill="#f3eae0" />
      <g stroke="#ae704e" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" fill="none">
        <path d="M86 53V32q0-21 15-21t15 21v17" strokeWidth="4" stroke="#e6a478" />
        <path fill="#ffd7b0" d="m58 43 16-9 59 5 5 77-17 9-69-7z" />
        <path fill="#efad7a" d="m119 48 14-9 5 77-17 9z" />
        <path fill="#ffdfbd" d="m58 43 61 5 2 77-69-7z" />
        <path d="m129 59 1 52-9 14m9-14 8 5" stroke="#d89160" />
        <path d="M76 56V36q1-17 13-17 14 0 14 19v20" strokeWidth="4" stroke="#a56846" />
        <path d="M76 56V36q1-17 13-17 14 0 14 19v20" strokeWidth="2" stroke="#ffcf98" />
        <path d="M75 81v4m22-3v4m-17 6q5 8 12 1" stroke="#ec6227" strokeWidth="3" />
        <path d="m38 48-9-6m16-3-5-11m107 36 10-5m-8 14 10 2" stroke="#ff9765" strokeWidth="3" />
      </g>
      <path
        fill="#ffb34a"
        d="m38 82 3 8 7 3-7 3-3 8-3-8-8-3 8-3zm112-64 3 8 9 3-9 3-3 9-3-9-8-3 8-3z"
      />
    </svg>
  )
}
