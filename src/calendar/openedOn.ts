/**
 * Which occurrence of a series its page was last opened on (#745), from its card: what *this one*
 * means there. Kept for this window alone and never written — the page is the series' file, and
 * with none remembered *this one* is the next from today (`occurrenceMeant`).
 */
const asked = new Map<string, string>();

export const rememberOccurrence = (name: string, date: string | undefined): void => {
  if (date) asked.set(name, date);
  else asked.delete(name);
};

export const occurrenceOpened = (name: string): string | undefined => asked.get(name);
