import { HistoryLog, useLatest, type HistoryPage } from "@/components/work-history";
import "./leasing.css";

/** Everything that was said and saved in one case. A long history starts with its latest entries. */
export function LeasingHistoryBlock(page: HistoryPage) {
  const { entries, more } = useLatest(page);
  return <section className="color-block" data-color="blue" aria-label="Complete leasing timeline">
    <div className="card-head"><h2>Case history</h2>{more}</div>
    <div className="block-card"><HistoryLog entries={entries} page={page} /></div>
  </section>;
}
