"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export type Column<Row> = { name: string; cell: (row: Row) => ReactNode; className?: string };

/** Picks the first layout that fits without sideways scrolling: every column, then without the spare ones, then a list. */
function fit(box: HTMLElement) {
  // A list is far taller than columns. If the page became shorter while columns are tried, the browser would scroll it up.
  box.style.minHeight = `${box.offsetHeight}px`;
  for (const layout of ["columns", "fewer", "list"]) {
    box.dataset.layout = layout;
    if (box.scrollWidth <= box.clientWidth) break;
  }
  box.style.minHeight = "";
}

/**
 * The only way a list of records is drawn. As a list, each cell shows its column's name beside it.
 * The roles repeat what the elements already mean, because Safari forgets it once a table is not laid out as one.
 */
export function DataTable<Row extends { id: string }>({ label, columns, rows, selected, empty }: {
  label: string; columns: Column<Row>[]; rows: Row[]; selected?: string; empty: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = box.current!;
    fit(element);
    // In the next frame, because a new layout changes the size being watched and the browser would report a loop.
    const watcher = new ResizeObserver(() => requestAnimationFrame(() => fit(element)));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [rows]);
  // The message has its place from the start. A screen reader may skip one that arrives together with its words.
  return <div className="table-scroll" ref={box}><p className="empty-row" aria-live="polite">{!rows.length && empty}</p>
    {rows.length > 0 && <table role="table" aria-label={label}>
      <thead role="rowgroup"><tr role="row">{columns.map(({ name, className }) =>
        <th key={name} role="columnheader" scope="col" className={className}>{name}</th>)}</tr></thead>
      <tbody role="rowgroup">{rows.map((row) => <tr key={row.id} role="row" className={row.id === selected ? "selected-run" : undefined}>
        {columns.map(({ name, cell, className }) => <td key={name} role="cell" data-name={name} className={className}>{cell(row)}</td>)}</tr>)}</tbody>
    </table>}</div>;
}
