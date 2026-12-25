import { roomsIn, type Room } from "./rooms";

/**
 * What is in the field of a new report. `added` is the start that a tapped room put there. `example` marks a text that
 * nobody typed, and `elsewhere` a problem that is in none of the rooms.
 */
export type Draft = { text: string; added?: string; example?: boolean; elsewhere?: boolean };

export const examples = [
  { name: "Routine sink example", message: "The kitchen sink is dripping slowly." },
  { name: "Emergency electrical example", message: "Electrical outlet sparking in the kitchen." },
  { name: "Existing leak example", message: "The bathroom sink is still dripping, same leak I reported earlier." },
];

/** What the API accepts for one message. */
export const longest = 4000;

/** Only what someone typed: without the start that a room added, and nothing for an example. */
function typed({ text, added, example }: Draft): string {
  if (example) return "";
  const start = added?.trimEnd();
  return start && text.startsWith(start) ? text.slice(start.length).trimStart() : text;
}

/** Puts the report in a room, with words that can be seen and changed. Typed words always stay, and when they already name the room nothing is added. */
export function inRoom(draft: Draft, room: Room): Draft {
  const words = typed(draft), added = `In the ${room.name.toLowerCase()}: `;
  return roomsIn(words)[0] === room ? { text: words } : { text: added + words, added };
}

/** For a hallway or the whole apartment. The API has no place for these, so only the words can say where it is. */
export const inNoRoom = (draft: Draft): Draft => ({ text: typed(draft), elsewhere: true });

export const exampleDraft = (message: string): Draft => ({ text: message, example: true });
/** Whether an example may take the place of this text. */
export const isUntouched = (draft: Draft): boolean => !typed(draft).trim();

/** What has to change before the report can be saved. */
export function draftProblem(draft: Draft): string | undefined {
  if (!draft.example && isUntouched(draft)) return "Describe the problem first.";
  if (draft.text.length > longest) return `This is too long. The most is ${longest.toLocaleString("en-US")} characters.`;
}

/** What is worth knowing before saving. It follows the words, because the API reads the room from them. */
export function draftHint({ text, example, elsewhere }: Draft): string | undefined {
  const [room, another] = roomsIn(text), name = room?.name.toLowerCase();
  if (example) return "This is an example. Change it to what they said.";
  if (another) return `More than one room is named. This will be saved for the ${name}.`;
  if (elsewhere) return room ? `The text names the ${name}, so it will be saved for that room.`
    : "Say where it is, such as the hallway or the whole apartment. Without a room it waits for your review, unless it is urgent.";
  return room ? undefined : "No room is named yet. Tap one, or choose Somewhere else.";
}
