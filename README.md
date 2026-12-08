# spoti

A local-first command-line client for controlling Spotify through Spotify Connect.

[![Spoti on StartupScores](https://startupscores.com/badge/spoti.svg?style=shield&v=combo&theme=dark)](https://startupscores.com/open-source/spoti)

[Website](https://spoti.bzenky.dev/) · [npm](https://www.npmjs.com/package/@bzenky/spoti) · [Releases](https://github.com/bzenky/spoti/releases)

> `spoti` is an independent project and is not affiliated with, endorsed by, or sponsored by Spotify AB.

`spoti` controls playback on an existing Spotify client or Connect device; it does not stream audio itself.

## Requirements

- Node.js 22 or newer
- A Spotify developer application and client ID
- Spotify Premium: Spotify requires the owner of a development-mode app to have Premium, and each `spoti` user owns their app
- A Spotify client or Connect device available for playback

## Spotify application setup

Create an application in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and register this exact redirect URI:

```text
http://127.0.0.1:43821/callback
```

After installing `spoti`, run the guided setup:

```bash
spoti setup
```

It shows the dashboard link and the exact redirect URI to register, offers to open the dashboard, and checks that the pasted value is a 32-character client ID. It then logs you in and lists the Spotify devices that are online. Running `spoti login` before setup starts the same guide.

The login prints the Spotify authorization URL, so you can open it manually when no browser opens, for example in WSL. Over SSH, forward the callback port first so your local browser can reach `spoti`:

```bash
ssh -L 43821:127.0.0.1:43821 <host>
```

If Spotify shows `INVALID_CLIENT: Invalid redirect URI`, the redirect URI registered in your app does not match the one `spoti` printed.

To save the client ID without the guide or login, for example in a script, pass it directly and log in separately:

```bash
spoti setup <client-id>
spoti login
```

When developing from source, use:

```bash
npm run dev -- setup
npm run dev -- login
```

Press Escape to cancel the client ID prompt without saving the entered text.

The setup command stores the public client ID in your local `spoti` configuration. For temporary sessions, CI, or an explicit override, you can still use:

```bash
export SPOTIFY_CLIENT_ID="your-client-id"
```

PowerShell:

```powershell
$env:SPOTIFY_CLIENT_ID = "your-client-id"
```

The environment variable takes precedence over the stored value. To use a different local callback, register it in the same Spotify application and set:

```bash
export SPOTIFY_REDIRECT_URI="http://127.0.0.1:5000/callback"
```

PowerShell:

```powershell
$env:SPOTIFY_REDIRECT_URI = "http://127.0.0.1:5000/callback"
```

The redirect URI must use HTTPS except for local development, where an explicit `http://127.0.0.1` URI is allowed. Do not use `localhost` or wildcard redirect URIs. No client secret is needed or accepted by `spoti`; authentication uses Authorization Code with PKCE.

## Installation

Install the latest published release from npm:

```bash
npm install --global @bzenky/spoti
spoti --help
```

## Install for development

```bash
npm install
npm run build
npm link
```

Then verify the executable:

```bash
spoti --help
```

You can also run commands without linking:

```bash
npm run dev -- --help
npm run dev -- status
```

## Usage

Run `spoti` with no command, or use `spoti --help`, to see the complete command overview:

```bash
spoti
spoti --help
```

Open the full interactive TUI explicitly:

```bash
spoti interactive
# alias: spoti i
```

The TUI opens on current playback, updates progress locally every second, and
refreshes Spotify state every ten seconds while Player or Lyrics is active.
The `refreshIntervalMs` setting controls CLI watch mode, not TUI polling.

The Player displays Spotify album artwork when the terminal supports Kitty
graphics, iTerm2 inline images, or Sixel and the window is at least 64 columns
wide and 18 rows tall. Examples include Kitty, Ghostty, iTerm2, Konsole, Rio,
and XTerm. Windows Terminal requires a version with Sixel support. WezTerm,
Warp, and VS Code have protocol limitations that can affect rendering; in
VS Code, enable `terminal.integrated.enableImages` and set
`terminal.integrated.gpuAcceleration` to `on`.

GNOME Terminal, macOS Terminal.app, and the legacy Windows console keep the
text-only playback view. Smaller windows also hide artwork. Artwork height
adapts to terminal cell dimensions, and resizing reloads and redraws the cover
without interrupting playback. Compatibility
depends on the terminal app and version, rather than the operating system;
see the [image renderer's compatibility table](https://github.com/endernoke/ink-picture#compatibility-with-terminal-emulators)
for protocol details.

Use these keyboard controls:

```text
1       Player
/       Search
q       Queue
d       Devices
l       Library
y       Lyrics
?       Help

Space   play or pause (Player)
n       next track (Player)
p       previous track (Player)
← / →   seek backward or forward 10 seconds (Player)
0       restart the current track (Player and Lyrics)
- / +   lower or raise volume by 5% (Player)
s       toggle shuffle (Player)
r       cycle repeat off, track, and context (Player)
h       like or unlike the current track (Player and Lyrics); like, save, or follow the selected item (Library and Search)
a       add the current track to a playlist (Player)
Ctrl+R  refresh now (Player)

Esc     back one level, or exit from Player
x       exit from Player or Help
Ctrl+X  exit from Search, Queue, Devices, Library, Lyrics, or the playlist picker
Ctrl+C  exit from any screen
```

On Search, type a query and press Enter. Use up/down to select a result, then Enter to play it. For a selected track, press `a` to choose a playlist and add the track without starting playback. Press `h` on any result to like a track, save an album, or follow an artist or playlist, and press it again to undo that. Once results are showing, `h` acts on the selected result instead of typing; edit the query first to type an `h`. Tab or left/right switches between tracks, albums, artists, playlists, podcasts, episodes, and audiobooks. Enter on a podcast or audiobook opens its episodes or chapters, as in Library, so you can choose one; Esc returns to the same results. `h` saves a podcast, episode, or audiobook. Search results are cached for the active TUI session, stale requests are cancelled when the query changes, and leaving Search cancels an in-flight search or playback request.

Queue displays the current item and Spotify's upcoming items. Press `a` to search for a track, use up/down to select it, and press Enter to add it. Press `r` to refresh. Spotify does not expose arbitrary queue removal or position jumping, so the TUI does not offer those actions.

Devices lists all Spotify Connect devices with active status, type, volume, and the saved default. The active device is selected automatically. Use up/down and Enter to transfer playback; pressing Enter on the active device is a safe no-op. Press `s` to set or clear the selected default device, `i` to show or hide device IDs when names are duplicated, and `r` to refresh. Restricted devices or entries without a usable ID remain visible with an explanation but cannot be selected for transfer.

On Devices, press `o` to open the local Spotify app without leaving the TUI.

When you play something from Search, Library, or Player and no Spotify device is active, the TUI opens Devices and says what is waiting. Press Enter on a device to move playback there and start it; you return to Player. Press `o` first to open Spotify on this computer, or Esc to go back without playing.
spoti refreshes the device list after requesting the launch. If your device has
not appeared yet, wait for Spotify to open and press `r` to refresh again.
Spotify must be installed and registered to handle `spotify:` links. To use a
remote device, open Spotify on that device and refresh the list.

Library uses Tab or left/right to switch among Playlists, Albums, Artists (the artists you follow), Liked, Recent, Top tracks, Top artists, Podcasts, Episodes (Your Episodes), and Audiobooks; from Playlists, left reaches Audiobooks, Episodes, and Podcasts first. Switching works while a category loads, and a category you pass quickly is not loaded. Use up/down and Enter to open a playlist, podcast, or audiobook, or play the selected track, album, artist, or episode; an opened podcast lists its episodes newest first, an opened audiobook lists its chapters, and each shows how far you listened; press `h` to like a track, save an album, or follow an artist or playlist, and press it again on a saved item to undo that (`h` is ignored while you filter or edit, and refuses playlists you own, because Spotify treats unfollowing your own playlist as deleting it); `n` and `p` navigate lazily loaded pages. In Top tracks or Top artists, press `t` to cycle between the last 4 weeks, about 6 months, and about 1 year. In a playlist you own, press `e` to edit its details, press `m` to move the selected track to a one-based position, or press `r` to remove it (after a `y` confirmation). Press `u` to put the last removed track back, if it came from the playlist you are viewing (`u` is ignored while you filter or edit; undo restores one copy even if removal took several). Previously visited pages remain cached for the TUI session, and Esc returns from playlist tracks, podcast episodes, or audiobook chapters to their list before returning to Player. On an audiobook chapter, `h` saves or removes the audiobook, because Spotify cannot save one chapter.

Inside a playlist, press `/` to filter all playlist tracks by title or artist. Each word must
match somewhere in the title or artists; matching ignores case and accents.
Matches appear as playlist pages load, with a count of loaded tracks. Use up/down
and Enter to play a match without clearing the filter. While filtering, letters
such as `n`, `p`, and `e` are query text. Press Ctrl+R to retry a failed load.
Press Esc to clear the filter and return to your original page and selection;
press Esc again to return to the playlist list. Pages stay cached for the current
TUI session. A search still loading or interrupted by an error is marked as
incomplete, rather than reporting that the whole playlist has no matches.

Press `y` from Player to open lyrics for the current track. When synchronized lyrics are available, the TUI follows and highlights the current line; use up/down to scroll manually and `f` to resume following. The Player playback shortcuts also work in Lyrics: Space to play/pause, `n`/`p` to change tracks, left/right to seek, `-`/`+` for volume, `s` for shuffle, `r` for repeat, and Ctrl+R to refresh playback. Press Enter to retry a lyrics loading error. Lyrics are loaded live from LRCLIB and are not stored persistently.

On Player and Lyrics, press `h` to like or unlike the current track. The
`♥ Liked` or `♡ Not liked` indicator updates after Spotify confirms the change.
The shortcut hint switches between `[h] Like` and `[h] Unlike` to show the action.
On Player, the indicator appears below playback progress, separate from the title.
One blank row separates the artist/album line from progress and saved status;
windows shorter than 16 rows keep the compact layout.
Saved status loads when the track changes; press Ctrl+R to refresh changes made
in another Spotify client. If the status lookup fails, press `h` to retry it.
The Liked library reloads on your next visit after a successful change.

All command-driven usage remains available. The `interactive` command requires an interactive stdin and stdout; outside a TTY it prints its command help instead of starting Ink.

Authenticate once through Spotify's browser authorization page:

```bash
spoti login
spoti status
```

If a later command finds the saved login expired, revoked, or missing permissions that a newer `spoti` needs, it asks in a terminal whether to log in now and then re-runs the command.

When something does not connect, run `spoti doctor`. It checks the client ID and where it comes from, the redirect URI, whether the callback port is free, the saved login and its permissions, whether Spotify accepts the account, and which devices are online. Each problem comes with the fix, and the command exits with status 1 when a check fails.

```bash
spoti doctor
```

Control playback. Quotes are optional for ordinary multi-word queries because `spoti` combines the remaining command arguments. Use quotes when a query contains shell-special characters such as `&`, `*`, `?`, or parentheses.

```bash
spoti now
spoti now --short
spoti now --watch
spoti open
spoti play
spoti play Numb
spoti play Fear of the Dark
spoti play Numb --first
spoti play Numb --watch
spoti play Numb --no-watch
spoti pause
spoti resume
spoti next
spoti previous
spoti volume
spoti volume 50
spoti volume +10
spoti volume -10
spoti shuffle
spoti shuffle on
spoti shuffle off
spoti repeat
spoti repeat off
spoti repeat track
spoti repeat context
spoti lyrics
spoti lyrics Numb Linkin Park
spoti lyrics Numb --first
```

Manage playback devices:

```bash
spoti launch # alias: spoti app
spoti device
spoti device 2
spoti device "My Computer"
spoti device "My Computer" --default
```

`spoti device` with no selector lists available Spotify Connect devices and prints how to switch to one. Pass a displayed one-based number, exact device name, or Spotify device ID to transfer playback. If no devices are listed, open Spotify on a device (or run `spoti launch` on this computer), then run `spoti device` again. `spoti launch` asks your operating system to open the locally installed Spotify app through its `spotify:` URI handler. It cannot wake Spotify on remote devices, but can make your current computer available to Spotify Connect before you run `spoti device` or `spoti interactive`.

Add `--default` to save the selected device as the fallback when no device is active. You can also manage it directly with `spoti config set defaultDevice "My Computer"` and `spoti config unset defaultDevice`. An already-active device always takes precedence over the saved default.

When playback reports no active device, `spoti play` and `spoti resume` retry the one active controllable device if Spotify reports one, or the only controllable device when exactly one is available. If several inactive devices are available, `spoti` asks you to select one explicitly.

Seek within the current track:

```bash
spoti seek 1:30
spoti seek +30
spoti seek -10
spoti restart # alias: spoti rst
```

View the queue or search for a track to add. When Spotify represents an otherwise empty queue by repeating only the current track, `spoti` reports the queue as empty instead of printing duplicate entries:

```bash
spoti queue
spoti queue "Faint"
spoti queue "Faint" --first
```

Press Escape or Ctrl+C to cancel a CLI selection prompt without pressing Enter.
An empty Enter answer also cancels the selection and leaves playback unchanged.

Search without starting playback:

```bash
spoti search "Breaking the Habit"
spoti search "Breaking the Habit" --limit 5
```

Search, inspect, and play Spotify contexts:

```bash
spoti album "Meteora"
spoti artist "Linkin Park"
spoti playlist list
spoti playlist 1
spoti playlist "Workout"
spoti playlist create "Road trip"
spoti playlist create "Release radar" --public
spoti playlist create "Dec 2026" --from top
spoti playlist create "On repeat" --from recent --limit 20
spoti playlist create "Favorites" --from liked --public
spoti playlist edit "Road trip" --name "Road trip 2026"
spoti playlist edit "Road trip" --description "Songs for the drive" --private
spoti playlist move "Road trip" 12 3
spoti playlist remove "Road trip" 12
spoti playlist undo
spoti playlist add
spoti playlist add 1
spoti playlist add "Workout" --search "Numb"
spoti playlist add "Workout" --search "Numb" --first
spoti playlist add "Workout" --first
spoti play track "Numb"
spoti play album "Meteora"
spoti play album "Meteora" --track 5
spoti play artist "Linkin Park"
spoti play playlist "Workout"
spoti play playlist 1
spoti play show "The Rest Is History"
spoti play podcast "The Rest Is History" --track 3
spoti play episode "Age of Extinction"
spoti play audiobook "The Alaskans"
spoti play audiobook "The Alaskans" --track 4
```

`spoti playlist create <name>` creates a private playlist by default; pass `--public` to create a public one. Add `--from top`, `--from recent`, or `--from liked` to fill it with your top tracks, your recently played tracks, or your newest liked tracks. It adds 50 tracks unless you pass `--limit` (1 to 100), and each song once. Spotify keeps only your last 50 played tracks, so `--from recent` adds at most 50. `--from top` uses the last 4 weeks; pass `--range medium` for about 6 months or `--range long` for about a year. Local files are skipped, and spoti creates nothing if the source has no tracks. `spoti playlist edit <playlist>` updates a playlist you own: provide `--name`, `--description`, `--public`, or `--private` (the visibility options cannot be combined). `spoti playlist move <playlist> <from> <to>` moves an item between one-based positions in a playlist you own; quote playlist names containing spaces. `spoti playlist remove <playlist> <position>` removes the track at a one-based position from a playlist you own after a confirmation prompt; pass `--yes` to skip it (required without a terminal). Spotify removes every copy of that track from the playlist. `spoti playlist undo` puts the last removed track back at its old position, or at the end if the playlist has shrunk; it remembers one removal at a time, and the TUI shares it. Undo restores one copy, so a track that appeared more than once in the playlist comes back once. The TUI offers the same operation from Library: open a playlist, select a track, press `e`, then `m`, and enter its destination position, or press `e`, then `r`, to remove it. `spoti playlist add` adds the currently playing track to an existing playlist. Pass `--search <query>` to select a searched track instead; `--first` chooses the first track and matching playlist without prompting. In an interactive terminal, omit the playlist to browse lazily loaded pages; otherwise pass a displayed number or playlist name. The TUI offers the same flow with `a` from Player or for a selected track in Search. These features require Spotify playlist-modification scopes. If your saved credentials lack those permissions, run `spoti login` again when prompted.

User playlists preserve Spotify’s order so their global displayed numbers remain stable across pages. A displayed number can be reused with `spoti playlist <number>` or `spoti play playlist <number>`, including numbers beyond the first page.

In an interactive terminal, `spoti album` can play the entire album or a selected track after showing its details. `spoti artist` can play the artist context or let you browse the artist’s albums lazily, with each fetched page ordered from newest to oldest by release date. From an album selected through an artist, choose **Back to albums** to reuse that list and select another release; pressing Enter in the album browser returns to the artist actions. `spoti playlist` can start the selected playlist or browse its tracks across all available pages and play one directly. Non-interactive runs remain display-only and never start playback implicitly.

`spoti play` without a query resumes playback, or reports that playback is
already running. Watch flags and the saved watch preference apply to this form
too.

`spoti play <query>` remains shorthand for track playback. The words `track`, `album`, `artist`, `playlist`, `show`, `podcast` (another word for `show`), `episode`, and `audiobook` are treated as explicit types when followed by another argument. For a track query that starts with one of those reserved words, use `spoti play track <query>` (or quote the complete query as one shell argument). Context commands support `--first` to skip interactive selection. For an album or playlist, `--track <number>` starts at that track, counting from 1, and playback continues through the rest of it. For `show`, `episode`, and `audiobook`, see [Podcasts and audiobooks](#podcasts-and-audiobooks).

Manage and inspect your Spotify library:

```bash
spoti library tracks
spoti library tracks --limit 10
spoti like
spoti unlike
spoti library albums
spoti library artists
spoti podcast "The Rest Is History"
spoti library podcasts
spoti library episodes
spoti audiobook "The Alaskans"
spoti library audiobooks
spoti save album "Meteora"
spoti unsave album Meteora --first
spoti save podcast "The Rest Is History" --first
spoti save audiobook "The Alaskans" --first
spoti follow artist "Linkin Park"
spoti follow playlist "Deep Focus" --first
spoti unfollow artist "Linkin Park"
spoti unfollow playlist Focus
spoti library recent
spoti library recent --limit 10
spoti top tracks
spoti top artists --range short
```

`spoti like` and `spoti unlike` operate on the currently playing track. While a podcast or audiobook plays, they work as described in [Podcasts and audiobooks](#podcasts-and-audiobooks). Advertisements, local files, and unavailable items are ignored safely. `spoti library albums` and `spoti library artists` browse your saved albums and the artists you follow, and selecting one plays it. For `spoti podcast`, `spoti library podcasts`, `spoti library episodes`, `spoti audiobook`, and `spoti library audiobooks`, see [Podcasts and audiobooks](#podcasts-and-audiobooks). `spoti save album <query>` and `spoti unsave album <query>` change your saved albums. `spoti follow artist|playlist <query>` and `spoti unfollow artist|playlist <query>` follow or unfollow an artist or playlist; follow searches Spotify, while `unfollow playlist` takes a displayed number from `spoti playlist list` or a name among your own playlists. Pass `--first` to skip the choice among search results. `spoti unfollow playlist` refuses playlists you own, because Spotify deletes a playlist when its owner unfollows it. Following and unfollowing need Spotify's follow scopes. If your saved credentials lack them, run `spoti login` again when prompted. `spoti top tracks|artists` browses Spotify's affinity rankings, which estimate your top items over a time window rather than report exact play counts. Use `--range short|medium|long` (default `medium`): short covers about 4 weeks, medium about 6 months, and long about 1 year. The CLI page title shows the selected range. Artist albums, podcast episodes, `spoti playlist list`, `spoti library tracks`, `spoti library albums`, `spoti library artists`, `spoti library podcasts`, `spoti library episodes`, `spoti library audiobooks`, audiobook chapters, `spoti library recent`, and `spoti top` use paginated browsers: enter a displayed number to select it, `n` for the next page, `p` for the previous page, or press Enter to go back or leave playback unchanged. Pages are requested only when needed, and previously visited pages are cached for the duration of the command. Short Spotify rate limits are retried automatically with bounded backoff; when `Retry-After` exceeds five seconds, `spoti` exits immediately with a human-readable retry time instead of holding the terminal on a spinner. For collection commands, `--limit` controls the page size from 1 to 50; artist album pages use Spotify’s maximum of 10. Non-interactive runs display only the first page and never start playback implicitly.

Check for updates or install the latest npm release:

```bash
spoti update --check
spoti update
spoti changelog
```

`spoti now --short` prints a single line such as `▶ Linkin Park — Numb` and exits, making it suitable for prompts and status bars. `spoti open` opens the current track's Spotify page in the system browser or registered Spotify handler.

`spoti update` asks for confirmation before installing the exact version returned by the update check. Press Enter to confirm, or Escape or Ctrl+C to cancel. It never installs an update silently. Normal commands use a cached update result and refresh it in a detached process at most once every 24 hours, so npm availability does not delay or break Spotify controls.

`spoti changelog` (alias `spoti whats-new`) shows the release notes for every version since the one you used before, read from the `CHANGELOG.md` that ships with the package, so it works offline. Pass a version, such as `spoti changelog 1.13.0`, to see one release. The first time a newer version runs in a terminal, `spoti` prints a one-line hint to stderr pointing to `spoti changelog`, whether you updated with `spoti update` or with npm directly.

Remove local credentials:

```bash
spoti logout
```

When attached to an interactive terminal, `spoti play <query>` asks you to select a result. In non-interactive usage it chooses the first result automatically; `--first` makes that behavior explicit.

Watch mode continuously refreshes the current track and progress until `Ctrl+C` is pressed. `--watch` enables it for one command, while `--no-watch` overrides a saved preference. Run `spoti volume`, `spoti shuffle`, or `spoti repeat` without a value to inspect the current state. Pass a volume value or use `spoti shuffle on|off` or `spoti repeat off|track|context` to change it.


### Podcasts and audiobooks

spoti plays, browses, and saves podcasts and audiobooks from the CLI and the TUI. Episodes and chapters start where you stopped listening.

#### Play a podcast, an episode, or an audiobook

```bash
spoti play show "Flow Podcast"                 # the newest episode
spoti play show "Flow Podcast" --track 3       # the third-newest episode
spoti play podcast "Flow Podcast"              # podcast is another word for show
spoti play episode "José Kobori"               # a searched episode
spoti play audiobook "The Alaskans"            # continue the book
spoti play audiobook "The Alaskans" --track 4  # chapter 4
```

- `--track <number>` counts items the way `spoti podcast` and `spoti audiobook` list them. Episodes are newest first. Chapters are in book order.
- Spotify lists some unavailable episodes as empty entries. spoti skips them, so a number in spoti can differ from a position in the Spotify app.
- An episode or a chapter starts at the position where you stopped. A finished one starts at the beginning.
- Without `--track`, `spoti play audiobook` continues the book. It picks the furthest chapter that you started after the last chapter you finished. If there is none, it picks the chapter after the last finished one. A new book or a finished book starts at its first chapter.
- An episode that you pick from a podcast plays inside that podcast, so the next episodes follow it. An episode from `spoti play episode` plays alone, because Spotify search does not say which podcast it belongs to.

#### Browse and choose

```bash
spoti podcast "Flow Podcast"    # list its episodes, then play one
spoti library podcasts          # your saved podcasts, then their episodes
spoti library episodes          # the episodes saved to Your Episodes
spoti audiobook "The Alaskans"  # list its chapters, then play one
spoti library audiobooks        # your saved audiobooks, then their chapters
```

Each list shows the length and how far you listened: `stopped at 10:00` or `played`. Episode lists also show the release date. Podcast lists mark video podcasts with `video`, as in `Flow Podcast · video · 1516 episodes`.

Enter a displayed number to play it, `n` or `p` to change page, or press Enter to leave playback unchanged. Pass `--first` to `spoti podcast` or `spoti audiobook` to use the first search result. Without a terminal, these commands print the first page and do not start playback.

#### Save podcasts, episodes, and audiobooks

```bash
spoti save podcast "Flow Podcast" --first
spoti unsave podcast "Flow Podcast" --first
spoti save audiobook "The Alaskans" --first
spoti unsave audiobook "The Alaskans" --first
spoti like     # while an episode plays: save the episode
spoti unlike   # while an episode plays: remove the episode
```

Spotify cannot save one chapter of an audiobook. While a chapter plays, `spoti like` and `spoti unlike` save or remove the whole audiobook.

#### Use podcasts and audiobooks in the TUI

- **Library** has the **Podcasts**, **Episodes**, and **Audiobooks** categories after **Top artists**. From **Playlists**, press left to reach them. Press Enter on a podcast or an audiobook to open its episodes or chapters. Press Enter on an episode or a chapter to play it. Press Esc to go back.
- **Search** has the **Podcasts**, **Episodes**, and **Audiobooks** categories. Press Enter on a podcast or an audiobook to open its episodes or chapters. Press Esc to return to the same results.
- **Player** and **Lyrics** show the episode and its podcast, or the chapter and its audiobook. Press `h` to save or remove the episode. For a chapter, `h` saves or removes the audiobook.
- If no Spotify device is active when you start playback, the TUI opens **Devices**. Choose a device, and the TUI starts playback there.

#### Commands that work while a podcast or an audiobook plays

These commands work as they do for songs: `spoti now`, `spoti now --watch`, `spoti pause`, `spoti resume`, `spoti seek`, `spoti volume`, `spoti shuffle`, and `spoti next`.

Some commands do not apply to podcasts and audiobooks:

- `spoti lyrics` reports that podcasts and audiobooks have no lyrics.
- `spoti playlist add`, and `a` on **Player**, add only songs to playlists.
- Spotify does not repeat one episode or a whole podcast. `spoti repeat track` and `spoti repeat context` explain this.
- Spotify does not go back from the first episode of a podcast or from an episode that plays alone. `spoti previous` explains this.

#### Video podcasts on the Spotify desktop app

Many podcasts are video podcasts, such as Flow Podcast and NerdCast. spoti starts them like any other episode. One rule of the Spotify desktop app can stop them.

After you open the Spotify desktop app, the app does not start video for other apps until you play something in the app yourself. Before that, Spotify accepts the request from spoti and reports the episode as playing, but the episode stays at 0:00. The rule does not affect songs, audio-only podcasts, or audiobooks. The Spotify Web API has no setting that changes the rule, and it has no audio-only option.

spoti handles the rule in two ways:

- Podcast lists mark video podcasts with `video`.
- About 4 seconds after spoti starts an episode that can be video, it checks that the episode moved. If the episode did not move, spoti does not report it as playing. It shows a message that starts with "Spotify on `<device>` did not start this video podcast."

To fix it, play any song or podcast in the Spotify app. After that, spoti can start and switch video podcasts until you close the app.

Spotify does not document this rule. It was seen on the Spotify desktop app for Windows and for macOS in December 2026. Phones and smart speakers were not tested.

#### Troubleshoot podcasts and audiobooks

| What you see | Cause | What to do |
|---|---|---|
| "spoti needs new Spotify permissions" | Since 1.18.0, spoti reads your listening positions. | Run `spoti login` once. |
| "Spotify on `<device>` did not start this video podcast" | The Spotify desktop app has not played anything since it opened. | Play any song or podcast in the Spotify app. Then run the command again. |
| A video podcast stays at 0:00 in the Spotify app | The same rule as in the previous row. | Play any song or podcast in the Spotify app. Then start the episode again. |
| "No audiobooks found" | Spotify sells audiobooks only in some countries. | Audiobooks appear only when Spotify sells them in your account's country. |
| "No active Spotify device found" or "Multiple Spotify devices are available" | No device is playing Spotify. | Run `spoti device`, then `spoti device <number>`. In the TUI, choose a device on **Devices**. |
| "Spotify does not allow this repeat mode" | Spotify does not repeat podcast episodes. | Run `spoti repeat off`. |
| A number in `spoti podcast` differs from the Spotify app | spoti skips episodes that Spotify lists as unavailable. | Use the numbers that spoti shows. `--track` uses the same numbers. |

### Command aliases

Common aliases include:

```text
i     interactive  p     play       pa    pause
ly    lyrics       r     resume       np    now        q     queue      s     search
vol   volume       sk    seek        rst  restart     alb   album
art   artist       dev   device     app   launch
pl    playlist     rep   repeat      n     next
prev  previous     tt    top tracks  ta    top artists
pod   podcast
```

`devices` and `devs` also remain aliases for `device`.

### Commands renamed in 1.20.0

spoti 1.20.0 groups the playlist and library commands under `spoti playlist` and `spoti library`. Run either one alone to list its commands. The old names still work, but `--help` and shell completions no longer show them. The first time you run an old name, spoti prints its new name to stderr.

| Before 1.20.0 | Now |
| --- | --- |
| `spoti playlists`, `spoti pls` | `spoti playlist list` |
| `spoti playlist-create` | `spoti playlist create` |
| `spoti playlist-edit` | `spoti playlist edit` |
| `spoti playlist-move` | `spoti playlist move` |
| `spoti playlist-remove` | `spoti playlist remove` |
| `spoti undo` | `spoti playlist undo` |
| `spoti add` | `spoti playlist add` |
| `spoti liked` | `spoti library tracks` |
| `spoti albums` | `spoti library albums` |
| `spoti following` | `spoti library artists` |
| `spoti podcasts` | `spoti library podcasts` |
| `spoti episodes` | `spoti library episodes` |
| `spoti audiobooks` | `spoti library audiobooks` |
| `spoti recent`, `spoti rec` | `spoti library recent` |

`spoti playlist <name>` still shows a playlist, as `spoti playlist show <name>` does. To show a playlist whose name starts with one of the playlist commands, such as "list" or "create", use `spoti playlist show`.

### Shell completions

Generate a static completion script without invoking Spotify or making network requests:

```bash
spoti completion bash
spoti completion zsh
spoti completion fish
```

For the current shell session:

```bash
source <(spoti completion bash) # Bash
source <(spoti completion zsh)  # Zsh
spoti completion fish | source  # Fish
```

Interactive network operations display a spinner on stderr. Indicators remain disabled outside a TTY.

### Terminal formatting

Interactive terminals use restrained styling for names, metadata, headings, and playback progress. Redirected output remains plain text. Set the standard `NO_COLOR` environment variable to disable decorative styling:

```bash
NO_COLOR=1 spoti now
```

PowerShell:

```powershell
$env:NO_COLOR = "1"
spoti now
```

Spotify-provided names and descriptions are normalized to safe single-line terminal text before display.

### Lyrics and LRCLIB

Spotify's Web API does not provide lyrics. `spoti lyrics` and the TUI Lyrics screen therefore query the community-operated [LRCLIB](https://lrclib.net) service using the selected track's title, artists, album, and duration. This metadata is sent to LRCLIB only when lyrics are requested. `spoti` identifies itself through the required `User-Agent` and performs bounded retries for short `429` and `503` responses. Lyrics and missing-result lookups are cached in memory for the running process, with up to 50 entries; they are never written to disk.

Lyrics are displayed for personal, immediate use with visible LRCLIB attribution. LRCLIB's software license does not grant redistribution rights to copyrighted song lyrics; do not treat displayed lyrics as freely licensed content. Availability and synchronization depend on LRCLIB's community data, and some tracks may be missing, instrumental, or incorrectly matched.

## Configuration

View all settings:

```bash
spoti config
```

Read, update, or reset settings:

```bash
spoti config get spotifyClientId
spoti config set spotifyClientId "your-client-id"
spoti config get watchAfterPlay
spoti config set watchAfterPlay true
spoti config set refreshIntervalMs 2000
spoti config unset spotifyClientId
spoti config path
spoti config reset
```

Available settings:

| Setting | Default | Description |
| --- | ---: | --- |
| `spotifyClientId` | `null` | Public Spotify application client ID saved by `spoti setup`. |
| `defaultDevice` | `null` | Exact Spotify Connect device name or ID used when no device is active. |
| `watchAfterPlay` | `false` | Keep `spoti play` open in watch mode after playback starts. |
| `refreshIntervalMs` | `1000` | Watch refresh interval from `1000` to `30000` milliseconds. |

Command flags take precedence over saved configuration. Application preferences are stored in `$XDG_CONFIG_HOME/spoti/config.json`, or `~/.config/spoti/config.json` when `XDG_CONFIG_HOME` is not set. This path convention is currently used on Linux, macOS, and Windows; run `spoti config path` to print the exact path for the current system.

## Credentials

Credentials are stored locally in:

```text
$XDG_CONFIG_HOME/spoti/credentials.json
```

or, when `XDG_CONFIG_HOME` is not set:

```text
~/.config/spoti/credentials.json
```

On POSIX systems, the credentials file is created with user-only permissions (`0600`). Access tokens refresh automatically using the environment client ID when present, otherwise the client ID saved by `spoti setup`. New installs request the minimum scopes for supported features; when a feature adds a new scope, existing installations are asked to run `spoti login` again to authorize it. Top tracks and artists require Spotify's `user-top-read` scope. Following artists and playlists requires `user-follow-read` and `user-follow-modify`. Never provide or store a Spotify client secret in `spoti`.

## Spotify API policy

`spoti` uses Spotify data only for immediate command output and playback control. It does not persist Spotify catalog content, use Spotify data for machine-learning training, or download audio. Spotify content and links remain attributed to Spotify.

Endpoint work must be checked against Spotify's [official OpenAPI specification](https://developer.spotify.com/reference/web-api/open-api-schema.yaml) and [Developer Terms](https://developer.spotify.com/terms).

### Spotify quota and rate limits

Spotify can return HTTP `429` for two related situations:

- a normal short-term rate limit, which can usually be retried after the response's `Retry-After` delay
- development quota exhaustion, reported by Spotify as `QUOTA_EXCEEDED`, which may have a much longer delay

`spoti` automatically retries only bounded waits of five seconds or less. Longer waits exit immediately and show when to try again. Development quota cannot be manually cleared from `spoti`.

Spotify development mode currently supports a small allowlist of users and requires the app owner to have Premium. Quota may be shared by development-mode applications owned by the same Spotify developer account, so creating another application under that account is not a reliable way to obtain fresh quota. Extended quota access is subject to Spotify's eligibility and application requirements.

Each user should create their own Spotify developer application and save its public client ID:

```bash
spoti setup
spoti login
```

This avoids putting all public `spoti` users on one developer application's quota. A client ID is public configuration; never provide a client secret to `spoti`.

See Spotify's official documentation for current details:

- [Rate limits](https://developer.spotify.com/documentation/web-api/concepts/rate-limits)
- [Quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes)

## Development

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Releases

GitHub Releases are created automatically when a version tag is pushed. Maintainers release in this order so npm publication and the GitHub Release cannot drift:

```text
1. Update package.json, package-lock.json, and CHANGELOG.md.
2. Run npm run verify and npm run smoke:package.
3. Commit, push main, and wait for cross-platform CI.
4. Run npm publish --access public and verify the registry version.
5. Create and push the matching vX.Y.Z tag.
6. Verify the GitHub Release workflow and attached checksums.
```

The tag must exactly match the package version. Never push a release tag before npm publication succeeds: the release workflow fails when the tagged version is not on npm, and you can re-run it after publishing. The release workflow independently verifies the project, installs the packed artifact, and attaches the npm tarball and a `SHA256SUMS` file. The release notes are the version's section of `CHANGELOG.md`, followed by a link that compares the tag with the previous version. The release fails when that section is missing or empty. Run `node scripts/release-notes.mjs vX.Y.Z` to preview the notes before you push the tag.

## Current scope

spoti provides a command-driven CLI and an interactive TUI for Spotify Connect
controls, search, paginated library browsing, podcasts and audiobooks, saving albums, podcasts, and audiobooks, following artists and playlists, Top rankings, playlist creation
and editing, track insertion and reordering, and LRCLIB lyrics. It also includes
local Spotify launch, album artwork in supported terminals, PKCE authentication,
quota-aware requests, update checks, shell completions, a configurable default
device, and compact status output. Cross-platform CI checks both the source and
packed installation. See [CHANGELOG.md](CHANGELOG.md) for release history.
