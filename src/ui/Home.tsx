import {
  Bot,
  CalendarDays,
  FileText,
  FolderOpen,
  GraduationCap,
  LayoutTemplate,
  LockOpen,
  Paperclip,
  SquareCheckBig,
  Table2,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";

import type { FileKind, BoardTree, TextKind } from "@/board/useBoard";
import { dayOf } from "@/note/event";
import { lockedAffordance, refuseLocked, setLocked } from "@/settings/lock";
import { askPage } from "@/ui/chrome";
import { Button } from "@/ui/controls";

import { continueOf, dateWords, eventWords, kindWord, practiseOf, todayOf, vaultEmpty, type TodayRow } from "./homeLists";
import { ListRow } from "./ListRow";
import { usePractice } from "./quiz/practice";
import { RECENT_LIMIT, readRecent } from "./recents";
import { StateForm } from "./StateForm";
import { TaskGlyph, overdueText } from "./TaskGlyph";
import { middle } from "./tabs/intent";
import { openTemplates } from "./templates";
import { OpenFolderForm, enterPath, pickFolder } from "./Vaults";

/** Lucide at one size and weight, stated once. */
const ICON = { size: 16, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** What Home can start: the five text kinds, and the two that are notes with a line in them. */
export type StartKind = TextKind | "task" | "event";

const KIND_ICON: Readonly<Record<FileKind, LucideIcon>> = {
  board: Workflow,
  note: FileText,
  quiz: GraduationCap,
  table: Table2,
  file: Paperclip,
};

/**
 * Every kind of file Home can start, in the order a person reaches for them, with the line that says
 * what it is for — the line an empty vault shows beside each (decision 4.4). `short` is the kinds a
 * vault with files in it offers as buttons, as drawn.
 */
const STARTS: readonly { kind: StartKind; label: string; icon: LucideIcon; line: string; short: boolean }[] = [
  { kind: "note", label: "Note", icon: FileText, line: "Write: headings, checklists, equations, pictures.", short: true },
  { kind: "board", label: "Board", icon: Workflow, line: "Map a subject out. Diagrams lay themselves out.", short: true },
  { kind: "task", label: "Task", icon: SquareCheckBig, line: "What to do next, and when.", short: true },
  { kind: "table", label: "Table", icon: Table2, line: "A reading list or a tracker.", short: true },
  { kind: "quiz", label: "Quiz", icon: GraduationCap, line: "Turn notes into questions, and practise.", short: true },
  { kind: "event", label: "Event", icon: CalendarDays, line: "Something with a date and a time.", short: false },
];

/** The hooks a starting control carries: the suite's, kept from the card Home was before. */
const startHooks = (kind: StartKind): Record<`data-${string}`, string | undefined> => ({
  "data-dag-welcome-start": kind,
  "data-dag-welcome-new": kind === "board" ? "" : undefined,
  "data-dag-welcome-note": kind === "note" ? "" : undefined,
  "data-dag-welcome-task": kind === "task" ? "" : undefined,
});

/**
 * Home (#675, decisions 2.1, 4.1 and 4.4 of the design refresh): one reading column, the same at
 * every width, headed by the date. Then four sections, each drawn only when the vault has something
 * for it — **Today** (what is overdue and due, and today's events), **Continue** (the files this
 * browser opened last, then what was made since), **Practise** (the quizzes with questions in
 * Mistakes) and **Start**. A vault of boards and nothing else is Continue and Start.
 *
 * **An empty vault is Home with Start grown**: no date, a heading that says so, and each kind of file
 * a row with one line on what it is for. **Nothing is written until the person makes something**:
 * every list here is read off what the page already has (`homeLists.ts`), and the listing it reads is the
 * one the change feed keeps current, so a file another program writes into the folder appears
 * without a reload.
 *
 * Locked, Start says so and offers Unlock in place; its controls stay, visibly unavailable.
 */
export function Home({
  list,
  locked = false,
  onStart,
  onOpenFile,
  onPractise,
}: {
  list: BoardTree;
  locked?: boolean;
  onStart(kind: StartKind): void;
  onOpenFile(kind: FileKind, name: string): void;
  /** A quiz's own practice run. */
  onPractise(name: string): void;
}) {
  const empty = vaultEmpty(list);
  /* The day in the vault's time zone (*The time zone*): what *due today* and *overdue* are measured
     against, and the heading. Worked out on every draw, which a listing change is, so a page left
     open over midnight turns the day with the next one. */
  const day = dayOf(Date.now());
  const [recent] = useState(readRecent);
  const practice = usePractice(list.loaded && !empty);

  const today = useMemo(() => (list.loaded ? todayOf(list, day) : []), [list, day]);
  const going = useMemo(
    () => (list.loaded ? continueOf(list, recent, RECENT_LIMIT, new Set(today.map((r) => r.name))) : []),
    [list, recent, today],
  );
  const practise = useMemo(() => (practice ? practiseOf(list, practice.counts) : []), [list, practice]);

  const start = (kind: StartKind) => (locked ? refuseLocked() : onStart(kind));

  return (
    <main
      className="dag-home"
      aria-label="Home"
      data-dag-welcome=""
      data-dag-home=""
      data-dag-welcome-empty={empty ? "" : undefined}
    >
      <div className="dag-home__column">
        {empty ? (
          <StateForm
            className="dag-home__empty"
            title="This vault is empty"
            sentence="Make the first file, or put files in the folder: they appear here as they are written."
          />
        ) : (
          <h1 className="dag-home__date dag-voice-title" data-dag-home-date={day}>
            {dateWords(day)}
          </h1>
        )}

        {today.length ? (
          <Section id="today" label="Today">
            {today.map((row) => (
              <TodayLine key={`${row.kind}:${row.name}`} row={row} day={day} onOpen={(name) => onOpenFile("note", name)} />
            ))}
          </Section>
        ) : null}

        {going.length ? (
          <Section id="continue" label="Continue">
            {going.map((file) => {
              const Icon = KIND_ICON[file.kind];
              const task = file.kind === "note" ? list.tasks[file.name] : undefined;
              const event = file.kind === "note" && !task && list.events[file.name];
              return (
                <Line
                  key={`${file.kind}:${file.name}`}
                  mark={
                    task ? (
                      <TaskGlyph state={task.state} />
                    ) : event ? (
                      <CalendarDays {...ICON} aria-hidden="true" />
                    ) : (
                      <Icon {...ICON} aria-hidden="true" />
                    )
                  }
                  title={file.title}
                  tip={file.name}
                  fact={kindWord(list, file.kind, file.name)}
                  data={
                    file.opened
                      ? { "data-dag-home-recent-item": file.name, "data-dag-home-recent-kind": file.kind }
                      : { "data-dag-home-new-item": file.name, "data-dag-home-new-kind": file.kind }
                  }
                  onOpen={() => onOpenFile(file.kind, file.name)}
                />
              );
            })}
          </Section>
        ) : null}

        {practise.length ? (
          <Section id="practise" label="Practise">
            {practise.map((quiz) => (
              <Line
                key={quiz.name}
                mark={<GraduationCap {...ICON} aria-hidden="true" />}
                title={quiz.title}
                tip={`Practise ${quiz.title}`}
                fact={`${quiz.count} ${quiz.count === 1 ? "question" : "questions"}`}
                data={{ "data-dag-home-practise-item": quiz.name }}
                onOpen={() => onPractise(quiz.name)}
              />
            ))}
          </Section>
        ) : null}

        <Start empty={empty} locked={locked} templates={!!list.templates} onStart={start} />
        {empty ? <Elsewhere /> : null}
      </div>
    </main>
  );
}

/** A section: its label in the label voice, and its rows. Drawn only when it has rows. */
function Section({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const made = useId();
  const labelId = `dag-home-${id}-${made.replace(/:/g, "")}`;
  return (
    <section className="dag-home__section" aria-labelledby={labelId} data-dag-home-section={id}>
      <h2 className="dag-home__label dag-voice-label" id={labelId}>
        {label}
      </h2>
      <ul className="dag-home__rows">{children}</ul>
    </section>
  );
}

/**
 * One row of a section: `ListRow`, whose name is the button that opens it. The button covers the
 * row (`dag-home__open`), so a press anywhere on it opens what it names, and its focus draws the
 * row's one ring. A middle click opens it in a new tab.
 */
function Line({
  mark,
  title,
  tip,
  fact,
  needs,
  wrap,
  data,
  onOpen,
}: {
  /** The name is kept whole and the fact at the end wraps, for a row whose name is the point. */
  wrap?: boolean;
  mark: ReactNode;
  title: string;
  tip?: string;
  fact?: ReactNode;
  needs?: boolean;
  data: Record<`data-${string}`, string>;
  onOpen(): void;
}) {
  return (
    <ListRow
      as="li"
      className={wrap ? "dag-home__row dag-home__row--wrap" : "dag-home__row"}
      needs={needs}
      mark={mark}
      name={
        <button
          type="button"
          className="dag-home__open dag-listrow__main"
          title={tip}
          onClick={onOpen}
          onAuxClick={middle(onOpen)}
        >
          {title}
        </button>
      }
      end={
        fact ? (
          needs ? (
            /* Said as a task list says it: the due date's own heavy `dangerText` words (`.dag-task-due[data-overdue]`),
               not the fact voice, whose regular slate would take the row's heavy end back (#855). */
            <span className="dag-task-due" data-overdue="">
              {fact}
            </span>
          ) : (
            <span className="dag-voice-fact">{fact}</span>
          )
        ) : undefined
      }
      {...data}
    />
  );
}

/** A row of Today: a task, said *Overdue, Tue 1 Dec* in words when its date has passed, or an event. */
function TodayLine({ row, day, onOpen }: { row: TodayRow; day: string; onOpen(name: string): void }) {
  switch (row.kind) {
    case "task":
      return (
        <Line
          mark={<TaskGlyph state={row.task.state} />}
          title={row.title}
          tip={row.name}
          fact={row.late ? overdueText(row.task.due, day) : "Due today"}
          needs={row.late}
          data={{ "data-dag-home-due-item": row.name }}
          onOpen={() => onOpen(row.name)}
        />
      );
    case "event":
      return (
        <Line
          mark={<CalendarDays {...ICON} aria-hidden="true" />}
          title={row.title}
          tip={row.name}
          fact={eventWords(row.item, day)}
          data={{ "data-dag-home-event-item": row.name }}
          onOpen={() => onOpen(row.name)}
        />
      );
  }
}

/**
 * Start: the ways to make a file. In a vault with files it is a row of buttons, as drawn; in an empty
 * vault it is grown — every kind a row with a line on what it is for, then the two ways a vault
 * fills without the app making anything: another folder, and an agent.
 */
function Start({
  empty,
  locked,
  templates,
  onStart,
}: {
  empty: boolean;
  locked: boolean;
  templates: boolean;
  onStart(kind: StartKind): void;
}) {
  const blocked = lockedAffordance(locked);
  const made = useId();
  const labelId = `dag-home-start-${made.replace(/:/g, "")}`;
  return (
    <section className="dag-home__section" aria-labelledby={labelId} data-dag-home-section="start">
      <h2 className="dag-home__label dag-voice-label" id={labelId}>
        Start
      </h2>
      {locked ? (
        <div className="dag-home__locked">
          <p className="dag-home__lockedline" data-dag-welcome-locked="">
            {empty
              ? "Read only: unlock to make a board, a note, a task, an event, a quiz or a table."
              : "Read only: nothing here can be changed until you unlock."}
          </p>
          <Button variant="primary" size="sm" data-dag-welcome-unlock="" onClick={() => setLocked(false)}>
            <LockOpen size={14} strokeWidth={2} aria-hidden="true" />
            <span>Unlock</span>
          </Button>
        </div>
      ) : null}
      {empty ? (
        <ul className="dag-home__rows">
          {STARTS.map(({ kind, label, icon: Icon, line }) => (
            <ListRow
              as="li"
              key={kind}
              className="dag-home__row dag-home__row--start"
              mark={<Icon {...ICON} aria-hidden="true" />}
              name={
                <button
                  type="button"
                  className="dag-home__open dag-listrow__main"
                  {...startHooks(kind)}
                  {...blocked}
                  onClick={() => onStart(kind)}
                >
                  {label}
                </button>
              }
              facts={line}
            />
          ))}
        </ul>
      ) : (
        <div className="dag-home__starts">
          {STARTS.filter((s) => s.short).map(({ kind, label, icon: Icon }) => (
            <Button key={kind} {...startHooks(kind)} {...blocked} onClick={() => onStart(kind)}>
              <Icon size={14} strokeWidth={2} aria-hidden="true" />
              <span>{label}</span>
            </Button>
          ))}
          {templates ? (
            <Button data-dag-home-template="" {...blocked} onClick={() => (locked ? refuseLocked() : openTemplates())}>
              <LayoutTemplate size={14} strokeWidth={2} aria-hidden="true" />
              <span>From a template</span>
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}

/**
 * The two ways an empty vault fills without the app writing anything: open another folder (any
 * folder of Markdown is a vault), or let an agent write here (Settings → Agent access).
 */
function Elsewhere() {
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function open() {
    setProblem(null);
    const picked = await pickFolder();
    if (picked === undefined) return setAsking(true);
    if (picked === null) return;
    try {
      await enterPath(picked);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That did not work.");
    }
  }
  const made = useId();
  const labelId = `dag-home-elsewhere-${made.replace(/:/g, "")}`;
  return (
    <section className="dag-home__section" aria-labelledby={labelId} data-dag-home-section="elsewhere">
      <h2 className="dag-home__label dag-voice-label" id={labelId}>
        Already have notes?
      </h2>
      <ul className="dag-home__rows">
        <Line
          mark={<FolderOpen {...ICON} aria-hidden="true" />}
          title="Open another folder"
          fact="any folder of Markdown is a vault"
          wrap
          data={{ "data-dag-home-open-folder": "" }}
          onOpen={() => void open()}
        />
        <Line
          mark={<Bot {...ICON} aria-hidden="true" />}
          title="Let an agent write here"
          fact="Settings, Agent access"
          wrap
          data={{ "data-dag-home-agent": "" }}
          onOpen={() => askPage("settings", "agent-access")}
        />
      </ul>
      {asking ? <OpenFolderForm onCancel={() => setAsking(false)} /> : null}
      {problem ? (
        <p className="dag-vault__problem" role="alert" data-dag-vault-problem="">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
