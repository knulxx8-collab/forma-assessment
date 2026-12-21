const paths = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  right: 'm9 6 6 6-6 6',
  time: 'M12 3a9 9 0 1 0 .001 0M12 7v5l3 2',
  lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  info: 'M12 3a9 9 0 1 0 .001 0M12 11v5M12 7.8v.4',
  lose: 'M3 6l6 6 4-4 8 9m-7 0h7v-7',
  gain: 'M3 18l6-6 4 4 8-9m-7 0h7v7',
  hold: 'M3 13c5-13 13 11 18-2M4 7c4-6 10 6 15 1M5 17c4-1 10 7 14 1',
  edit: 'M15 5l4 4M4 20l5-1L21 7l-4-4L5 15Z',
  check: 'm4 12 5 5L20 6',
  close: 'm6 6 12 12M18 6 6 18',
  spark: 'M12 2q1 9 10 10-9 1-10 10Q11 13 2 12 11 11 12 2Z',
}

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
export function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 40 38" aria-hidden="true">
        <path fill="#ef572d" d="M2 36L10 11Q13 2 23 2H40L34 11H23Q19 11 18 15L11 36Z" />
        <path fill="#174d47" d="M15 36L21 17H34L28 25H25L22 36Z" />
      </svg>
      Forma
    </div>
  )
}
