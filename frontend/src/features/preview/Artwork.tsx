export default function Friends() {
  const ink = '#29183e'
  const smile = (
    <g fill={ink}>
      <ellipse cx="-12" cy="-4" rx="3" ry="6" />
      <ellipse cx="12" cy="-4" rx="3" ry="6" />
      <path d="M-12 8Q0 24 12 8" strokeWidth="4" fill="none" />
    </g>
  )
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 560 320"
      fill="none"
      stroke={ink}
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="278" cy="294" rx="228" ry="9" fill="#c5b0fc" stroke="none" />
      <g strokeWidth="8">
        <path d="M130 222q-5 39-29 48m70-47 23 45m59-69-25 50m70-37 24 60m71-44-25 45m60-49q8 29 29 14" />
        <path d="M105 175q-44 23-48-13m122 29 52-56m92-27q25-20 60 31m56 43q42 15 54-51" />
      </g>
      <g fill={ink}>
        <path d="M110 266q-38-36-53-10l40 32zm79-1q40-12 41 19l-43 3zm46-18q-17-28-36-23-9 3-8 12l32 29zm80 22q33-11 39 17l-40 3zm47 1q44-1 36 19h-43zm91-36q14-36 34-17l-22 39z" />
      </g>
      <g transform="rotate(-14 143 170)">
        <path d="M94 134 79 58 94 55 110 136" fill="#ff774f" />
        <path d="M77 117v-14q0-7 9-7h104q8 0 8 7v14" fill="white" />
        <path d="M80 119h117l-13 111q-48 18-89 0Z" fill="#ff914f" />
        <rect x="69" y="111" width="139" height="16" rx="8" fill="#fffce9" />
        <path d="M96 218q40 14 88 0" stroke="#ffdc6b" strokeWidth="8" />
        <g transform="translate(143 168)">{smile}</g>
      </g>
      <g transform="rotate(10 275 130)">
        <path
          d="M214 31l15 12 16-12 15 12 16-12 16 12 16-12 16 12 15-12v187l-15-12-16 12-16-12-16 12-16-12-15 12-16-12-15 12Z"
          fill="#fffdf5"
        />
        <path d="M232 67h44m34 0h9m-87 15h67m11 0h9m-87 84h87" strokeWidth="5" />
        <path d="M232 181h87" strokeDasharray="5 9" strokeWidth="3" />
        <g transform="translate(275 120) scale(1.15)">{smile}</g>
        <g stroke="none" fill="#ffb9bd">
          <ellipse cx="245" cy="130" rx="9" ry="5" />
          <ellipse cx="306" cy="130" rx="9" ry="5" />
        </g>
      </g>
      <g transform="rotate(13 412 172)">
        <path d="M343 104q67-24 134 0l-22 63q-8 40-19 48-28 44-45 9Z" fill="#ffdc46" />
        <path
          d="M341 115q65-30 138 0c14 1 19-24 2-30q-74-27-145 0c-14 6-15 31 5 30Z"
          fill="#ff8b52"
        />
        <path d="M353 92l21-5m64 2 12 3" stroke="#ffe89a" strokeWidth="5" />
        <g fill="#ff624e" strokeWidth="3">
          <circle cx="382" cy="127" r="12" />
          <circle cx="442" cy="131" r="15" />
          <circle cx="415" cy="210" r="13" />
        </g>
        <g transform="translate(407 163)">{smile}</g>
      </g>
      <path
        d="M50 167q-27-5-17-26 6-10 13-4-3-18 6-18t11 17q13-9 17 0 7 22-16 31zM487 136q-20-7-13-27l5-18q7-10 13 7l10-18q10-6 11 4l-4 20q18-4 15 7-7 24-23 28Z"
        fill="#fffdf5"
      />
      <g fill="#ffdc46" strokeWidth="3">
        <path d="M173 21q3 24 26 26-22 3-26 25-2-22-23-25 21-3 23-26ZM481 204q4 17 19 19-15 3-19 20-2-17-17-20 15-2 17-19Z" />
      </g>
      <path d="m30 82 17 8m-9-33 19 17m328-46-12 22m42-13-22 17" />
    </svg>
  )
}
