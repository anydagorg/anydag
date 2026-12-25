/**
 * What an older AnyDag kept about a quiz, read as the note its file is now (#1211).
 *
 * Until 0.14 a `.quiz.md` file was a kind of its own, named without its suffix: `Learning/Memory` for
 * `Learning/Memory.quiz.md`. It is a note now, named as any note is — the path without `.md` — so
 * the same file is `Learning/Memory.quiz`. The file itself never changed, and what was kept beside
 * it under the old name has to find it: an entry in the trash, a saved tab or favourite, a link
 * with `?quiz=`, a chat about it, a `[[wikilink]]` written without the suffix.
 *
 * Plain on purpose — no browser API and no `@/` alias: the server and the CLI bundle it.
 */

const SUFFIX = ".quiz";

/** The name of the note a quiz called `name` is now. */
export const quizAsNote = (name: string): string => name + SUFFIX;

/** The name a `.quiz.md` note went by while it was a quiz, or `null` for any other name. */
export const quizNameOf = (note: string): string | null =>
  note.length > SUFFIX.length && note.toLowerCase().endsWith(SUFFIX) ? note.slice(0, -SUFFIX.length) : null;

/** A stored `kind:name` — a favourite — with a quiz's made its note's; any other as it is. */
export const quizKeyAsNote = (key: string): string => (key.startsWith("quiz:") ? `note:${quizAsNote(key.slice(5))}` : key);

/**
 * An address that opened a quiz, or the Quizzes page, made one this app has: `?quiz=x`, and a run of
 * it, opens the note; `?quizzes=1` opens nothing, which is Home. Changes `q` and says whether it did.
 */
export function quizAddressAsNote(q: URLSearchParams): boolean {
  const quiz = q.get("quiz");
  if (quiz === null && !q.has("quizzes")) return false;
  for (const key of ["quiz", "quizzes", "run"]) q.delete(key);
  if (quiz) q.set("note", quizAsNote(quiz));
  return true;
}
