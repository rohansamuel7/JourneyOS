"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { ConnectionLine } from "@/components/connection-line";
import { SafetyGuidance } from "@/components/safety-guidance";
import { Button } from "@/components/ui/button";
import { FactGrid } from "@/components/ui/facts";
import { ViewFilter } from "@/components/ui/fields";
import { PageHeader } from "@/components/ui/page-header";
import { RawRecord } from "@/components/ui/raw-record";
import { RefreshButton } from "@/components/ui/refresh-button";
import { StatusLabel } from "@/components/ui/status-label";
import { TryAgain } from "@/components/ui/try-again";
import { useReturn } from "@/components/ui/use-return";
import { whatToDo } from "@/lib/api";
import { caseNames, loadCases, type CaseItem, type CaseList } from "@/lib/case-list";
import { savedRecord } from "@/lib/connections";
import { partOfReports } from "@/lib/emergency";
import { easternTime, label } from "@/lib/format";
import { loadJourneyDetail, loadJourneyProjection, type JourneyProjection } from "@/lib/journey-api";
import { propertyIn } from "@/lib/leads";
import { rememberCase } from "@/lib/utils";

type Loaded<T> = { key: string; data?: T; failed?: boolean };

function ThisCase({ item, context, onRefresh }: { item: CaseItem; context: JourneyProjection; onRefresh: () => void }) {
  const facts: [string, React.ReactNode][] = [["Customer", item.who], ["Case", item.issue ?? label(item.kind)], ["Status", <StatusLabel key="status" value={item.status.value}>{item.status.text}</StatusLabel>],
    ["Urgency", item.urgency && label(item.urgency)], ["Property", propertyIn(context)], ["Opened", easternTime(item.openedAt)]];
  return <section className="color-block" data-color="pink" aria-label="This case">
    <div className="card-head"><h2>This case</h2><RefreshButton records="connections" onClick={onRefresh} /></div>
    <div className="block-card line-facts"><FactGrid facts={facts.filter(([, value]) => value)} />
      <Button asChild className="mt-1.5 justify-self-start"><Link href={`/journeys/${item.id}`}>View case details</Link></Button>
      <details><summary>Technical details</summary><RawRecord value={savedRecord(context, item.id)} /></details></div>
  </section>;
}

/** Any case as a line of the records connected to it. */
export function ConnectionsWorkspace() {
  const asked = useSearchParams().get("case") ?? "", [picked, setPicked] = useState(asked);
  const [revision, setRevision] = useState(0), [list, setList] = useState<Loaded<CaseList>>(), [line, setLine] = useState<Loaded<JourneyProjection> & { id: string }>();
  const cases = list?.data?.cases, item = cases?.find(({ id }) => id === picked) ?? cases?.[0], id = item?.id, key = `${id}:${revision}`;
  useEffect(() => {
    const controller = new AbortController();
    loadCases(controller.signal).then((data) => { if (!controller.signal.aborted) setList({ key: String(revision), data }); })
      .catch(() => { if (!controller.signal.aborted) setList((before) => ({ key: String(revision), data: before?.data, failed: true })); });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    loadJourneyDetail(id, controller.signal).then((detail) => loadJourneyProjection(detail, controller.signal)).then((data) => { if (!controller.signal.aborted) setLine({ id, key, data }); })
      .catch(() => { if (!controller.signal.aborted) setLine((before) => ({ id, key, data: before?.id === id ? before.data : undefined, failed: true })); });
    return () => controller.abort();
  }, [id, key]);

  // What is on screen stays until newer records arrive, so the page does not collapse and jump.
  const listBusy = list?.key !== String(revision), lineBusy = !!id && line?.key !== key, context = line?.id === id ? line?.data : undefined;
  const names = cases && caseNames(cases), failed = (!listBusy && list?.failed) || (!lineBusy && line?.failed), reload = () => setRevision((value) => value + 1);
  useReturn(reload);
  return <>
    <PageHeader title="Every case is a line. Follow it.">
      {names && id && <ViewFilter label="Choose a case" value={id} onChange={({ target: { value } }) => { setPicked(value); rememberCase(value); }}>
        {[...names].map(([value, name]) => <option key={value} value={value}>{name}</option>)}</ViewFilter>}
    </PageHeader>
    <div className="line-page" aria-busy={!!context && (listBusy || lineBusy)}>
      {failed && <div className="data-error" role="alert"><p>{context ? "The newest records could not be loaded. These are the ones from before."
        : `The ${cases ? "connections of this case" : "cases"} could not be loaded. ${whatToDo()}`}</p>
        <TryAgain onPress={reload} /></div>}
      {cases && picked && item?.id !== picked && <div className="notice" data-tone="warning" role="alert"><TriangleAlert size={20} aria-hidden="true" /><p><strong>Case not found.</strong>{" "}
        This address leads to a case that is not in the list.{item && " Another one is shown instead."}</p></div>}
      {list?.data?.cut && <div className="notice" data-tone="warning" role="alert"><TriangleAlert size={20} aria-hidden="true" /><p>{partOfReports}</p></div>}
      <SafetyGuidance notice={item?.safety} />
      {cases && !cases.length && <p className="color-block" data-color="mint">No cases are available.</p>}
      {!context && (lineBusy || (!cases && listBusy)) && <p className="data-loading" role="status">{cases ? "Loading the connections of this case…" : "Loading cases…"}</p>}
      {item && context && <ConnectionLine key={item.id} context={context} issue={item.issue}>
        <ThisCase item={item} context={context} onRefresh={reload} /></ConnectionLine>}
      {list?.data?.more && <p>Only the first 1,000 cases are listed here. Every case has the same line on its own page.</p>}
    </div>
  </>;
}
