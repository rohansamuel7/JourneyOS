"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { FigureNotes, FiguresLoading, TodayFigures } from "@/components/today-figures";
import { TodayMessage, type Message } from "@/components/today-message";
import { TodayPanel } from "@/components/today-panel";
import { TodayRecords } from "@/components/today-records";
import { TodaySky } from "@/components/today-sky";
import { TodayTasks } from "@/components/today-tasks";
import { useOpenCounts } from "@/components/open-cases";
import { Select } from "@/components/ui/fields";
import { RefreshButton } from "@/components/ui/refresh-button";
import { TryAgain } from "@/components/ui/try-again";
import { useDetailFocus } from "@/components/ui/use-detail-focus";
import { useMessage } from "@/components/ui/use-message";
import { useReturn } from "@/components/ui/use-return";
import { HealthError } from "@/lib/api";
import type { Filters } from "@/lib/dashboard-api";
import { figures, periods } from "@/lib/figures";
import { easternDay } from "@/lib/format";
import type { PropertyRecord } from "@/lib/records";
import { buildingsIn, emergencies, headline, subline, tasks, windows, type Building, type Kind, type Task } from "@/lib/today";
import { loadToday, oldRecords, type Loaded } from "@/lib/today-api";

/** `loaded` stays while newer records are read, so the page does not collapse and jump, and also with an `error`, so that nothing that is open is lost. */
type State = { busy: boolean; loaded?: Loaded; error?: string };
/** Whether these records are about the property and the period that are chosen now. */
const belongTo = ({ filters: { property, hours } }: Loaded, chosen: Filters) => property === chosen.property && hours === chosen.hours;

/** What stands in the sky before the first records are here. */
const empty: Building[] = [{ color: "coral", places: windows([], []) }];

/** The time to the minute, for as long as there are no records that say when they were read. The page is built in advance, so only the browser knows it. */
const useNow = () => useSyncExternalStore(() => () => {}, () => Math.floor(Date.now() / 60000) * 60000, () => undefined);

export function Dashboard() {
  const [filters, setFilters] = useState<Filters>({ property: "", workflow: "", hours: 168, offset: 0, revision: 0 });
  const [{ busy, loaded, error }, setState] = useState<State>({ busy: true });
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [kind, setKind] = useState<Kind>();
  // The case in the panel, and the same case for as long as it has to stay there.
  const [picked, setPicked] = useState<string>(), [held, setHeld] = useState<Task>();
  const { message, setMessage, tell } = useMessage<Message>();
  const counts = useOpenCounts(loaded?.data.metrics), now = useNow(), at = loaded?.at ?? now;
  const { ref: panel, focus: showPanel } = useDetailFocus(), acted = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    loadToday(filters, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setState({ busy: false, loaded: { data, filters, at: Date.now() } });
      setProperties(data.properties.items);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setState(({ loaded }) => ({ busy: false, loaded: loaded && belongTo(loaded, filters) ? loaded : undefined,
        error: failure instanceof HealthError ? failure.message : "Workspace records could not be loaded." }));
    });
    return () => controller.abort();
  }, [filters]);

  function reload(changes: Partial<Filters> = {}) {
    setState((before) => ({ busy: true, loaded: before.loaded }));
    setFilters((before) => ({ ...before, ...changes, revision: before.revision + 1 }));
  }
  useReturn(reload);
  function choose(task: Task) {
    setPicked(task.id);
    showPanel();
  }
  /** The case is back on the list, so it is chosen again, also when only leasing was shown. */
  function undone(last: Message) {
    // Another step may have been saved in the meantime, and its message stays.
    setMessage((shown) => shown === last ? undefined : shown);
    setKind((shown) => shown === "LEASING" ? undefined : shown);
    setPicked(last.review?.task);
    showPanel();
    reload();
  }

  const data = loaded?.data, items = data && figures(data.metrics, loaded.filters.hours);
  const found = useMemo(() => loaded ? tasks(loaded.data, loaded.at) : [], [loaded]);
  const buildings = data ? buildingsIn(data, found) : empty, lit = buildings.flatMap(({ places }) => places).filter((place) => place.tasks.length).length;
  const shown = kind ? found.filter((task) => task.kind === kind) : found, current = shown.find((task) => task.id === picked) ?? (held?.id === picked ? held : undefined) ?? shown[0];
  // An open case stays open when a more pressing one comes in. While the list is being read, a case that was just asked for may still be on its way.
  if (!busy && current && current.id !== picked) setPicked(current.id);
  const quiet = loaded?.filters.hours === 24 && items?.[1].none && items[2].none;
  const place = data && data.properties.total > 1 ? data.properties.items.find(({ id }) => id === loaded.filters.property)?.name : undefined;
  // Only the first records say whether there is a property to choose. Until then the filters keep their place, and nobody sees them.
  const waiting = !properties.length && !loaded && !error;

  /**
   * The button that saved a step goes away with it. Without this the keyboard would start again at the top of the page.
   * When the case went as well, the next one also comes into view, because it can be much shorter.
   */
  const keepPlace = useCallback((another?: boolean) => {
    if (acted.current && document.activeElement === document.body) {
      if (another) showPanel(); else panel.current?.focus({ preventScroll: true });
    }
    acted.current = false;
  }, [panel, showPanel]);
  useEffect(() => keepPlace(true), [current?.id, keepPlace]);

  return <>
    <TodaySky day={at ? easternDay(at) : undefined} busy={busy} buildings={buildings} onChoose={(task) => { setKind(undefined); choose(task); }}
      title={error ? "We could not check what needs you." : data ? headline(found.length, data.cases.has_more, place) : "Checking what needs you…"}
      line={data && !error ? subline(found, lit, data.metrics.metrics.active_journeys.value, place) : undefined}>
      <RefreshButton records="data" compact className="border-0 bg-transparent p-0 hover:bg-transparent" onClick={() => reload()} />
      <div className={waiting ? "sky-filters invisible" : "sky-filters"}>
        {properties.length === 1 && <p>{properties[0].name}</p>}
        {(waiting || properties.length > 1) && <Select aria-label="Property" value={filters.property} onChange={(event) => reload({ property: event.target.value, offset: 0 })}>
          <option value="">All properties</option>
          {properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</Select>}
        <Select aria-label="Reporting period" value={filters.hours} onChange={(event) => reload({ hours: Number(event.target.value), offset: 0 })}>
          {periods.map(({ hours, name }) => <option key={hours} value={hours}>{name}</option>)}</Select></div>
    </TodaySky>
    {error && <div className="data-error" role="alert">{data ? <p>{oldRecords}</p> : <><h2>Today could not be loaded</h2><p>{error}</p></>}
      <TryAgain variant="default" onPress={reload} /></div>}
    {!data || !items ? !error && <><FiguresLoading now={now} hours={filters.hours} />
      <div className="today"><p className="task-list data-loading" aria-live="polite">Loading workspace…</p><div className="task-panel data-loading" /></div></> : <>
        <TodayFigures items={items} counts={counts.counts} />
        <FigureNotes items={items} period={data.metrics} onWeek={quiet ? () => reload({ hours: 168, offset: 0 }) : undefined} />
        <section className="today" aria-label="Needs you">
          <TodayTasks tasks={shown} kind={kind} hidden={emergencies(found) - emergencies(shown)} selected={current?.id} incomplete={data.incomplete} cut={data.cut} more={data.cases.has_more}
            onKind={setKind} onChoose={choose} />
          <div className="task-panel" ref={panel} tabIndex={-1} role="group" aria-label="Selected case">{current
            ? <TodayPanel key={current.id} task={current} data={data} old={!!error} onChange={() => reload()} onHold={setHeld} onStep={keepPlace}
              onTell={(next) => { acted.current = true; tell(next); }} />
            : <div className="task-none"><strong>Nice work</strong><span>Pick another list, or enjoy the quiet.</span></div>}</div>
        </section>
      </>}
    <TodayRecords loaded={loaded} failed={!!error} counts={counts} filters={filters} busy={busy} onReload={reload} />
    <TodayMessage message={message} onUndone={undone} onClose={() => { tell(); panel.current?.focus({ preventScroll: true }); }} />
  </>;
}
