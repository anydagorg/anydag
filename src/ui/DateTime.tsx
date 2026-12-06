import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { createPortal } from "react-dom";

import { timeTyped } from "@/calendar/eventLine";
import { menuWithin, type Spot } from "@/calendar/menu";
import { addMonths, calendarDate, dayWords, monthDays, startOfMonth } from "@/calendar/model";
import { useWeekStart } from "@/calendar/usePrefs";
import { today } from "@/note/task";

import { IconButton } from "./controls";
import { shutMenu } from "./FileLine";
import { dueRows } from "./taskMenus";
import { TasksMenu, under } from "./TasksMenu";
import { useTypedField } from "./useTypedField";

/**
 * **One clock everywhere** (#745, decision C5.0): how a day and a time of day are asked for on the
 * calendar, the card and an event's page. No browser field: a date is a word that opens the app's
 * date menu — *Today*, *Tomorrow*, *In a week*, *Pick a date…*, which opens a month under it — and a
 * time is typed, in the 24-hour clock the calendar draws (`timeTyped`). A browser's own fields draw
 * the machine's clock, which is not the one beside them.
 */

const MONTH = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });
const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });

/**
 * A month to pick a day from: its name, arrows that move it and nothing else, today marked, the days
 * in view marked, and the arrow keys between its days. The focus starts on `day`, once, as it opens.
 * The weeks are `monthDays`, the month range's own, so *Weeks start on* reaches it.
 */
export function MonthPick({
  day,
  today: now,
  weekStart,
  inView,
  onPick,
  frame,
}: {
  day: string;
  today: string;
  weekStart: number;
  inView?(day: string): boolean;
  onPick(day: string): void;
  /** What stands around the month, told which month it shows. */
  frame(month: string, children: ReactNode): ReactNode;
}) {
  const [month, setMonth] = useState(() => startOfMonth(day));
  const grid = useRef<HTMLDivElement>(null);
  const days = monthDays(month, weekStart);
  const focusDay = (d: string) => grid.current?.querySelector<HTMLElement>(`[data-dag-cal-jump-day="${d}"]`)?.focus();
  const opened = useRef(day);
  useEffect(() => {
    grid.current?.querySelector<HTMLElement>(`[data-dag-cal-jump-day="${opened.current}"]`)?.focus();
  }, []);
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const at = (e.target as HTMLElement).dataset.dagCalJumpDay;
    if (!by || !at) return;
    e.preventDefault();
    const i = days.indexOf(at) + by;
    if (i >= 0 && i < days.length) focusDay(days[i]!);
  };
  return frame(
    month.slice(0, 7),
    <>
      <div className="dag-cal-jump__head">
        <h2 className="dag-cal-jump__title" data-dag-cal-jump-title="">
          {MONTH.format(calendarDate(month))}
        </h2>
        <IconButton
          size="sm"
          aria-label="Previous month"
          title="Previous month"
          data-dag-cal-jump-prev=""
          onClick={() => setMonth(addMonths(month, -1))}
        >
          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
        <IconButton
          size="sm"
          aria-label="Next month"
          title="Next month"
          data-dag-cal-jump-next=""
          onClick={() => setMonth(addMonths(month, 1))}
        >
          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
      </div>
      <div className="dag-cal-jump__grid" ref={grid} onKeyDown={onKey}>
        {days.slice(0, 7).map((d) => (
          <span key={`name-${d}`} className="dag-cal-jump__name" aria-hidden="true">
            {WEEKDAY.format(calendarDate(d)).slice(0, 2)}
          </span>
        ))}
        {days.map((d) => (
          <button
            key={d}
            type="button"
            className="dag-cal-jump__day"
            data-dag-cal-jump-day={d}
            data-out={d.slice(0, 7) === month.slice(0, 7) ? undefined : ""}
            data-today={d === now ? "" : undefined}
            data-in-view={inView?.(d) ? "" : undefined}
            aria-current={d === now ? "date" : undefined}
            aria-label={d === now ? `${dayWords(d)}, today` : dayWords(d)}
            onClick={() => onPick(d)}
          >
            {Number(d.slice(8, 10))}
          </button>
        ))}
      </div>
    </>,
  );
}

/**
 * The month *Pick a date…* opens, under the word that asked for it and kept in the window, as a menu
 * is: portalled to `<body>`, so no card or panel clips it. Escape shuts it and gives the word its
 * focus back; a press elsewhere shuts it.
 */
export function MonthDrop({
  day,
  label,
  anchor,
  onPick,
  onClose,
}: {
  day: string;
  label: string;
  anchor: HTMLElement | null;
  onPick(day: string): void;
  onClose(): void;
}) {
  const [weekStart] = useWeekStart();
  const box = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<Spot>(() => (anchor ? under(anchor) : { x: 0, y: 0 }));
  /* Placed once it has a size, and again for each month, whose weeks may be one more. */
  const place = useCallback(
    (el: HTMLDivElement | null) => {
      box.current = el;
      if (!el || !anchor) return;
      const next = menuWithin(under(anchor), el.getBoundingClientRect(), { width: innerWidth, height: innerHeight });
      setPos((was) => (was.x === next.x && was.y === next.y ? was : next));
    },
    [anchor],
  );
  const shut = useRef(onClose);
  shut.current = onClose;
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !anchor?.contains(t)) shut.current();
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [anchor]);
  /* The word takes the focus back once the month is gone, unless a pick opened something that took it. */
  const back = () =>
    requestAnimationFrame(() => {
      const at = document.activeElement;
      if (anchor?.isConnected && (!at || at === document.body)) anchor.focus();
    });
  return (
    <MonthPick
      day={day}
      today={today()}
      weekStart={weekStart}
      onPick={(d) => {
        onClose();
        back();
        onPick(d);
      }}
      frame={(month, grid) =>
        createPortal(
          <div
            ref={place}
            className="dag-datepick"
            role="dialog"
            aria-label={label}
            data-dag-datepick={month}
            style={{ left: pos.x, top: pos.y }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key !== "Escape") return;
              e.preventDefault();
              onClose();
              back();
            }}
          >
            {grid}
          </div>,
          document.body,
        )
      }
    />
  );
}

type ButtonRest = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "value" | "onClick"> & Record<`data-${string}`, string>;

/**
 * A date as a word that is pressed to change it: the app's date menu, and *Pick a date…*'s month
 * under it. `none` is the menu's *No date*, offered only where a date may be taken out.
 */
export function DatePick({
  value,
  label,
  words,
  onPick,
  none,
  ...rest
}: {
  /** `YYYY-MM-DD`. */
  value: string | null;
  /** What the menu and the month are called: *Starts*. */
  label: string;
  /** What the word says, when it is not the date alone. */
  words?: string;
  onPick(day: string): void;
  none?(): void;
} & ButtonRest) {
  const { menu, month, open, toMonth, shutMenu: closeMenu, shutMonth } = useMenuThenMonth();
  const id = useId();
  const said = words ?? (value ? dayWords(value) : "No date");
  const rows = menu
    ? dueRows(value, (d) => (d === null ? none?.() : d !== value && onPick(d)), toMonth).filter(
        (r) => r.key !== "none" || none !== undefined,
      )
    : [];
  return (
    <>
      <button
        id={id}
        type="button"
        className="dag-datepick__word"
        aria-haspopup="menu"
        aria-expanded={menu !== null || month !== null}
        aria-label={`${label}: ${said}`}
        data-value={value ?? ""}
        onClick={(e) => {
          if (month) return shutMonth();
          open(e);
        }}
        {...rest}
      >
        {said}
      </button>
      {menu ? (
        <TasksMenu
          at={menu.at}
          label={label}
          data={{ "data-dag-datepick-menu": "" }}
          opener={menu.opener}
          rows={rows}
          onClose={closeMenu}
        />
      ) : null}
      {month ? (
        <MonthDrop day={value ?? today()} label={`${label}: pick a date`} anchor={month} onPick={onPick} onClose={shutMonth} />
      ) : null}
    </>
  );
}

/**
 * A menu whose last row opens a month under the same word (*Pick a date…*, *Stops on a day…*). The
 * menu shuts without handing the focus back to the word, for the month takes it.
 */
export function useMenuThenMonth() {
  const [menu, setMenu] = useState<{ at: Spot; opener: HTMLElement } | null>(null);
  const [month, setMonth] = useState<HTMLElement | null>(null);
  const toMonth = useRef(false);
  return {
    menu,
    month,
    showing: menu !== null || month !== null,
    open: (e: { currentTarget: HTMLElement }) => setMenu({ at: under(e.currentTarget), opener: e.currentTarget }),
    /** The menu's last row: shut the menu, open the month. */
    toMonth: () => {
      if (!menu) return;
      toMonth.current = true;
      setMonth(menu.opener);
    },
    /** The menu asked to close. */
    shutMenu: () => {
      if (!menu) return;
      if (!toMonth.current) return shutMenu(menu.opener, () => setMenu(null));
      toMonth.current = false;
      setMenu(null);
    },
    shutMonth: () => setMonth(null),
  };
}

/**
 * A time of day, typed in the 24-hour clock and written when the field is left or Enter is pressed,
 * never a keystroke at a time. What is no time is put back, and the field says what one looks like;
 * Escape puts it back.
 */
export function TimeField({
  value,
  onCommit,
  className,
  ...rest
}: {
  /** `HH:MM`. */
  value: string;
  onCommit(time: string): void;
  id?: string;
  className: string;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
} & Record<`data-${string}`, string>) {
  const [refused, setRefused] = useState("");
  const said = useId();
  const field = useTypedField(value, timeTyped, onCommit, setRefused);
  const onKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    /* Escape takes back what was typed; the card the field is on stays open. */
    if (e.key === "Escape") {
      if (field.draft === value) return;
      e.stopPropagation();
      field.cancel();
    }
    e.currentTarget.blur();
  };
  return (
    <>
      <input
        {...rest}
        type="text"
        className={`${className} dag-timefield`}
        value={field.draft}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        placeholder="09:00"
        size={5}
        aria-invalid={refused ? true : undefined}
        aria-describedby={refused ? said : undefined}
        onFocus={(e) => {
          field.focus();
          setRefused("");
          e.currentTarget.select();
        }}
        onChange={(e) => field.setDraft(e.target.value)}
        onBlur={field.commit}
        onKeyDown={onKey}
      />
      {refused ? (
        <span id={said} className="dag-timefield__refused" role="alert" data-dag-time-refused="">
          “{refused}” is not a time: type it as 16:30.
        </span>
      ) : null}
    </>
  );
}
