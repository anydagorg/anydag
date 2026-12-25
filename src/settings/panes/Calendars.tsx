import { useEffect, useRef, useState } from "react";

import { momentWords } from "@/calendar/model";
import {
  PROBLEM_WORDS,
  addCalendar,
  listCalendars,
  readCalendars,
  removeCalendar,
  type OutsideCalendar,
} from "@/calendar/outside";
import { Button, TextField } from "@/ui/controls";

import { Field, Group, Hint } from "./common";

/** How a calendar's last read went, in a line under its name. */
function statusOf(c: OutsideCalendar): string {
  const read = c.read ? momentWords(c.read) : null;
  if (c.from === "file") return read ? `From a file, read ${read}.` : "From a file.";
  if (c.problem && read) return `Could not be read just now: ${PROBLEM_WORDS[c.problem]}. Showing the copy read ${read}.`;
  if (c.problem) return `Could not be read: ${PROBLEM_WORDS[c.problem]}.`;
  return read ? `Read ${read}.` : "Not read yet.";
}

/**
 * Other calendars (#738): Settings → App. The addresses are this machine's alone, which the rows that take one say.
 * Each calendar is a name and how its last read went, with *Read again* and *Remove*; under them, a
 * name and an address to add one, or a calendar file.
 *
 * **The address is typed here and never shown again.** It goes to the server in the body of one
 * request, which keeps it in the app's home (`server/calendars.ts`), and the field is emptied once it
 * lands; every answer after names the calendar, never its address. The field is a password field, so
 * it is not drawn on a shared screen or kept in the browser's history of what was typed.
 */
export function CalendarsPane() {
  const [list, setList] = useState<OutsideCalendar[] | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    void listCalendars()
      .then((got) => live && setList(got))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, []);

  const adding = async (add: Parameters<typeof addCalendar>[0]) => {
    setBusy(true);
    setProblem(null);
    try {
      const got = await addCalendar(add);
      setList((had) => [...(had ?? []), got]);
      setName("");
      setAddress("");
    } catch (e) {
      setProblem(`${(e as Error).message} Nothing was added.`);
    }
    setBusy(false);
  };

  const fromFile = async (picked: File | undefined) => {
    if (!picked) return;
    const text = await picked.text().catch(() => null);
    if (file.current) file.current.value = "";
    if (text === null) return setProblem("That file could not be read. Nothing was added.");
    await adding({ name: name.trim() || picked.name.replace(/\.ics$/i, ""), text });
  };

  return (
    <div data-dag-setting-calendars="">
      <Group title="Other calendars">
        {list?.length ? (
          list.map((c) => (
            <Field key={c.id} label={c.name} hint={statusOf(c)} plain data-dag-calendars-row={c.id}>
              {asking === c.id ? (
                <>
                  <Button size="sm" data-dag-calendars-keep="" onClick={() => setAsking(null)}>
                    Keep
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    data-dag-calendars-remove-confirm=""
                    autoFocus
                    onClick={() => {
                      setAsking(null);
                      void removeCalendar(c.id).then(setList, (e: Error) => setProblem(e.message));
                    }}
                  >
                    Remove
                  </Button>
                </>
              ) : (
                <>
                  {c.from === "address" ? (
                    <Button
                      size="sm"
                      variant="quiet"
                      data-dag-calendars-read={c.id}
                      disabled={reading === c.id}
                      onClick={() => {
                        setReading(c.id);
                        void readCalendars(c.id)
                          .then(setList, (e: Error) => setProblem(e.message))
                          .finally(() => setReading(null));
                      }}
                    >
                      {reading === c.id ? "Reading…" : "Read again"}
                    </Button>
                  ) : null}
                  <Button size="sm" variant="quiet" data-dag-calendars-remove={c.id} onClick={() => setAsking(c.id)}>
                    Remove…
                  </Button>
                </>
              )}
            </Field>
          ))
        ) : (
          <p className="dag-tags__none" data-dag-calendars-none="">
            {list ? "No other calendars yet." : "Loading the calendars…"}
          </p>
        )}
      </Group>

      <Group title="Add a calendar">
        <Field label="Name" hint="What the calendar is called here. Left empty, the name the calendar gives itself." plain>
          <TextField wide data-dag-calendars-name="" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field
          label="Address"
          hint="The address your calendar app publishes for it, https:// or webcal://. Kept on this computer only and not shown again."
          plain
        >
          <TextField
            wide
            type="password"
            autoComplete="off"
            spellCheck={false}
            data-dag-calendars-address=""
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && address.trim() && !busy) void adding({ name: name.trim(), address: address.trim() });
            }}
          />
          <Button
            size="sm"
            variant="primary"
            data-dag-calendars-add=""
            disabled={busy || !address.trim()}
            onClick={() => void adding({ name: name.trim(), address: address.trim() })}
          >
            {busy ? "Reading…" : "Add"}
          </Button>
        </Field>
        <Field label="Or a calendar file" hint="An .ics file, read once. The copy is kept on this computer only." plain>
          <Button size="sm" data-dag-calendars-file="" disabled={busy} onClick={() => file.current?.click()}>
            Choose a file…
          </Button>
          <input
            ref={file}
            type="file"
            accept=".ics,text/calendar"
            hidden
            data-dag-calendars-file-input=""
            onChange={(e) => void fromFile(e.target.files?.[0])}
          />
        </Field>
        {problem ? (
          <p className="dag-settings__problem" role="alert" data-dag-calendars-problem="">
            {problem}
          </p>
        ) : null}
      </Group>

      <Hint>
        A calendar's events are drawn on the calendar among the vault's, dashed, and cannot be changed here. It is read when the
        calendar opens and when you ask, only at the addresses you add, and an address on this computer or its own network is not
        read. Addresses are never in a vault, never synced and never logged.
      </Hint>
    </div>
  );
}
