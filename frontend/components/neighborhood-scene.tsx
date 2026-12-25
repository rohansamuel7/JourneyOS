/** Three houses and a tree on a hill. The sky and the sun or moon above them belong to what this sits in. */
export function NeighborhoodScene() {
  return <svg viewBox="0 0 220 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <ellipse cx="110" cy="124" rx="150" ry="26" fill="var(--grass)" />
    <rect x="18" y="52" width="46" height="56" rx="6" fill="var(--pink)" /><path d="M12 54 41 30l29 24z" fill="var(--block-text)" />
    <rect x="27" y="64" width="12" height="13" rx="3" fill="var(--yellow)" /><rect x="45" y="64" width="12" height="13" rx="3" fill="var(--pink-shade)" />
    <rect x="35" y="88" width="13" height="20" rx="6" fill="var(--block-text)" />
    <rect x="76" y="26" width="52" height="82" rx="7" fill="var(--blue)" />
    <rect x="84" y="36" width="14" height="14" rx="3" fill="var(--blue-shade)" /><rect x="106" y="36" width="14" height="14" rx="3" fill="var(--yellow)" />
    <rect x="84" y="58" width="14" height="14" rx="3" fill="var(--yellow)" /><rect x="106" y="58" width="14" height="14" rx="3" fill="var(--blue-shade)" />
    <rect x="95" y="84" width="15" height="24" rx="7" fill="var(--block-text)" />
    <rect x="140" y="58" width="50" height="50" rx="6" fill="var(--coral-strong)" /><path d="M134 60h62l-10-17h-42z" fill="var(--block-text)" />
    <rect x="149" y="70" width="13" height="14" rx="3" fill="var(--yellow)" /><rect x="169" y="82" width="13" height="26" rx="6" fill="var(--block-text)" />
    <rect x="203" y="82" width="5" height="26" rx="2" fill="var(--block-text)" /><circle cx="205.5" cy="74" r="14" fill="var(--tree)" />
  </svg>;
}
