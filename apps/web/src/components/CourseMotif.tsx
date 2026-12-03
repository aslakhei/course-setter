/**
 * A short course drawn in thin lines (start, legs, three controls, finish), for the club header. Purely
 * decorative; drawn in the current text colour, as high as the band and anchored to its right edge. Left
 * out on narrow screens, where it would run behind the club name.
 */
export function CourseMotif({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 170"
      preserveAspectRatio="xMaxYMid meet"
      className={`pointer-events-none absolute inset-0 hidden h-full w-full md:block ${className}`}
      aria-hidden="true"
    >
      <g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
        <path d="M640 128 L 656 100 L 672 128 Z" />
        <line x1="670" y1="110" x2="738" y2="76" />
        <circle cx="758" cy="66" r="20" />
        <line x1="776" y1="76" x2="868" y2="118" />
        <circle cx="888" cy="126" r="20" />
        <line x1="906" y1="116" x2="990" y2="58" />
        <circle cx="1008" cy="46" r="20" />
        <line x1="1024" y1="58" x2="1096" y2="110" />
        <circle cx="1112" cy="122" r="13" />
        <circle cx="1112" cy="122" r="20" />
      </g>
      <g fill="currentColor" fontFamily="inherit" fontSize="18" fontWeight="700">
        <text x="780" y="48">
          1
        </text>
        <text x="912" y="160">
          2
        </text>
        <text x="1030" y="30">
          3
        </text>
      </g>
    </svg>
  )
}
