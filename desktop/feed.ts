/**
 * The releases a chosen update channel reads (#525).
 *
 * electron-updater's GitHub provider decides which release to look at from one word: the updater's
 * `channel` when one was set, or else the running version's own pre-release word. A nightly build
 * looks only at nightlies, a beta build at betas and stable releases, a stable build at stable
 * releases — and a stable build that merely allows pre-releases takes whatever release is newest,
 * a beta as readily as a nightly. So `allowPrerelease` alone cannot make a stable build follow
 * nightlies, nor a nightly build go back to stable: the provider has to be told the channel.
 *
 * The updater's own `channel` is the one way to tell it, and its setter turns on `allowDowngrade`,
 * which a person must never get without saying yes to it (`desktop/updates.ts`, `downgrade`). This
 * provider is the GitHub one, unchanged, handed a *view* of the updater whose `channel` is the word
 * the person chose — every other property read through to the real updater, so `allowPrerelease`
 * and `currentVersion` are live — while the real updater's `channel` stays unset and its
 * `allowDowngrade` stays off. `main.ts` installs it with `setFeedURL` for every channel but a stable
 * build's own, which keeps the provider `app-update.yml` gave it.
 *
 * **A tag is not a release** (#1175). GitHub's `releases.atom` lists every tag, and the GitHub provider
 * takes the newest one of its channel and fails the check when it has no update file. One nightly that
 * failed after its tag was pushed therefore hid every published one behind it, for days. So a tag with
 * no update file is passed over here and the next entry is tried.
 */

import type { AppUpdater } from "electron-updater";
import { GitHubProvider } from "electron-updater/out/providers/GitHubProvider";
import type { ProviderRuntimeOptions } from "electron-updater/out/providers/Provider";

import type { UpdateChannel } from "./updates";

type GithubOptions = ConstructorParameters<typeof GitHubProvider>[0];

/** Where the releases are: `publish` in `desktop/electron-builder.yml`. */
export const RELEASES = { owner: "anydagorg", repo: "anydag" } as const;

/** What `setFeedURL` is handed: the `custom` provider below, and what it reads. */
interface ChannelFeedOptions {
  provider: "custom";
  updateProvider: typeof ChannelGitHubProvider;
  owner: string;
  repo: string;
  /** The update file's name as `app-update.yml` has it: the version's own channel, absent for stable. */
  channel?: string;
  /** The channel followed, or `null` for the version's own (then this is the GitHub provider exactly). */
  follow: UpdateChannel | null;
}

/** The updater as the provider sees it: the same object, but with `channel` answering `follow`. */
export function followingUpdater(updater: AppUpdater, follow: string | null): AppUpdater {
  if (follow === null) return updater;
  /* An own data property shadows the prototype's accessor: the setter, and so `allowDowngrade`, is
     never reached, and the real updater is not written at all. */
  return Object.create(updater, { channel: { value: follow, enumerable: true } }) as AppUpdater;
}

/** The tag whose release had no update file, or `null` when `error` is any other failure. The message is
 *  the only place the provider names it. */
function tagWithNoUpdateFile(error: unknown): string | null {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (code !== "ERR_UPDATER_CHANNEL_FILE_NOT_FOUND") return null;
  return /\/releases\/download\/([^/\s]+)\//.exec(String(message))?.[1] ?? null;
}

export class ChannelGitHubProvider extends GitHubProvider {
  /** Tags of the feed that turned out to have no update file, in the check being answered. */
  private unpublished: ReadonlySet<string> = new Set();

  constructor(options: { [key: string]: unknown }, updater: AppUpdater, runtimeOptions: ProviderRuntimeOptions) {
    const { follow, updateProvider: _provider, ...rest } = options;
    super(
      { ...rest, provider: "github" } as GithubOptions,
      followingUpdater(updater, typeof follow === "string" ? follow : null),
      runtimeOptions,
    );
  }

  /** The newest release of the channel that was published. Every turn drops one more tag from the feed,
   *  which lists ten, so it ends: with a release, or with the provider's own error. */
  override async getLatestVersion(): ReturnType<GitHubProvider["getLatestVersion"]> {
    const unpublished = new Set<string>();
    this.unpublished = unpublished;
    for (;;) {
      try {
        return await super.getLatestVersion();
      } catch (e) {
        const tag = tagWithNoUpdateFile(e);
        if (tag === null || unpublished.has(tag)) throw e;
        unpublished.add(tag);
      }
    }
  }

  protected override async httpRequest(...args: Parameters<GitHubProvider["httpRequest"]>): Promise<string | null> {
    const body = await super.httpRequest(...args);
    if (body === null || this.unpublished.size === 0 || !args[0].pathname.endsWith("/releases.atom")) return body;
    return body.replace(/<entry>[\s\S]*?<\/entry>/g, (entry) => {
      const tag = /\/releases\/tag\/([^"/]+)"/.exec(entry)?.[1];
      return tag !== undefined && this.unpublished.has(tag) ? "" : entry;
    });
  }
}

/** The feed for `follow` on a build whose own channel is `own`. */
export function channelFeed(follow: UpdateChannel | null, own: string): ChannelFeedOptions {
  return {
    provider: "custom",
    updateProvider: ChannelGitHubProvider,
    ...RELEASES,
    ...(own === "latest" ? {} : { channel: own }),
    follow: follow === own ? null : follow,
  };
}
