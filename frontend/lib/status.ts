export type Tone = "neutral" | "info" | "success" | "warning" | "danger";
/** Open work has a dot. The other marks are for a warning, for waiting and for what has ended. */
export type StatusMark = "dot" | "alert" | "urgent" | "done" | "stopped" | "waiting" | "repeat";
export type StatusLook = { tone: Tone; mark: StatusMark };

/**
 * Every status in the application, so the same one never looks different on two screens.
 * Open work is blue, and what needs a decision or has ended has its own color. An offer that was not taken is coral. Grey is for what ended without a result.
 */
const looks: Record<string, StatusLook> = {
  NEW: { tone: "info", mark: "dot" }, ACTIVE: { tone: "info", mark: "dot" },
  AT_RISK: { tone: "warning", mark: "alert" }, ALTERNATIVE_OFFERED: { tone: "info", mark: "dot" },
  RECOVERED: { tone: "success", mark: "done" }, LOST: { tone: "neutral", mark: "stopped" },
  REPORTED: { tone: "info", mark: "dot" }, TRIAGED: { tone: "info", mark: "dot" },
  WORK_ORDER_CREATED: { tone: "info", mark: "dot" }, ESCALATED: { tone: "danger", mark: "urgent" },
  IN_PROGRESS: { tone: "info", mark: "dot" }, RESOLVED: { tone: "success", mark: "done" }, CLOSED: { tone: "success", mark: "done" },
  OPEN: { tone: "info", mark: "dot" },
  OFFERED: { tone: "info", mark: "waiting" }, ACCEPTED: { tone: "success", mark: "done" },
  REJECTED: { tone: "danger", mark: "stopped" }, EXPIRED: { tone: "danger", mark: "waiting" }, SUPERSEDED: { tone: "neutral", mark: "stopped" },
  RUNNING: { tone: "info", mark: "dot" }, SUCCEEDED: { tone: "success", mark: "done" }, PARTIAL: { tone: "warning", mark: "alert" },
  FAILED: { tone: "danger", mark: "stopped" }, TIMED_OUT: { tone: "danger", mark: "waiting" }, NEEDS_REVIEW: { tone: "warning", mark: "alert" }, REVIEW: { tone: "warning", mark: "alert" },
  HIGH: { tone: "warning", mark: "alert" }, URGENT: { tone: "danger", mark: "urgent" }, EMERGENCY: { tone: "danger", mark: "urgent" },
  DUPLICATE_PREVENTED: { tone: "neutral", mark: "repeat" },
  PASS: { tone: "success", mark: "done" }, FAIL: { tone: "danger", mark: "stopped" },
};

/** A status this list does not know still shows, in the plain style. */
export function statusLook(value: string): StatusLook {
  return looks[value.toUpperCase()] ?? { tone: "neutral", mark: "dot" };
}
