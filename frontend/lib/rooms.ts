/** One room of the drawing. `place` is what the API saves for it, and `words` finds the names the API looks for. */
export type Room = { place: string; name: string; words: RegExp; art: string };

/** Whole words only, as in the API. Letters of every script count there, so it finds no room in "kitchenの" either. */
const whole = (names: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(${names})(?![\\p{L}\\p{N}_])`, "u");

/**
 * The rooms as they are drawn, which is also the order in which the API looks for them. A report has no field for its
 * room. The API reads it from the message, and when that names several rooms it takes the first one in this list.
 */
export const rooms: Room[] = [
  { place: "KITCHEN", name: "Kitchen", words: whole("kitchen"), art: "M6 56V30h108v26M42 30v26M78 30v26M88 30V14c0-9 14-9 14 0v3M14 22h22M18 22v-8h14v8" },
  { place: "BATHROOM", name: "Bathroom", words: whole("bathroom|bath room|washroom"), art: "M8 32h104c0 14-8 20-18 20H26C16 52 8 46 8 32zM28 52v6M92 52v6M22 32V12c0-8 14-8 14 0M30 16h12" },
  { place: "BEDROOM", name: "Bedroom", words: whole("bedroom|bed room"), art: "M6 56V10M6 46h108v10M114 46V34c0-6-4-10-10-10H48v22M12 34c0-10 28-10 28 0v4H12z" },
  { place: "LIVING_AREA", name: "Living room", words: whole("living room|living area|lounge"), art: "M14 56V32c0-8 12-8 12 0v8h68v-8c0-8 12-8 12 0v24zM26 40V20c0-5 4-8 8-8h52c4 0 8 3 8 8v20M60 12v28" },
];

/** Every room that a message names. The first one is where the API saves it. */
export function roomsIn(message: string): Room[] {
  const text = message.toLowerCase().split(/\p{White_Space}+/u).join(" ");
  return rooms.filter(({ words }) => words.test(text));
}

export const roomAt = (place: string): Room | undefined => rooms.find((room) => room.place === place);
