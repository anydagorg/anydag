import { GraduationCap, Play, Plus, RotateCcw } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import type { BoardTree } from "@/board/useBoard";
import { folderQuizzes } from "@/quiz/folder";
import { Button } from "@/ui/controls";
import { DisplayPopover } from "@/ui/HeaderPopover";
import { ListRow } from "@/ui/ListRow";
import { PageLoading, StateForm } from "@/ui/StateForm";

import type { PageHeader } from "@/ui/Toolbar";

import { NewQuizDialog } from "./NewQuizDialog";
import type { Practice } from "./practice";
import { collation } from "@/locale";

/**
 * The Quizzes page (#680, decision 5.0 of the design refresh): every quiz as a list row in the
 * reading column, Mistakes first, with a filter field and *New quiz* in the page header.
 *
 * Nothing here is a copy of anything. The rows are `/__board/list`'s `quizzes`, `titles` and
 * `questions`, kept current by the change feed; the Mistakes count on each is the practice record's,
 * kept current by `dag:practice`. A preset is one quiz file, so a row's *Practice* is that quiz's
 * run, and Mistakes is the one preset the system makes. A folder chosen in Display is one more run:
 * every quiz under it, its own row under Mistakes.
 */

/**
 * What the Quizzes page runs, after `?quizzes=1&run=`: Mistakes, or every quiz in a folder as one run
 *, `folder:<path>`.
 */
export type QuizzesRun = "mistakes" | `folder:${string}`;

interface Row {
  name: string;
  title: string;
  folder: string;
  questions: number;
  mistakes: number;
}

const leaf = (name: string) => name.slice(name.lastIndexOf("/") + 1);
const folderOf = (name: string) => (name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : "");
const questionsOf = (n: number) => `${n} ${n === 1 ? "question" : "questions"}`;
/** Display's choice for "no folder chosen": a name no folder can have. */
const EVERY = "\u0000";

interface Props {
  /** The page header, which the page hands its field, its Display and *New quiz* (#668, #680). */
  header: PageHeader;
  list: BoardTree;
  practice: Practice | null;
  onOpen(name: string): void;
  onPractice(name: string): void;
  onMistakes(): void;
  /** Practise every quiz under a folder, as one run. */
  onPracticeFolder?(folder: string): void;
  /** Make a quiz called this. Absent while the app is locked, and so is *New quiz*. */
  onCreate?(title: string): void;
}

export function QuizzesView({ header, list, practice, onOpen, onPractice, onMistakes, onPracticeFolder, onCreate }: Props) {
  const [filter, setFilter] = useState("");
  const [folder, setFolder] = useState<string | null>(null);
  /* The *New quiz* dialog: the header's button, and the empty page's. */
  const [naming, setNaming] = useState(false);

  const rows = useMemo<Row[]>(
    () =>
      list.quizzes
        .map((name) => ({
          name,
          title: list.titles[name] ?? leaf(name),
          folder: folderOf(name),
          questions: list.questions[name] ?? 0,
          mistakes: practice?.counts[list.ids[name] ?? ""] ?? 0,
        }))
        .sort((a, b) => collation({ numeric: true }).compare(a.title, b.title) || collation().compare(a.name, b.name)),
    [list, practice],
  );
  const folders = useMemo(() => [...new Set(rows.map((r) => r.folder))].sort(), [rows]);
  const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter(
    (r) =>
      (folder === null || r.folder === folder) &&
      words.every((w) => r.title.toLowerCase().includes(w) || r.name.toLowerCase().includes(w)),
  );
  const clear = () => {
    setFilter("");
    setFolder(null);
  };

  return (
    <>
      <div className="dag-quizzes" data-dag-quizzes="">
        <div className="dag-quizzes__column">
          {/* The filter, Display and New head the list they act on (#1150, decision 3.5). */}
          {header({
            views: (
              <input
                type="search"
                className="dag-quizzes__filter"
                placeholder="Filter"
                aria-label="Filter quizzes"
                value={filter}
                data-dag-quizzes-filter=""
                onChange={(e) => setFilter(e.target.value)}
              />
            ),
            display: hasFolders(folders)
              ? () => <FolderDisplay folders={folders} folder={folder} onFolder={setFolder} />
              : undefined,
            action: onCreate
              ? {
                  label: "New quiz",
                  verb: "New",
                  render: (words) => (
                    <Button variant="primary" size="sm" data-dag-quizzes-make="" onClick={() => setNaming(true)}>
                      <Plus size={14} strokeWidth={2} aria-hidden="true" />
                      {words}
                    </Button>
                  ),
                }
              : undefined,
          })}
          <QuizzesBody loaded={list.loaded}>
            {rows.length === 0 ? (
              <NoQuizzes onNew={onCreate ? () => setNaming(true) : undefined} />
            ) : (
              <>
                <MistakesRows
                  practice={practice}
                  onMistakes={onMistakes}
                  folderRun={
                    folder && onPracticeFolder ? <FolderRow folder={folder} list={list} onPractice={onPracticeFolder} /> : null
                  }
                />
                <ul className="dag-quizzes__list" aria-label="Quizzes">
                  {shown.map((r) => (
                    <QuizRow key={r.name} row={r} onOpen={onOpen} onPractice={onPractice} />
                  ))}
                </ul>
                <QuizNoMatch shown={shown.length} filter={filter} onClear={clear} />
              </>
            )}
          </QuizzesBody>
        </div>
      </div>
      {naming && onCreate ? <NewQuizDialog onClose={() => setNaming(false)} onCreate={onCreate} /> : null}
    </>
  );
}

/** Whether the folders are a choice at all: more than one, or one that is not the vault's top. */
const hasFolders = (folders: string[]) => folders.length > 1 || (folders.length === 1 && folders[0] !== "");

/** Display on the Quizzes page: the one view option it has, the folder the list is narrowed to. */
function FolderDisplay({
  folders,
  folder,
  onFolder,
}: {
  folders: string[];
  folder: string | null;
  onFolder(f: string | null): void;
}) {
  return (
    <DisplayPopover held={folder === null ? 0 : 1}>
      <label className="dag-quizzes__option">
        <span>Folder</span>
        <select
          className="dag-select dag-quizzes__folder"
          value={folder ?? EVERY}
          data-dag-quizzes-folder=""
          onChange={(e) => onFolder(e.target.value === EVERY ? null : e.target.value)}
        >
          <option value={EVERY}>Every folder</option>
          {folders.map((f) => (
            <option key={f} value={f}>
              {f || "Top level"}
            </option>
          ))}
        </select>
      </label>
    </DisplayPopover>
  );
}

/** The runs over many quizzes, above them: Mistakes always, and the chosen folder's. */
function MistakesRows({
  practice,
  onMistakes,
  folderRun,
}: {
  practice: Practice | null;
  onMistakes(): void;
  /** The chosen folder's run, its own row under what Mistakes says of itself. */
  folderRun: ReactNode;
}) {
  const inMistakes = practice?.pool.length ?? 0;
  const graduate = practice?.graduate ?? 2;
  return (
    <div className="dag-quizzes__runs">
      <ul className="dag-quizzes__list" aria-label="Runs">
        <ListRow
          as="li"
          className="dag-quizzes__row"
          data-dag-quizzes-mistakes={inMistakes}
          mark={<RotateCcw size={16} strokeWidth={2} aria-hidden="true" />}
          name="Mistakes"
          facts={inMistakes ? `${questionsOf(inMistakes)} to practice` : "Nothing to practice"}
          end={
            /* Nothing to practice is said in words; a greyed button would say it twice. */
            inMistakes ? (
              <RunButton hook={{ "data-dag-quizzes-practice-mistakes": "" }} label="Practice Mistakes" onClick={onMistakes} />
            ) : undefined
          }
        />
      </ul>
      <p className="dag-quizzes__about dag-voice-fact">
        A question you get wrong comes to Mistakes, and leaves once you get it right {graduate}{" "}
        {graduate === 1 ? "time" : "times in a row"} there.
      </p>
      {folderRun ? (
        <ul className="dag-quizzes__list" aria-label="Folder run">
          {folderRun}
        </ul>
      ) : null}
    </div>
  );
}

/** A folder chosen in Display: every quiz under it, subfolders too, is one run. */
function FolderRow({ folder, list, onPractice }: { folder: string; list: BoardTree; onPractice(folder: string): void }) {
  const inFolder = folderQuizzes(list.quizzes, list.titles, folder);
  const questions = inFolder.reduce((n, name) => n + (list.questions[name] ?? 0), 0);
  if (!inFolder.length) return null;
  return (
    <ListRow
      as="li"
      className="dag-quizzes__row"
      mark={<Play size={16} strokeWidth={2} aria-hidden="true" />}
      name={`Every quiz in ${folder}`}
      facts={questionsOf(questions)}
      end={
        <RunButton
          hook={{ "data-dag-quizzes-practice-folder": folder }}
          label={`Practice the folder ${folder}`}
          words="Practice the folder"
          disabled={questions === 0}
          title={`Every question of the ${inFolder.length} ${inFolder.length === 1 ? "quiz" : "quizzes"} in ${folder}, subfolders included, as one run`}
          onClick={() => onPractice(folder)}
        />
      }
    />
  );
}

/** One quiz: its title, which opens it and covers the row, where it is and how many questions, and its run. */
function QuizRow({ row, onOpen, onPractice }: { row: Row; onOpen(name: string): void; onPractice(name: string): void }) {
  return (
    <ListRow
      as="li"
      className="dag-quizzes__row"
      data-dag-quizzes-card={row.name}
      mark={<GraduationCap size={16} strokeWidth={2} aria-hidden="true" />}
      name={
        <button type="button" className="dag-quizzes__open dag-listrow__main" title={row.name} onClick={() => onOpen(row.name)}>
          {row.title}
        </button>
      }
      facts={
        <>
          {row.folder ? <span className="dag-quizzes__where">{row.folder}</span> : null}
          <span>{questionsOf(row.questions)}</span>
          {row.mistakes ? <span className="dag-quizzes__mistakes">{row.mistakes} in Mistakes</span> : null}
        </>
      }
      end={
        <RunButton
          hook={{ "data-dag-quizzes-practice": row.name }}
          label={`Practice ${row.title}`}
          disabled={row.questions === 0}
          onClick={() => onPractice(row.name)}
        />
      }
    />
  );
}

/** A row's run, at its end: quiet, since the page's one filled button is *New quiz*. */
function RunButton({
  hook,
  label,
  words = "Practice",
  disabled,
  title,
  onClick,
}: {
  hook: Record<`data-${string}`, string>;
  /** What a screen reader hears: which run, when the word alone repeats down the list. */
  label: string;
  words?: string;
  disabled?: boolean;
  title?: string;
  onClick(): void;
}) {
  return (
    <Button
      variant="quiet"
      size="sm"
      className="dag-quizzes__practice"
      aria-label={label}
      disabled={disabled}
      title={title}
      onClick={onClick}
      {...hook}
    >
      <Play size={14} strokeWidth={2} aria-hidden="true" />
      <span>{words}</span>
    </Button>
  );
}

/** The list while it is read: blank for the beat, then one quiet line (#665). */
function QuizzesBody({ loaded, children }: { loaded: boolean; children: ReactNode }) {
  return loaded ? <>{children}</> : <PageLoading label="Reading the quizzes…" className="dag-quizzes__loading" />;
}

/** A vault with no quiz: the one state form, with the way to the first. */
function NoQuizzes({ onNew }: { onNew?(): void }) {
  return (
    <StateForm
      heading="h2"
      title="No quizzes yet"
      sentence={
        onNew
          ? "A quiz is a file of questions, and every quiz in this vault is listed here."
          : "A quiz is a file of questions. Unlock the app to make one."
      }
      actions={onNew ? [{ label: "New quiz", onClick: onNew, data: { "data-dag-quizzes-first": "" } }] : []}
      data={{ "data-dag-quizzes-none": "" }}
      className="dag-quizzes__state"
    />
  );
}

/** The filter leaves no quiz: said where the rows would be, with the one way back. */
function QuizNoMatch({ shown, filter, onClear }: { shown: number; filter: string; onClear(): void }) {
  if (shown > 0) return null;
  const words = filter.trim();
  return (
    <StateForm
      heading="h2"
      title={words ? `No quiz matches “${words}”` : "No quiz in this folder"}
      sentence="The filter reads quiz titles and names."
      actions={[{ label: "Clear the filter", onClick: onClear }]}
      data={{ "data-dag-quizzes-empty": "" }}
      className="dag-quizzes__state"
    />
  );
}
