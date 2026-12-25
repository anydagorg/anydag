import { NEVER, SENT } from "./what";

/**
 * What the logs send and what they never do: the disclosure a person can read before answering. One
 * component, drawn by the question's *What's sent* on Home and by the fold in Settings → Privacy, so
 * the two cannot say different things.
 */
export function WhatLogsHold() {
  return (
    <>
      <p className="dag-telemetry-dialog__label">What is sent</p>
      <ul className="dag-telemetry-dialog__list">
        {SENT.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="dag-telemetry-dialog__label">Never sent</p>
      <ul className="dag-telemetry-dialog__list">
        {NEVER.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </>
  );
}
