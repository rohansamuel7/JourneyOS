/** A record exactly as it was saved. It can take focus, because a long one scrolls and the keyboard has to reach it. */
export function RawRecord({ value }: { value: unknown }) {
  return <pre role="group" aria-label="Saved record" tabIndex={0}>{JSON.stringify(value, null, 2)}</pre>;
}
