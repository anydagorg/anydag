# The showcase vaults

Two vaults written for the pictures on the landing page (#705, part of #259). The words each picture
holds are listed in `docs/design-refresh/landing/04-sections/SECTIONS.md`; the picture script (#706)
draws them from these folders.

| Vault | Folder | Pictures drawn from it |
|---|---|---|
| [My notebook](study/README.md), a person studying how learning works | `study/My notebook/` | First screen, Write, Connect, Remember, Yours, Download |
| [Platform team](engineering/README.md), a small team building a document service | `engineering/Platform team/` | Map, Plan, Your agent |

The folder name is the name the app shows in the sidebar. Each README sits one level above its vault,
so that it is not a note in the pictures.

## Opening one

From a checkout:

```sh
npm ci
npm run build
npm run server:build
npm run anydag -- serve "docs/showcase/study/My notebook"
```

With `anydag` already installed, it is `anydag serve <folder>`. The desktop app can open either folder
too.

Opening a vault writes the app's own state into its `.anydag/` folder, which git ignores here. Anything you edit in the
app is an edit to a committed file: copy the folder somewhere else first if you only want to play.

## The day the pictures are taken

Both vaults are written for **Thursday 12 November 2026**. *Due today*, *Overdue* and the week on the
calendar hold only with the page's clock on that day, so the picture script sets it. Event times carry
no offset: 09:30 is drawn as 09:30 in any time zone.

## Writing in them

- The content is written, not generated: short notes that say something true and link to the notes
  they relate to. The people, the service and the team's decisions are invented; no real company's
  branding and no personal data.
- A picture's words are the vault's own. Change them here and in `SECTIONS.md` together.
- Tasks, projects and events are written as `spec/note.md` reads them. Each task has its own
  `number:`; a new one takes the next.
- The Graph draws only `[[wikilinks]]` and `dag:` references, so a new note needs links to join a
  cluster.
