import type { ComponentProps } from "react";
import { ChevronDown, Search } from "lucide-react";

export function Select({ children, ...props }: ComponentProps<"select">) {
  return <span className="select"><select {...props}>{children}</select><ChevronDown size={16} aria-hidden="true" /></span>;
}

/** Narrows what a page shows. The name and the chosen value read as one line. */
export function ViewFilter({ label, children, ...props }: ComponentProps<"select"> & { label: string }) {
  return <label className="view-filter"><span>{label}</span><Select aria-label={label} {...props}>{children}</Select></label>;
}

export function SearchField({ label, placeholder, value, onChange }: {
  label: string; placeholder: string; value: string; onChange: (value: string) => void;
}) {
  return <label className="search"><Search size={18} aria-hidden="true" />
    <input type="text" enterKeyHint="search" aria-label={label} placeholder={placeholder} value={value}
      onChange={(event) => onChange(event.target.value)} /></label>;
}
