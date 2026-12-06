import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { CalendarClock, CalendarX, ExternalLink, MapPin, Repeat } from "lucide-react";

import type { EventEdit } from "@/calendar/eventEdit";
import { beforeWords, remindChoices, remindWords, repeatChoices, skipWords, type Choice } from "@/calendar/eventLine";
import { fieldsOf, repeatWords, whenWords, withAllDay, withEnd, withStart } from "@/calendar/model";
import type { Spot } from "@/calendar/menu";
import { useZone } from "@/calendar/usePrefs";
import { isDay, momentOf, whereLink, type NoteEvent } from "@/note/event";
import { currentZone, zoneName } from "@/note/zone";

import { Switch } from "./controls";
import { DatePick, MonthDrop, TimeField, useMenuThenMonth } from "./DateTime";
import { LineCard, LineFact, LineItem, LineWord, shutMenu, useLineCard } from "./FileLine";
import { PropLine, PropPress, PropSection } from "./PropLine";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";

/**
 * How an event's time is drawn on its own page: words on the property line under the title and lines
 * in its Details to change it, and a line above the text where nothing may.
 *
 * **Every time is shown, and written, in the viewer's zone** — a time
 * carries its offset and is shown in the viewer's, which is the person's choice in
 * Settings → Calendar, or this machine's when there is none (`src/note/zone.ts`). So the bar reads
 * the file's instant into fields in that zone, and a change writes them back with the offset it keeps
 * on that date (`eventFrom`, through `timeOf`): an event written in Paris and moved in New York is
 * written in New York's offset, which names the same moment the person saw.
 *
 * **One clock everywhere** (#745): no browser field. A day is picked from the app's date menu and a
 * time typed in the 24-hour clock the calendar draws (`DateTime.tsx`).
 *
 * No colour and no length: the property line's and Details' classes. It imports nothing from the
 * editor, because the read-only line is drawn by `src/view/` too.
 */

/** The viewer's zone at a moment, as a person reads it — `GMT+2`, `PDT` — or its offset when it has no name. */
const zoneAt = (at: Date): string => zoneName(at);

/**
 * The controls an event's time and place are changed with, drawn by the cards on its property line
 * and by its Details (#670) alike, so a fix lands in both: all day or not, the start's day and time,
 * the end's, the zone those are in, and where it is. Moving the start keeps how long it is. The
 * visible label is the control's name as well as its pointer: `htmlFor` on the date, and
 * `aria-labelledby` on the time a label cannot carry itself — `ids` are those labels'.
 */
function useEventControls(event: NoteEvent, onChange: (change: EventEdit) => void, editable: boolean) {
  useZone();
  const f = fieldsOf(event);
  const zone = f.allDay ? "" : zoneAt(momentOf(event.start));
  const id = useId();
  const ids = {
    allDay: `${id}all-day`,
    start: `${id}start`,
    startDay: `${id}start-day`,
    end: `${id}end`,
    endDay: `${id}end-day`,
    where: `${id}where`,
  };
  const allDay = (
    <Switch
      id={ids.allDay}
      checked={f.allDay}
      disabled={!editable}
      data-dag-eventbar-allday=""
      onChange={(e) => onChange(withAllDay(event, e.target.checked))}
    />
  );
  const start = (
    <>
      <DatePick
        value={f.startDay}
        label="Starts on"
        id={ids.startDay}
        disabled={!editable}
        data-dag-eventbar-start-day=""
        onPick={(day) => onChange(withStart(event, day))}
      />
      {f.allDay ? null : (
        <TimeField
          value={f.startTime}
          className={TIME_CLASS}
          disabled={!editable}
          aria-labelledby={ids.start}
          data-dag-eventbar-start-time=""
          onCommit={(time) => onChange(withStart(event, f.startDay, time))}
        />
      )}
    </>
  );
  const end = (
    <>
      <DatePick
        value={f.endDay}
        label="Ends on"
        id={ids.endDay}
        disabled={!editable}
        data-dag-eventbar-end-day=""
        onPick={(day) => onChange(withEnd(event, day))}
      />
      {f.allDay ? null : (
        <TimeField
          value={f.endTime}
          className={TIME_CLASS}
          disabled={!editable}
          aria-labelledby={ids.end}
          data-dag-eventbar-end-time=""
          onCommit={(time) => onChange(withEnd(event, f.endDay, time))}
        />
      )}
    </>
  );
  const zoneTitle = `Shown in ${currentZone().replace(/_/g, " ")}, and written with its offset. Settings → Calendar changes the time zone.`;
  const where = (
    <WhereField id={ids.where} where={event.where} editable={editable} onChange={(next) => onChange({ where: next })} />
  );
  return { f, zone, zoneTitle, ids, allDay, start, end, where };
}

/** A time field reads as text until it is pressed, as every field in a property line does. */
const TIME_CLASS = "dag-propline__field dag-propline__field--time";

/** All day or not, when it starts and when it ends, with the zone those are in: Details' lines, and the card under *when*. */
function WhenLines({ c }: { c: ReturnType<typeof useEventControls> }) {
  return (
    <>
      <PropLine name="All day" hook="all-day" htmlFor={c.ids.allDay}>
        {c.allDay}
      </PropLine>
      <PropLine name="Starts" hook="start" htmlFor={c.ids.startDay} nameId={c.ids.start}>
        {c.start}
      </PropLine>
      <PropLine
        name="Ends"
        hook="end"
        htmlFor={c.ids.endDay}
        nameId={c.ids.end}
        said={
          c.zone ? (
            <span data-dag-eventbar-zone="" title={c.zoneTitle}>
              Times in {c.zone}
            </span>
          ) : undefined
        }
      >
        {c.end}
      </PropLine>
    </>
  );
}

/**
 * An event's words on the property line under its title (#679, decision C4.0), and on its card
 * (#745, C5.1): **when it is, where, how it repeats and its reminder, each a control**. *When* and
 * *where* are typed rather than picked from a list, so each opens a card under it holding the
 * controls Details draws for them — the same `useEventControls`, writing through the same
 * `onChange`; how it repeats and its reminder open menus. A series says the dates it skips after
 * its rule. Items of a `FileLine`.
 */
export function EventWords({
  event,
  onChange,
  editable,
}: {
  event: NoteEvent;
  onChange(change: EventEdit): void;
  editable: boolean;
}) {
  const c = useEventControls(event, onChange, editable);
  const card = useLineCard<"when" | "where">();
  const when = whenWords(event);
  return (
    <>
      <LineItem hook="when">
        <LineWord
          popup="dialog"
          data-dag-fileline-when={c.f.allDay ? "all-day" : "timed"}
          aria-label={`When: ${when}${c.zone ? `, ${c.zone}` : ""}`}
          aria-expanded={card.open?.key === "when"}
          disabled={!editable}
          onClick={card.toggle("when")}
        >
          {when}
        </LineWord>
        {card.open?.key === "when" ? (
          <LineCard label="When" anchor={card.open.anchor} hook={{ "data-dag-fileline-card": "when" }} onClose={card.close}>
            <WhenLines c={c} />
          </LineCard>
        ) : null}
      </LineItem>
      <LineItem hook="where">
        <LineWord
          popup="dialog"
          data-dag-fileline-where={event.where ?? ""}
          aria-label={`Where: ${event.where ?? "nowhere set"}`}
          aria-expanded={card.open?.key === "where"}
          disabled={!editable}
          unset={!event.where}
          onClick={card.toggle("where")}
        >
          {event.where ?? "Where"}
        </LineWord>
        {card.open?.key === "where" ? (
          <LineCard label="Where" anchor={card.open.anchor} hook={{ "data-dag-fileline-card": "where" }} onClose={card.close}>
            <PropLine name="Where" hook="where" htmlFor={c.ids.where}>
              {c.where}
            </PropLine>
          </LineCard>
        ) : null}
      </LineItem>
      <RepeatWord event={event} onChange={onChange} editable={editable} />
      {skipWords(event) ? (
        <LineItem hook="skip">
          <LineFact data-dag-fileline-skip={(event.skip ?? []).join(" ")}>{skipWords(event)}</LineFact>
        </LineItem>
      ) : null}
      <RemindWord event={event} onChange={onChange} editable={editable} />
    </>
  );
}

/** A menu's rows from the words an event's line offers, the file's own ticked. */
const choiceRows = (
  choices: readonly Choice[],
  now: string | undefined,
  hook: `data-${string}`,
  pick: (value: string | null) => void,
): MenuRow[] =>
  choices.map((c) => ({
    key: c.value ?? "none",
    label: c.label,
    checked: c.value === (now ?? null),
    data: { [hook]: c.value ?? "none" },
    onPick: () => c.value !== (now ?? null) && pick(c.value),
  }));

/**
 * What the repeat menu offers, and *until*: the rules, then the day the series stops. A series says
 * first that these are every occurrence's — one occurrence has no rule of its own, so nothing here
 * asks *this one*.
 */
function repeatRows(event: NoteEvent, onChange: (change: EventEdit) => void, until: () => void): MenuRow[] {
  const rows = choiceRows(repeatChoices(event.repeat), event.repeat, "data-dag-event-repeat", (repeat) =>
    onChange(repeat === null ? { repeat: null, until: null, skip: null } : { repeat }),
  );
  if (!event.repeat) return rows;
  return [
    { kind: "heading", key: "series", label: "Every one in the series" },
    ...rows,
    { kind: "rule", key: "until-rule" },
    {
      key: "until",
      label: event.until ? "Stops on another day…" : "Stops on a day…",
      icon: <CalendarX size={14} strokeWidth={2} aria-hidden="true" />,
      data: { "data-dag-event-until": "pick" },
      onPick: until,
    },
    ...(event.until
      ? [
          {
            key: "forever",
            label: "Never stops",
            icon: <Repeat size={14} strokeWidth={2} aria-hidden="true" />,
            data: { "data-dag-event-until": "none" } as const,
            onPick: () => onChange({ until: null }),
          },
        ]
      : []),
  ];
}

/** The repeat menu and *Stops on a day…*'s month, as its word and its line in Details both open them. */
function useRepeat(event: NoteEvent, onChange: (change: EventEdit) => void) {
  const m = useMenuThenMonth();
  const element = (
    <>
      {m.menu ? (
        <TasksMenu
          at={m.menu.at}
          label="Repeats"
          data={{ "data-dag-event-menu": "repeat" }}
          opener={m.menu.opener}
          rows={repeatRows(event, onChange, m.toMonth)}
          onClose={m.shutMenu}
        />
      ) : null}
      {m.month ? (
        <MonthDrop
          day={event.until ?? fieldsOf(event).startDay}
          label="Stops on"
          anchor={m.month}
          onPick={(until) => onChange({ until })}
          onClose={m.shutMonth}
        />
      ) : null}
    </>
  );
  return { open: m.open, element, showing: m.showing };
}

function RepeatWord({ event, onChange, editable }: { event: NoteEvent; onChange(change: EventEdit): void; editable: boolean }) {
  const repeat = useRepeat(event, onChange);
  const words = repeatWords(event);
  return (
    <LineItem hook="repeat">
      <LineWord
        data-dag-fileline-repeat={event.repeat ?? ""}
        aria-label={words ? `Repeats: ${words}` : "Repeats: no"}
        aria-expanded={repeat.showing}
        disabled={!editable}
        unset={!event.repeat}
        onClick={repeat.open}
      >
        {words || "Repeat"}
      </LineWord>
      {repeat.element}
    </LineItem>
  );
}

/** The reminder menu, as its word and its line in Details both open it. */
function useRemind(event: NoteEvent, onChange: (change: EventEdit) => void) {
  const [menu, setMenu] = useState<{ at: Spot; opener: HTMLElement } | null>(null);
  const open = (e: { currentTarget: HTMLElement }) => setMenu({ at: under(e.currentTarget), opener: e.currentTarget });
  const element: ReactNode = menu ? (
    <TasksMenu
      at={menu.at}
      label="Reminder"
      data={{ "data-dag-event-menu": "remind" }}
      opener={menu.opener}
      rows={choiceRows(remindChoices(event.remind), event.remind, "data-dag-event-remind", (remind) => onChange({ remind }))}
      onClose={() => shutMenu(menu.opener, () => setMenu(null))}
    />
  ) : null;
  return { open, element, showing: menu !== null };
}

function RemindWord({ event, onChange, editable }: { event: NoteEvent; onChange(change: EventEdit): void; editable: boolean }) {
  const remind = useRemind(event, onChange);
  const words = remindWords(event.remind);
  return (
    <LineItem hook="remind">
      <LineWord
        data-dag-fileline-remind={event.remind ?? ""}
        aria-label={words || "Reminder: none"}
        aria-expanded={remind.showing}
        disabled={!editable}
        unset={!event.remind}
        onClick={remind.open}
      >
        {words || "Reminder"}
      </LineWord>
      {remind.element}
    </LineItem>
  );
}

/**
 * An event's properties in Details (#670): one property line each — all day or not, when it starts,
 * when it ends (with the zone those are in), where, how it repeats and its reminder. Written through
 * `onChange`: the note's one save, with its `base`, as the words on the property line are.
 */
export function EventDetails({
  event,
  onChange,
  editable,
}: {
  event: NoteEvent;
  onChange(change: EventEdit): void;
  editable: boolean;
}) {
  const c = useEventControls(event, onChange, editable);
  const repeat = useRepeat(event, onChange);
  const remind = useRemind(event, onChange);
  const skips = skipWords(event);
  return (
    <PropSection label="Event" hook="event" data={{ "data-dag-eventbar": c.f.allDay ? "all-day" : "timed" }}>
      <WhenLines c={c} />
      <PropLine name="Where" hook="where" htmlFor={c.ids.where}>
        {c.where}
      </PropLine>
      <PropLine name="Repeats" hook="repeat" said={skips || undefined}>
        <PropPress
          data-dag-eventbar-repeat={event.repeat ?? ""}
          aria-label={event.repeat ? `Repeats: ${repeatWords(event)}` : "Repeats: no"}
          aria-expanded={repeat.showing}
          disabled={!editable}
          onClick={repeat.open}
        >
          {repeatWords(event) || "Does not repeat"}
        </PropPress>
        {repeat.element}
      </PropLine>
      <PropLine name="Reminder" hook="remind">
        <PropPress
          data-dag-eventbar-remind={event.remind ?? ""}
          aria-label={remindWords(event.remind) || "Reminder: none"}
          aria-expanded={remind.showing}
          disabled={!editable}
          onClick={remind.open}
        >
          {event.remind ? beforeWords(event.remind) : "None"}
        </PropPress>
        {remind.element}
      </PropLine>
    </PropSection>
  );
}

/**
 * The place, as a field that reads as text until it is pressed — the property list's way — and is
 * written when it is left or Enter is pressed, never a keystroke at a time; Escape puts it back. A
 * link has a button beside it that opens it, in a tab of its own (the desktop's browser in the app).
 */
function WhereField({
  id,
  where,
  editable,
  onChange,
}: {
  id: string;
  where: string | undefined;
  editable: boolean;
  onChange(where: string | null): void;
}) {
  const [draft, setDraft] = useState(where ?? "");
  const [editing, setEditing] = useState(false);
  /* Escape leaves by blurring, and the blur must not then write what Escape took back. */
  const cancelled = useRef(false);
  /* The file moved under it — another tab, an agent — while it was not being typed in. */
  useEffect(() => {
    if (!editing) setDraft(where ?? "");
  }, [where, editing]);
  const commit = () => {
    setEditing(false);
    const next = cancelled.current ? (where ?? "") : draft.trim();
    cancelled.current = false;
    if (next === (where ?? "")) return setDraft(next);
    onChange(next ? next : null);
  };
  /* Enter keeps what was typed and Escape puts it back; either way the field is left. */
  const leave = (e: KeyboardEvent<HTMLInputElement>, keep: boolean) => {
    e.preventDefault();
    cancelled.current = !keep;
    e.currentTarget.blur();
  };
  const link = where ? whereLink(where) : undefined;
  return (
    <>
      <input
        id={id}
        type="text"
        className="dag-propline__field dag-propline__field--wide"
        value={draft}
        placeholder="Empty"
        disabled={!editable}
        autoComplete="off"
        spellCheck={false}
        data-dag-eventbar-where=""
        onFocus={() => setEditing(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape" ? leave(e, e.key === "Enter") : undefined)}
      />
      {link ? <WhereOpen link={link} /> : null}
    </>
  );
}

/** The button that opens a place that is a link: a real link, so a modifier and the desktop's own rule apply. */
function WhereOpen({ link }: { link: string }) {
  return (
    <a
      className="dag-eventbar__open"
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      title={`Open ${link}`}
      aria-label="Open the place's link"
      data-dag-eventbar-open=""
    >
      <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
    </a>
  );
}

/**
 * Where an event is, read-only: a link that opens, or an address shown as written. The read-only line,
 * and a calendar's item where there is room.
 */
function WhereText({ where, hook }: { where: string; hook: string }) {
  const link = whereLink(where);
  const props = { [hook]: where };
  return link ? (
    <a className="dag-eventbar__place" href={link} target="_blank" rel="noopener noreferrer" title={`Open ${link}`} {...props}>
      {where}
    </a>
  ) : (
    <span className="dag-eventbar__place" {...props}>
      {where}
    </span>
  );
}

/**
 * An event's time, read-only, above its text wherever it is drawn with nothing to change it with:
 * `?view=1`, `?snapshot=1`, and the PDF — `TaskLine`'s twin. A time says its zone,
 * because the person reading may be somewhere else from whoever wrote it.
 */
export function EventLine({ event }: { event: NoteEvent }) {
  useZone();
  const zone = isDay(event.start) ? "" : zoneAt(momentOf(event.start));
  return (
    <p className="dag-taskbar dag-taskbar--read dag-eventline" data-dag-eventline={event.start}>
      <CalendarClock size={14} strokeWidth={2} aria-hidden="true" />
      <span>{whenWords(event)}</span>
      {zone ? <span className="dag-eventbar__zone">{zone}</span> : null}
      {event.repeat ? (
        <>
          <Repeat size={14} strokeWidth={2} aria-hidden="true" />
          <span data-dag-eventline-repeat={event.repeat}>{repeatWords(event)}</span>
        </>
      ) : null}
      {event.where ? (
        <>
          <MapPin size={14} strokeWidth={2} aria-hidden="true" />
          <WhereText where={event.where} hook="data-dag-eventbar-place" />
        </>
      ) : null}
    </p>
  );
}
