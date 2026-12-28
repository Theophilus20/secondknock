/**
 * One hook used twice makes the S: black for the first visit, orange for the second knock landing on it.
 * The same shape is in art/logo.mjs, which draws the icons.
 */
const HOOK = "M49.5 12.2H23.6a9.9 9.9 0 0 0 0 19.8H32";

export function Logo() {
  return (
    <svg className="logo" viewBox="6 5 52 54" aria-hidden="true" fill="none" strokeLinecap="round" strokeWidth="13.5">
      <path d={HOOK} stroke="currentColor" />
      <g className="knock2">
        <path d="M32 32h6" stroke="var(--paper)" strokeWidth="18.7" />
        <path d={HOOK} transform="rotate(180 32 32)" stroke="#ff5a2a" />
      </g>
    </svg>
  );
}
