import { ELSEWHERE, isIn, type Repair } from "@/lib/repairs";
import { rooms, type Room } from "@/lib/rooms";
import "./maintenance.css";

/** The floor plan of one apartment. A number is the open work in that room, from `work`, and `room` is the one the new report is for. */
export function FloorPlan({ unit, work, room, elsewhere, onRoom, onElsewhere }: {
  unit?: string; work: Repair[]; room?: Room; elsewhere: boolean; onRoom: (room: Room) => void; onElsewhere: () => void;
}) {
  const open = (place: string) => work.filter((repair) => isIn(repair, place)).length, other = open(ELSEWHERE);
  return <section className="plan" aria-labelledby="plan-heading">
    <div className="plan-head"><h2 id="plan-heading">{unit ? `Apartment ${unit}` : "No apartment"}</h2><p>Tap the room with the problem</p></div>
    <div className="plan-rooms" role="group" aria-label="Rooms">{rooms.map((each) => {
      const found = open(each.place);
      return <button key={each.place} type="button" className="room" data-room={each.place} aria-label={`${each.name}, ${found} open`} aria-pressed={each === room} onClick={() => onRoom(each)}>
        <span>{each.name}</span>{" "}<svg viewBox="0 0 120 60" aria-hidden="true"><path d={each.art} /></svg>
        {found > 0 && <span className="room-count">{found}</span>}</button>;
    })}</div>
    <div className="plan-foot">
      <button type="button" className="plan-other" aria-label={`Somewhere else, ${other} open`} aria-pressed={elsewhere && !room} onClick={onElsewhere}>Somewhere else
        {other > 0 && <span className="room-count">{other}</span>}</button>
      <p>Illustration, not the real layout</p></div>
  </section>;
}
