"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { loadSavedWords } from "@/lib/journey-api";

/** What someone has written in the fields of one repair and not saved yet. */
export type Notes = Partial<Record<"order" | "repair" | "urgent" | "feedback", string>>;
type Note = { caseId: string; resident?: string; field: keyof Notes; words: string };

const Kept = createContext<[Note[], Dispatch<SetStateAction<Note[]>>]>([[], () => {}]);
/** On its own, so that writing a note does not draw the lists again with every letter. */
const Unsaved = createContext<ReadonlySet<string>>(new Set());
/** The cases with a note that is not saved yet. */
export const useUnsaved = () => useContext(Unsaved);

/** Stands around the pages, so that a note is not lost when someone opens another report or another page. */
export function RepairNotesKeeper({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<Note[]>([]), kept = useMemo((): [Note[], typeof setNotes] => [notes, setNotes], [notes]);
  const cases = notes.filter(({ words }) => words.trim()).map(({ caseId }) => caseId).sort().join(" "), unsaved = useMemo(() => new Set(cases.split(" ")), [cases]);
  return <Kept value={kept}><Unsaved value={unsaved}>{children}</Unsaved></Kept>;
}

/**
 * The notes about one repair. They belong to its case, because a newer report about it opens as another one. Only
 * feedback also belongs to its `resident`: two people in one home can report the same problem.
 */
export function useRepairNotes(caseId: string, resident?: string) {
  const [kept, setKept] = useContext(Kept);
  const own = useCallback((note: Note) => note.caseId === caseId && (note.field !== "feedback" || note.resident === resident), [caseId, resident]);
  const notes: Notes = Object.fromEntries(kept.filter(own).map(({ field, words }) => [field, words]));
  function write(field: keyof Notes, words: string) {
    setKept((now) => [...now.filter((note) => !own(note) || note.field !== field), { caseId, resident, field, words }]);
  }
  /** For words that are saved, or that nobody needs any more. Left in their field, they could be saved twice. */
  const forget = useCallback((...gone: (string | undefined)[]) => setKept((now) => now.filter((note) => !own(note) || !gone.includes(note.words.trim()))), [own, setKept]);
  // Notes from an earlier visit can have been saved after all, when the answer to their step was lost. The history of the case knows.
  const unsure = useRef(Object.values(notes).some((words) => words.trim()));
  const check = useCallback(async (signal: AbortSignal) => {
    if (!unsure.current) return;
    const saved = await loadSavedWords(caseId, signal);
    if (signal.aborted) return;
    unsure.current = false;
    forget(...saved);
  }, [caseId, forget]);
  return { notes, write, forget, check };
}
