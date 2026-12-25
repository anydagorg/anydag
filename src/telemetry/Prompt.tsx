import { Activity, X } from "lucide-react";
import { useId, useRef, useState } from "react";

import { useFeatures } from "@/features";
import { Button, IconButton } from "@/ui/controls";
import { Dialog } from "@/ui/Dialog";

import { setConsent, useTelemetry } from "./client";
import { NEVER, SENT } from "./what";

/**
 * The question asked once per install: may the app send logs. Nothing is sent before it is answered,
 * and either answer is the end of it — Settings → Privacy is where it changes.
 *
 * **It is asked on Home and nowhere else** (#1221), as the last section of the page: a bar over the
 * window covered the canvas and the library until it was answered. The answer arrives after Home has
 * drawn, so the question is last, where drawing it late moves nothing above it. Being part of the
 * page, it takes no key: Escape is not an answer.
 *
 * Not drawn while the answer is unknown, which is also every page `startTelemetry` leaves alone, nor
 * in a build whose `cloud` switch is off, which holds no answer but has nothing to ask for.
 *
 * *What's sent* opens the app's dialog frame with the two lists and the same two answers; Escape
 * there goes back to the page.
 */
export function TelemetryQuestion() {
  const cloud = useFeatures()?.cloud === true;
  const status = useTelemetry();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [what, setWhat] = useState(false);
  const opener = useRef<HTMLSpanElement>(null);
  const labelId = `dag-home-logs-${useId().replace(/:/g, "")}`;

  if (!cloud || status?.consent !== null) return null;

  const answer = (yes: boolean) => {
    setBusy(true);
    setFailed(false);
    void setConsent(yes).then((ok) => {
      setBusy(false);
      if (!ok) setFailed(true);
    });
  };
  const back = () => {
    setWhat(false);
    /* After the frame has gone, and the page behind it is no longer `inert`. */
    requestAnimationFrame(() => opener.current?.querySelector("button")?.focus());
  };

  return (
    <section className="dag-home__section" aria-labelledby={labelId} data-dag-home-section="logs" data-dag-telemetry-ask="">
      <h2 className="dag-home__label dag-voice-label" id={labelId}>
        Anonymous logs
      </h2>
      <p className="dag-home__ask">Send anonymous logs to help fix crashes? Never your files or names.</p>
      {failed && !what ? <Failed /> : null}
      <div className="dag-home__starts">
        <Button data-dag-telemetry-yes="" disabled={busy} onClick={() => answer(true)}>
          Send
        </Button>
        <Button data-dag-telemetry-no="" disabled={busy} onClick={() => answer(false)}>
          No
        </Button>
        <span ref={opener}>
          <Button variant="quiet" data-dag-telemetry-what="" aria-haspopup="dialog" onClick={() => setWhat(true)}>
            What's sent
          </Button>
        </span>
      </div>
      {what ? (
        <Dialog
          className="dag-settings dag-telemetry-dialog"
          aria-labelledby="dag-telemetry-ask-title"
          onClose={busy ? undefined : back}
        >
          <header className="dag-settings__head">
            <Activity size={14} strokeWidth={2} aria-hidden="true" className="dag-telemetry-dialog__mark" />
            <h2 id="dag-telemetry-ask-title">Send anonymous logs?</h2>
            <span className="dag-toolbar__spacer" />
            <IconButton aria-label="Back" tip="Back" shortcut="Escape" disabled={busy} onClick={back}>
              <X size={14} strokeWidth={2} aria-hidden="true" />
            </IconButton>
          </header>
          <div id="dag-telemetry-ask-what">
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
            <p className="dag-telemetry-dialog__hint">You can change this at any time in Settings → Privacy.</p>
          </div>
          {failed ? <Failed /> : null}
          <div className="dag-settings__foot">
            <Button data-dag-telemetry-no="" disabled={busy} onClick={() => answer(false)}>
              No
            </Button>
            <Button variant="primary" data-dag-telemetry-yes="" disabled={busy} onClick={() => answer(true)}>
              Send
            </Button>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

/** The answer the server did not take, said where it was given. */
function Failed() {
  return (
    <p className="dag-telemetry__failed" role="alert">
      That did not save. Try again in a moment.
    </p>
  );
}
