import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { useFeatures } from "@/features";
import { setConsent, useTelemetry } from "@/telemetry/client";
import { WhatLogsHold } from "@/telemetry/WhatLogsHold";
import { Switch } from "@/ui/controls";
import { markSaved } from "../saved";

import { Fact, Facts, Field, Group } from "./common";

/**
 * Logs: whether this install sends them, what they hold, and where they go. This computer's, the
 * same in every vault — the answer is the app's server's (`server/telemetry.ts`), not a preference, which
 * is why it is under the app's group and written through its route rather than kept with the
 * settings. In a build that cannot send yet the choice is held in this browser instead (#326), and
 * the first build that can send carries it to the server.
 *
 * **Drawn in every build (#326).** With the `cloud` switch off nothing is sent and no telemetry
 * request is made, but the toggle is still drawn and still records the choice, and *Where they go*
 * says so. That is the one exception to #103's rule: Sync and Send feedback stay hidden.
 *
 * **What the logs hold is behind one fold** (#1210), the lists Home's question opens too, so a person
 * can read it before answering and nobody else has to read past it.
 */
export function PrivacyPane() {
  const status = useTelemetry();
  const features = useFeatures();
  const canSend = features?.cloud === true;
  const [failed, setFailed] = useState(false);
  const on = status?.consent === true;

  return (
    <>
      <Group title="Logs">
        <Field
          label="Send anonymous logs"
          hint={
            failed ? (
              <span role="alert">That did not save. Try again in a moment.</span>
            ) : (
              "This choice is for this computer only."
            )
          }
          save="telemetry.consent"
        >
          <Switch
            data-dag-setting-telemetry=""
            checked={on}
            disabled={status === null}
            onChange={(e) => {
              setFailed(false);
              void setConsent(e.target.checked).then((ok) => (ok ? markSaved("telemetry.consent") : setFailed(true)));
            }}
          />
        </Field>
        <details className="dag-settings__more" data-dag-setting-telemetry-what="">
          <summary>
            <span className="dag-settings__name">What's sent</span>
            <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
          </summary>
          <div className="dag-settings__moreBody">
            <WhatLogsHold />
            {canSend ? <p className="dag-telemetry-dialog__hint">Off drops unsent logs and the install id.</p> : null}
          </div>
        </details>
      </Group>

      <Facts>
        <Fact label="Where they go" stack data-dag-setting-telemetry-to="">
          <span className="dag-settings__value">
            {canSend
              ? status === null
                ? "…"
                : (status.destination ?? "Nowhere yet: no sync server is paired and none is set")
              : "Nowhere: this version does not send logs yet"}
          </span>
        </Fact>
      </Facts>
    </>
  );
}
