import { label } from "./format";

/** What the safety rules found in one report, as the API saved it. An older report can have none. */
export type Check = Record<string, unknown> | null | undefined;
export type SafetyNotice = { heading: string; guidance: string };

/** The rules of the API that make a report an emergency, in its order, each with the danger it stands for. */
const dangers = [["IMMEDIATE_FIRE_SMOKE", "Fire or smoke"], ["IMMEDIATE_GAS", "Gas leak"], ["IMMEDIATE_CARBON_MONOXIDE", "Carbon monoxide"], ["IMMEDIATE_ELECTRICAL", "Electrical sparks"],
  ["IMMEDIATE_SHOCK", "Electric shock"], ["IMMEDIATE_FLOODING", "Flooding"], ["IMMEDIATE_ALARM", "Alarm going off"], ["IMMEDIATE_POSSIBLE_DANGER", "Possible danger"]];
/** "Gas leak, electrical sparks and flooding" */
const list = new Intl.ListFormat("en-GB");

/** For a list that was made from only a part of the reports. */
export const partOfReports = "Only the first 1,000 maintenance reports are read here, so an emergency may be missing or have no label.";

const words = (value: unknown) => typeof value === "string" ? value : "";
const emergencies = (checks: Check[]) => checks.filter((check): check is Record<string, unknown> => check?.severity === "EMERGENCY");

/**
 * The danger in an emergency, for its title: "Gas leak". It comes from every report about the case, because a later one can
 * add another danger. The kind of repair would hide it: the API saves a gas leak as "other". Without an emergency there is none.
 */
export function dangerIn(checks: Check[]): string | undefined {
  const found = emergencies(checks), rules = new Set(found.flatMap(({ matched_rule_ids: ids }) => Array.isArray(ids) ? ids : []));
  const names = dangers.flatMap(([rule, name]) => rules.has(rule) ? [name] : []);
  if (names.length) return list.format(names.map((name, index) => index ? name.toLowerCase() : name));
  // A rule that has no name here still says what it found, such as "Reported gas leak or odor."
  const reason = words(found[0]?.reason).replace(/^Reported /, "").split(/\.(?:\s|$)/)[0];
  return reason ? reason.charAt(0).toUpperCase() + reason.slice(1) : undefined;
}

/** The notice for one urgent finding, worded the same wherever it is shown. */
export const reportNotice = ({ severity, reason, safety_guidance: guidance }: Record<string, unknown>): SafetyNotice =>
  ({ heading: `${label(String(severity))}. ${words(reason)}`.trim(), guidance: words(guidance) });

/** What to show above everything else about a case, if any of its reports is an emergency. It gives every reason, each once. */
export function emergencyNotice(checks: Check[]): SafetyNotice | undefined {
  const found = emergencies(checks), reasons = new Set(found.flatMap(({ reason }) => words(reason).split(/(?<=\.)\s+/)));
  return found.length ? reportNotice({ severity: "EMERGENCY", reason: [...reasons].join(" "), safety_guidance: found.find(({ safety_guidance: guidance }) => guidance)?.safety_guidance }) : undefined;
}
