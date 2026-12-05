import { useEffect, useState } from "react";

import { CALENDARS_CHANGED, type OutsideCalendar, type OutsideEvent, outsideEvents, readCalendars } from "./outside";

export interface Outside {
  events: readonly OutsideEvent[];
  calendars: readonly OutsideCalendar[];
}

const NONE: Outside = { events: [], calendars: [] };

/**
 * The other calendars' events over the days a calendar shows (#738). **Read when the calendar opens**:
 * the copies are drawn at once, the server is asked to read again every calendar it has not read
 * lately, and the events are asked for once more when it has. Never on a timer. A change in Settings
 * (`dag:calendars`) and a move to other days ask again. A server that does not answer draws none.
 */
export function useOutside(first: string, last: string): Outside {
  const [got, setGot] = useState<Outside>(NONE);
  const [asked, setAsked] = useState(0);

  /* Opening: read again what is stale, then draw what that read. */
  useEffect(() => {
    let live = true;
    void readCalendars()
      .catch(() => undefined)
      .then(() => live && setAsked((n) => n + 1));
    const again = () => setAsked((n) => n + 1);
    window.addEventListener(CALENDARS_CHANGED, again);
    return () => {
      live = false;
      window.removeEventListener(CALENDARS_CHANGED, again);
    };
  }, []);

  useEffect(() => {
    let live = true;
    void outsideEvents(first, last)
      .then((o) => live && setGot(o))
      .catch(() => live && setGot(NONE));
    return () => {
      live = false;
    };
  }, [first, last, asked]);

  return got;
}
