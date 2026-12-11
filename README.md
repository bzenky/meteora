# meteora

A local-first command-line client for controlling Spotify through Spotify Connect.

[Website](https://meteora.bzenky.dev/) · [npm](https://www.npmjs.com/package/@bzenky/meteora) · [Releases](https://github.com/bzenky/meteora/releases)

> **Goodbye for now.** Meteora (formerly spoti) is resting. Spotify's updated Developer Terms, in effect from January 7, 2027, took away lyrics and the old name, so 2.0.1 is the last release for now. It still works, and issues stay open to read, but no new features are planned. Thank you for every play, search, and bug report. Maybe one day we come back to it.

> `meteora` is an independent project and is not affiliated with, endorsed by, or sponsored by Spotify AB.

`meteora` controls playback on an existing Spotify client or Connect device; it does not stream audio itself.

## Requirements

- Node.js 22 or newer
- A Spotify developer application and client ID
- Spotify Premium: Spotify requires the owner of a Personal tier app to have Premium, and each `meteora` user owns their app
- A Spotify client or Connect device available for playback

## Spotify application setup

Create an application in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and register this exact redirect URI:

```text
http://127.0.0.1:43821/callback
```

After installing `meteora`, run the guided setup:

```bash
meteora setup
```

It shows the dashboard link and the exact redirect URI to register, offers to open the dashboard, and checks that the pasted value is a 32-character client ID. It then logs you in and lists the Spotify devices that are online. Running `meteora login` before setup starts the same guide.

The login prints the Spotify authorization URL, so you can open it manually when no browser opens, for example in WSL. Over SSH, forward the callback port first so your local browser can reach `meteora`:

```bash
ssh -L 43821:127.0.0.1:43821 <host>
```

If Spotify shows `INVALID_CLIENT: Invalid redirect URI`, the redirect URI registered in your app does not match the one `meteora` printed.

To save the client ID without the guide or login, for example in a script, pass it directly and log in separately:

```bash
meteora setup <client-id>
meteora login
```

When developing from source, use:

```bash
npm run dev -- setup
npm run dev -- login
```

Press Escape to cancel the client ID prompt without saving the entered text.

The setup command stores the public client ID in your local `meteora` configuration. For temporary sessions, CI, or an explicit override, you can still use:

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

The redirect URI must use HTTPS except for local development, where an explicit `http://127.0.0.1` URI is allowed. Do not use `localhost` or wildcard redirect URIs. No client secret is needed or accepted by `meteora`; authentication uses Authorization Code with PKCE.

## Installation

Install the latest published release from npm:

```bash
npm install --global @bzenky/meteora
meteora --help
```

## Install for development

```bash
npm install
npm run build
npm link
```

Then verify the executable:

```bash
meteora --help
```

You can also run commands without linking:

```bash
npm run dev -- --help
npm run dev -- status
```

## Usage

Run `meteora` with no command, or use `meteora --help`, to see the complete command overview:

```bash
meteora
meteora --help
```

Open the full interactive TUI explicitly:

```bash
meteora interactive
# alias: meteora i
```

The TUI opens on current playback, updates progress locally every second, and
refreshes Spotify state every ten seconds while Player is active.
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
?       Help

Space   play or pause (Player)
n       next track (Player)
p       previous track (Player)
← / →   seek backward or forward 10 seconds (Player)
0       restart the current track (Player)
- / +   lower or raise volume by 5% (Player)
s       toggle shuffle (Player)
r       cycle repeat off, track, and context (Player)
h       like or unlike the current track (Player); like, save, or follow the selected item (Library and Search)
a       add the current track to a playlist (Player)
Ctrl+R  refresh now (Player)

Esc     back one level, or exit from Player
x       exit from Player or Help
Ctrl+X  exit from Search, Queue, Devices, Library, or the playlist picker
Ctrl+C  exit from any screen
```

On Search, type a query and press Enter. Use up/down to select a result, then Enter to play it. For a selected track, press `a` to choose a playlist and add the track without starting playback. Press `h` on any result to like a track, save an album, or follow an artist or playlist, and press it again to undo that. Once results are showing, `h` acts on the selected result instead of typing; edit the query first to type an `h`. Tab or left/right switches between tracks, albums, artists, playlists, podcasts, episodes, and audiobooks. Enter on a podcast or audiobook opens its episodes or chapters, as in Library, so you can choose one; Esc returns to the same results. `h` saves a podcast, episode, or audiobook. Search results are cached for the active TUI session, stale requests are cancelled when the query changes, and leaving Search cancels an in-flight search or playback request.

Queue displays the current item and Spotify's upcoming items. Press `a` to search for a track, use up/down to select it, and press Enter to add it. Press `r` to refresh. Spotify does not expose arbitrary queue removal or position jumping, so the TUI does not offer those actions.

Devices lists all Spotify Connect devices with active status, type, volume, and the saved default. The active device is selected automatically. Use up/down and Enter to transfer playback; pressing Enter on the active device is a safe no-op. Press `s` to set or clear the selected default device, `i` to show or hide device IDs when names are duplicated, and `r` to refresh. Restricted devices or entries without a usable ID remain visible with an explanation but cannot be selected for transfer.

On Devices, press `o` to open the local Spotify app without leaving the TUI.

When you play something from Search, Library, or Player and no Spotify device is active, the TUI opens Devices and says what is waiting. Press Enter on a device to move playback there and start it; you return to Player. Press `o` first to open Spotify on this computer, or Esc to go back without playing.
meteora refreshes the device list after requesting the launch. If your device has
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

On Player, press `h` to like or unlike the current track. The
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
meteora login
meteora status
```

If a later command finds the saved login expired, revoked, or missing permissions that a newer `meteora` needs, it asks in a terminal whether to log in now and then re-runs the command.

When something does not connect, run `meteora doctor`. It checks the client ID and where it comes from, the redirect URI, whether the callback port is free, the saved login and its permissions, whether Spotify accepts the account, and which devices are online. Each problem comes with the fix, and the command exits with status 1 when a check fails.

```bash
meteora doctor
```

Control playback. Quotes are optional for ordinary multi-word queries because `meteora` combines the remaining command arguments. Use quotes when a query contains shell-special characters such as `&`, `*`, `?`, or parentheses.

```bash
meteora now
meteora now --short
meteora now --watch
meteora open
meteora play
meteora play Numb
meteora play Fear of the Dark
meteora play Numb --first
meteora play Numb --watch
meteora play Numb --no-watch
meteora pause
meteora resume
meteora next
meteora previous
meteora volume
meteora volume 50
meteora volume +10
meteora volume -10
meteora shuffle
meteora shuffle on
meteora shuffle off
meteora repeat
meteora repeat off
meteora repeat track
meteora repeat context
```

Manage playback devices:

```bash
meteora launch # alias: meteora app
meteora device
meteora device 2
meteora device "My Computer"
meteora device "My Computer" --default
```

`meteora device` with no selector lists available Spotify Connect devices and prints how to switch to one. Pass a displayed one-based number, exact device name, or Spotify device ID to transfer playback. If no devices are listed, open Spotify on a device (or run `meteora launch` on this computer), then run `meteora device` again. `meteora launch` asks your operating system to open the locally installed Spotify app through its `spotify:` URI handler. It cannot wake Spotify on remote devices, but can make your current computer available to Spotify Connect before you run `meteora device` or `meteora interactive`.

Add `--default` to save the selected device as the fallback when no device is active. You can also manage it directly with `meteora config set defaultDevice "My Computer"` and `meteora config unset defaultDevice`. An already-active device always takes precedence over the saved default.

When playback reports no active device, `meteora play` and `meteora resume` retry the one active controllable device if Spotify reports one, or the only controllable device when exactly one is available. If several inactive devices are available, `meteora` asks you to select one explicitly.

Seek within the current track:

```bash
meteora seek 1:30
meteora seek +30
meteora seek -10
meteora restart # alias: meteora rst
```

View the queue or search for a track to add. When Spotify represents an otherwise empty queue by repeating only the current track, `meteora` reports the queue as empty instead of printing duplicate entries:

```bash
meteora queue
meteora queue "Faint"
meteora queue "Faint" --first
```

Press Escape or Ctrl+C to cancel a CLI selection prompt without pressing Enter.
An empty Enter answer also cancels the selection and leaves playback unchanged.

Search without starting playback:

```bash
meteora search "Breaking the Habit"
meteora search "Breaking the Habit" --limit 5
```

Search, inspect, and play Spotify contexts:

```bash
meteora album "Meteora"
meteora artist "Linkin Park"
meteora playlist list
meteora playlist 1
meteora playlist "Workout"
meteora playlist create "Road trip"
meteora playlist create "Release radar" --public
meteora playlist create "Dec 2026" --from top
meteora playlist create "On repeat" --from recent --limit 20
meteora playlist create "Favorites" --from liked --public
meteora playlist edit "Road trip" --name "Road trip 2026"
meteora playlist edit "Road trip" --description "Songs for the drive" --private
meteora playlist move "Road trip" 12 3
meteora playlist remove "Road trip" 12
meteora playlist undo
meteora playlist add
meteora playlist add 1
meteora playlist add "Workout" --search "Numb"
meteora playlist add "Workout" --search "Numb" --first
meteora playlist add "Workout" --first
meteora play track "Numb"
meteora play album "Meteora"
meteora play album "Meteora" --track 5
meteora play artist "Linkin Park"
meteora play playlist "Workout"
meteora play playlist 1
meteora play show "The Rest Is History"
meteora play podcast "The Rest Is History" --track 3
meteora play episode "Age of Extinction"
meteora play audiobook "The Alaskans"
meteora play audiobook "The Alaskans" --track 4
```

`meteora playlist create <name>` creates a private playlist by default; pass `--public` to create a public one. Add `--from top`, `--from recent`, or `--from liked` to fill it with your top tracks, your recently played tracks, or your newest liked tracks. It adds 50 tracks unless you pass `--limit` (1 to 100), and each song once. Spotify keeps only your last 50 played tracks, so `--from recent` adds at most 50. `--from top` uses the last 4 weeks; pass `--range medium` for about 6 months or `--range long` for about a year. Local files are skipped, and meteora creates nothing if the source has no tracks. `meteora playlist edit <playlist>` updates a playlist you own: provide `--name`, `--description`, `--public`, or `--private` (the visibility options cannot be combined). `meteora playlist move <playlist> <from> <to>` moves an item between one-based positions in a playlist you own; quote playlist names containing spaces. `meteora playlist remove <playlist> <position>` removes the track at a one-based position from a playlist you own after a confirmation prompt; pass `--yes` to skip it (required without a terminal). Spotify removes every copy of that track from the playlist. `meteora playlist undo` puts the last removed track back at its old position, or at the end if the playlist has shrunk; it remembers one removal at a time, and the TUI shares it. Undo restores one copy, so a track that appeared more than once in the playlist comes back once. The TUI offers the same operation from Library: open a playlist, select a track, press `e`, then `m`, and enter its destination position, or press `e`, then `r`, to remove it. `meteora playlist add` adds the currently playing track to an existing playlist. Pass `--search <query>` to select a searched track instead; `--first` chooses the first track and matching playlist without prompting. In an interactive terminal, omit the playlist to browse lazily loaded pages; otherwise pass a displayed number or playlist name. The TUI offers the same flow with `a` from Player or for a selected track in Search. These features require Spotify playlist-modification scopes. If your saved credentials lack those permissions, run `meteora login` again when prompted.

User playlists preserve Spotify’s order so their global displayed numbers remain stable across pages. A displayed number can be reused with `meteora playlist <number>` or `meteora play playlist <number>`, including numbers beyond the first page.

In an interactive terminal, `meteora album` can play the entire album or a selected track after showing its details. `meteora artist` can play the artist context or let you browse the artist’s albums lazily, with each fetched page ordered from newest to oldest by release date. From an album selected through an artist, choose **Back to albums** to reuse that list and select another release; pressing Enter in the album browser returns to the artist actions. `meteora playlist` can start the selected playlist or browse its tracks across all available pages and play one directly. Non-interactive runs remain display-only and never start playback implicitly.

`meteora play` without a query resumes playback, or reports that playback is
already running. Watch flags and the saved watch preference apply to this form
too.

`meteora play <query>` remains shorthand for track playback. The words `track`, `album`, `artist`, `playlist`, `show`, `podcast` (another word for `show`), `episode`, and `audiobook` are treated as explicit types when followed by another argument. For a track query that starts with one of those reserved words, use `meteora play track <query>` (or quote the complete query as one shell argument). Context commands support `--first` to skip interactive selection. For an album or playlist, `--track <number>` starts at that track, counting from 1, and playback continues through the rest of it. For `show`, `episode`, and `audiobook`, see [Podcasts and audiobooks](#podcasts-and-audiobooks).

Manage and inspect your Spotify library:

```bash
meteora library tracks
meteora library tracks --limit 10
meteora like
meteora unlike
meteora library albums
meteora library artists
meteora podcast "The Rest Is History"
meteora library podcasts
meteora library episodes
meteora audiobook "The Alaskans"
meteora library audiobooks
meteora save album "Meteora"
meteora unsave album Meteora --first
meteora save podcast "The Rest Is History" --first
meteora save audiobook "The Alaskans" --first
meteora follow artist "Linkin Park"
meteora follow playlist "Deep Focus" --first
meteora unfollow artist "Linkin Park"
meteora unfollow playlist Focus
meteora library recent
meteora library recent --limit 10
meteora top tracks
meteora top artists --range short
```

`meteora like` and `meteora unlike` operate on the currently playing track. While a podcast or audiobook plays, they work as described in [Podcasts and audiobooks](#podcasts-and-audiobooks). Advertisements, local files, and unavailable items are ignored safely. `meteora library albums` and `meteora library artists` browse your saved albums and the artists you follow, and selecting one plays it. For `meteora podcast`, `meteora library podcasts`, `meteora library episodes`, `meteora audiobook`, and `meteora library audiobooks`, see [Podcasts and audiobooks](#podcasts-and-audiobooks). `meteora save album <query>` and `meteora unsave album <query>` change your saved albums. `meteora follow artist|playlist <query>` and `meteora unfollow artist|playlist <query>` follow or unfollow an artist or playlist; follow searches Spotify, while `unfollow playlist` takes a displayed number from `meteora playlist list` or a name among your own playlists. Pass `--first` to skip the choice among search results. `meteora unfollow playlist` refuses playlists you own, because Spotify deletes a playlist when its owner unfollows it. Following and unfollowing need Spotify's follow scopes. If your saved credentials lack them, run `meteora login` again when prompted. `meteora top tracks|artists` browses Spotify's affinity rankings, which estimate your top items over a time window rather than report exact play counts. Use `--range short|medium|long` (default `medium`): short covers about 4 weeks, medium about 6 months, and long about 1 year. The CLI page title shows the selected range. Artist albums, podcast episodes, `meteora playlist list`, `meteora library tracks`, `meteora library albums`, `meteora library artists`, `meteora library podcasts`, `meteora library episodes`, `meteora library audiobooks`, audiobook chapters, `meteora library recent`, and `meteora top` use paginated browsers: enter a displayed number to select it, `n` for the next page, `p` for the previous page, or press Enter to go back or leave playback unchanged. Pages are requested only when needed, and previously visited pages are cached for the duration of the command. Short Spotify rate limits are retried automatically with bounded backoff; when `Retry-After` exceeds five seconds, `meteora` exits immediately with a human-readable retry time instead of holding the terminal on a spinner. For collection commands, `--limit` controls the page size from 1 to 50; artist album pages use Spotify’s maximum of 10. Non-interactive runs display only the first page and never start playback implicitly.

Check for updates or install the latest npm release:

```bash
meteora update --check
meteora update
meteora changelog
```

`meteora now --short` prints a single line such as `▶ Linkin Park — Numb` and exits, making it suitable for prompts and status bars. `meteora open` opens the current track's Spotify page in the system browser or registered Spotify handler.

`meteora update` asks for confirmation before installing the exact version returned by the update check. Press Enter to confirm, or Escape or Ctrl+C to cancel. It never installs an update silently. Normal commands use a cached update result and refresh it in a detached process at most once every 24 hours, so npm availability does not delay or break Spotify controls.

`meteora changelog` (alias `meteora whats-new`) shows the release notes for every version since the one you used before, read from the `CHANGELOG.md` that ships with the package, so it works offline. Pass a version, such as `meteora changelog 1.13.0`, to see one release. The first time a newer version runs in a terminal, `meteora` prints a one-line hint to stderr pointing to `meteora changelog`, whether you updated with `meteora update` or with npm directly.

Remove local credentials:

```bash
meteora logout
```

When attached to an interactive terminal, `meteora play <query>` asks you to select a result. In non-interactive usage it chooses the first result automatically; `--first` makes that behavior explicit.

Watch mode continuously refreshes the current track and progress until `Ctrl+C` is pressed. `--watch` enables it for one command, while `--no-watch` overrides a saved preference. Run `meteora volume`, `meteora shuffle`, or `meteora repeat` without a value to inspect the current state. Pass a volume value or use `meteora shuffle on|off` or `meteora repeat off|track|context` to change it.


### Podcasts and audiobooks

meteora plays, browses, and saves podcasts and audiobooks from the CLI and the TUI. Episodes and chapters start where you stopped listening.

#### Play a podcast, an episode, or an audiobook

```bash
meteora play show "Flow Podcast"                 # the newest episode
meteora play show "Flow Podcast" --track 3       # the third-newest episode
meteora play podcast "Flow Podcast"              # podcast is another word for show
meteora play episode "José Kobori"               # a searched episode
meteora play audiobook "The Alaskans"            # continue the book
meteora play audiobook "The Alaskans" --track 4  # chapter 4
```

- `--track <number>` counts items the way `meteora podcast` and `meteora audiobook` list them. Episodes are newest first. Chapters are in book order.
- Spotify lists some unavailable episodes as empty entries. meteora skips them, so a number in meteora can differ from a position in the Spotify app.
- An episode or a chapter starts at the position where you stopped. A finished one starts at the beginning.
- Without `--track`, `meteora play audiobook` continues the book. It picks the furthest chapter that you started after the last chapter you finished. If there is none, it picks the chapter after the last finished one. A new book or a finished book starts at its first chapter.
- An episode that you pick from a podcast plays inside that podcast, so the next episodes follow it. An episode from `meteora play episode` plays alone, because Spotify search does not say which podcast it belongs to.

#### Browse and choose

```bash
meteora podcast "Flow Podcast"    # list its episodes, then play one
meteora library podcasts          # your saved podcasts, then their episodes
meteora library episodes          # the episodes saved to Your Episodes
meteora audiobook "The Alaskans"  # list its chapters, then play one
meteora library audiobooks        # your saved audiobooks, then their chapters
```

Each list shows the length and how far you listened: `stopped at 10:00` or `played`. Episode lists also show the release date. Podcast lists mark video podcasts with `video`, as in `Flow Podcast · video · 1516 episodes`.

Enter a displayed number to play it, `n` or `p` to change page, or press Enter to leave playback unchanged. Pass `--first` to `meteora podcast` or `meteora audiobook` to use the first search result. Without a terminal, these commands print the first page and do not start playback.

#### Save podcasts, episodes, and audiobooks

```bash
meteora save podcast "Flow Podcast" --first
meteora unsave podcast "Flow Podcast" --first
meteora save audiobook "The Alaskans" --first
meteora unsave audiobook "The Alaskans" --first
meteora like     # while an episode plays: save the episode
meteora unlike   # while an episode plays: remove the episode
```

Spotify cannot save one chapter of an audiobook. While a chapter plays, `meteora like` and `meteora unlike` save or remove the whole audiobook.

#### Use podcasts and audiobooks in the TUI

- **Library** has the **Podcasts**, **Episodes**, and **Audiobooks** categories after **Top artists**. From **Playlists**, press left to reach them. Press Enter on a podcast or an audiobook to open its episodes or chapters. Press Enter on an episode or a chapter to play it. Press Esc to go back.
- **Search** has the **Podcasts**, **Episodes**, and **Audiobooks** categories. Press Enter on a podcast or an audiobook to open its episodes or chapters. Press Esc to return to the same results.
- **Player** shows the episode and its podcast, or the chapter and its audiobook. Press `h` to save or remove the episode. For a chapter, `h` saves or removes the audiobook.
- If no Spotify device is active when you start playback, the TUI opens **Devices**. Choose a device, and the TUI starts playback there.

#### Commands that work while a podcast or an audiobook plays

These commands work as they do for songs: `meteora now`, `meteora now --watch`, `meteora pause`, `meteora resume`, `meteora seek`, `meteora volume`, `meteora shuffle`, and `meteora next`.

Some commands do not apply to podcasts and audiobooks:

- `meteora playlist add`, and `a` on **Player**, add only songs to playlists.
- Spotify does not repeat one episode or a whole podcast. `meteora repeat track` and `meteora repeat context` explain this.
- Spotify does not go back from the first episode of a podcast or from an episode that plays alone. `meteora previous` explains this.

#### Video podcasts on the Spotify desktop app

Many podcasts are video podcasts, such as Flow Podcast and NerdCast. meteora starts them like any other episode. One rule of the Spotify desktop app can stop them.

After you open the Spotify desktop app, the app does not start video for other apps until you play something in the app yourself. Before that, Spotify accepts the request from meteora and reports the episode as playing, but the episode stays at 0:00. The rule does not affect songs, audio-only podcasts, or audiobooks. The Spotify Web API has no setting that changes the rule, and it has no audio-only option.

meteora handles the rule in two ways:

- Podcast lists mark video podcasts with `video`.
- About 4 seconds after meteora starts an episode that can be video, it checks that the episode moved. If the episode did not move, meteora does not report it as playing. It shows a message that starts with "Spotify on `<device>` did not start this video podcast."

To fix it, play any song or podcast in the Spotify app. After that, meteora can start and switch video podcasts until you close the app.

Spotify does not document this rule. It was seen on the Spotify desktop app for Windows and for macOS in December 2026. Phones and smart speakers were not tested.

#### Troubleshoot podcasts and audiobooks

| What you see | Cause | What to do |
|---|---|---|
| "meteora needs new Spotify permissions" | Since 1.18.0, meteora reads your listening positions. | Run `meteora login` once. |
| "Spotify on `<device>` did not start this video podcast" | The Spotify desktop app has not played anything since it opened. | Play any song or podcast in the Spotify app. Then run the command again. |
| A video podcast stays at 0:00 in the Spotify app | The same rule as in the previous row. | Play any song or podcast in the Spotify app. Then start the episode again. |
| "No audiobooks found" | Spotify sells audiobooks only in some countries. | Audiobooks appear only when Spotify sells them in your account's country. |
| "No active Spotify device found" or "Multiple Spotify devices are available" | No device is playing Spotify. | Run `meteora device`, then `meteora device <number>`. In the TUI, choose a device on **Devices**. |
| "Spotify does not allow this repeat mode" | Spotify does not repeat podcast episodes. | Run `meteora repeat off`. |
| A number in `meteora podcast` differs from the Spotify app | meteora skips episodes that Spotify lists as unavailable. | Use the numbers that meteora shows. `--track` uses the same numbers. |

### Command aliases

Common aliases include:

```text
i     interactive  p     play       pa    pause
r     resume       np    now        q     queue
vol   volume       sk    seek        rst  restart     alb   album
art   artist       dev   device     app   launch
pl    playlist     rep   repeat      n     next
prev  previous     tt    top tracks  ta    top artists
pod   podcast      s     search
```

`devices` and `devs` also remain aliases for `device`.

### Commands renamed in 1.20.0

meteora 1.20.0 groups the playlist and library commands under `meteora playlist` and `meteora library`. Run either one alone to list its commands. The old names still work, but `--help` and shell completions no longer show them. The first time you run an old name, meteora prints its new name to stderr.

| Before 1.20.0 | Now |
| --- | --- |
| `meteora playlists`, `meteora pls` | `meteora playlist list` |
| `meteora playlist-create` | `meteora playlist create` |
| `meteora playlist-edit` | `meteora playlist edit` |
| `meteora playlist-move` | `meteora playlist move` |
| `meteora playlist-remove` | `meteora playlist remove` |
| `meteora undo` | `meteora playlist undo` |
| `meteora add` | `meteora playlist add` |
| `meteora liked` | `meteora library tracks` |
| `meteora albums` | `meteora library albums` |
| `meteora following` | `meteora library artists` |
| `meteora podcasts` | `meteora library podcasts` |
| `meteora episodes` | `meteora library episodes` |
| `meteora audiobooks` | `meteora library audiobooks` |
| `meteora recent`, `meteora rec` | `meteora library recent` |

`meteora playlist <name>` still shows a playlist, as `meteora playlist show <name>` does. To show a playlist whose name starts with one of the playlist commands, such as "list" or "create", use `meteora playlist show`.

### Shell completions

Generate a static completion script without invoking Spotify or making network requests:

```bash
meteora completion bash
meteora completion zsh
meteora completion fish
```

For the current shell session:

```bash
source <(meteora completion bash) # Bash
source <(meteora completion zsh)  # Zsh
meteora completion fish | source  # Fish
```

Interactive network operations display a spinner on stderr. Indicators remain disabled outside a TTY.

### Terminal formatting

Interactive terminals use restrained styling for names, metadata, headings, and playback progress. Redirected output remains plain text. Set the standard `NO_COLOR` environment variable to disable decorative styling:

```bash
NO_COLOR=1 meteora now
```

PowerShell:

```powershell
$env:NO_COLOR = "1"
meteora now
```

Spotify-provided names and descriptions are normalized to safe single-line terminal text before display.

## Configuration

View all settings:

```bash
meteora config
```

Read, update, or reset settings:

```bash
meteora config get spotifyClientId
meteora config set spotifyClientId "your-client-id"
meteora config get watchAfterPlay
meteora config set watchAfterPlay true
meteora config set refreshIntervalMs 2000
meteora config unset spotifyClientId
meteora config path
meteora config reset
```

Available settings:

| Setting | Default | Description |
| --- | ---: | --- |
| `spotifyClientId` | `null` | Public Spotify application client ID saved by `meteora setup`. |
| `defaultDevice` | `null` | Exact Spotify Connect device name or ID used when no device is active. |
| `watchAfterPlay` | `false` | Keep `meteora play` open in watch mode after playback starts. |
| `refreshIntervalMs` | `1000` | Watch refresh interval from `1000` to `30000` milliseconds. |

Command flags take precedence over saved configuration. Application preferences are stored in `$XDG_CONFIG_HOME/meteora/config.json`, or `~/.config/meteora/config.json` when `XDG_CONFIG_HOME` is not set. This path convention is currently used on Linux, macOS, and Windows; run `meteora config path` to print the exact path for the current system.

## Credentials

Credentials are stored locally in:

```text
$XDG_CONFIG_HOME/meteora/credentials.json
```

or, when `XDG_CONFIG_HOME` is not set:

```text
~/.config/meteora/credentials.json
```

On POSIX systems, the credentials file is created with user-only permissions (`0600`). Access tokens refresh automatically using the environment client ID when present, otherwise the client ID saved by `meteora setup`. New installs request the minimum scopes for supported features; when a feature adds a new scope, existing installations are asked to run `meteora login` again to authorize it. Top tracks and artists require Spotify's `user-top-read` scope. Following artists and playlists requires `user-follow-read` and `user-follow-modify`. Never provide or store a Spotify client secret in `meteora`.

## Spotify API policy

`meteora` uses Spotify data only for immediate command output and playback control. It does not keep Spotify catalog content, except the one playlist track you last removed, which `meteora playlist undo` needs and `meteora logout` deletes. It does not use Spotify data for machine-learning training or download audio. Spotify content and links remain attributed to Spotify.

Endpoint work must be checked against Spotify's [official OpenAPI specification](https://developer.spotify.com/reference/web-api/open-api-schema.yaml) and [Developer Terms](https://developer.spotify.com/terms).

### Spotify quota and rate limits

Spotify can return HTTP `429` for two related situations:

- a normal short-term rate limit, which can usually be retried after the response's `Retry-After` delay
- quota exhaustion, reported by Spotify as `QUOTA_EXCEEDED`, which may have a much longer delay

`meteora` automatically retries only bounded waits of five seconds or less. Longer waits exit immediately and show when to try again. Quota cannot be manually cleared from `meteora`.

New Spotify apps start on the Personal tier: the app owner plus up to five other Spotify users added in the app's User Management, and the owner needs Premium. Quota is shared across all Personal tier apps owned by the same Spotify developer account, so creating another application under that account does not give fresh quota. Spotify offers extended access only to registered businesses.

Each user should create their own Spotify developer application and save its public client ID:

```bash
meteora setup
meteora login
```

This avoids putting all public `meteora` users on one developer application's quota. A client ID is public configuration; never provide a client secret to `meteora`.

See Spotify's official documentation for current details:

- [Rate limits](https://developer.spotify.com/documentation/web-api/concepts/rate-limits)
- [Access tiers](https://developer.spotify.com/documentation/web-api/concepts/access-tiers)

## Privacy policy

This policy covers `meteora` and the people who use it through your Spotify developer application. If you add other users to your app, share this section with them before they log in.

- **What `meteora` stores.** It stores only these files, on your computer, in `~/.config/meteora/` (or `$XDG_CONFIG_HOME/meteora/`): your Spotify login tokens (`credentials.json`), your settings (`config.json`), the one playlist track you last removed so you can undo it (`last-removal.json`), and update-check and version notes that hold no Spotify data.
- **Where your data goes.** `meteora` sends requests only to Spotify, and to the npm registry to check for updates. It has no server, no account, no analytics, and no tracking. The author never receives your data.
- **What it reads from Spotify.** It reads only what a command needs: playback state, devices, search results, your library, playlists, and top items. It shows them and does not keep them.
- **How to disconnect.** Run `meteora logout` to delete your login and the stored playlist track from your computer. To revoke access on Spotify's side, remove the app at [spotify.com/account/apps](https://www.spotify.com/account/apps/). To delete everything, also delete the `meteora` configuration folder.
- **Changes.** Changes to this policy are listed in [CHANGELOG.md](CHANGELOG.md).

The [website](https://meteora.bzenky.dev/) uses Google Analytics for anonymous page statistics. The command-line tool does not.

## Terms of use

By using `meteora` you agree to these terms:

- `meteora` is provided "as is", without warranty of any kind, under the [MIT License](LICENSE). Spotify makes no warranties or representations about `meteora` and disclaims all warranties, express or implied, including any implied warranties of merchantability, fitness for a particular purpose, and non-infringement.
- You must not modify the Spotify Platform, the Spotify service, or Spotify content, or create derivative works of them.
- You must not decompile, reverse-engineer, disassemble, or otherwise reduce the Spotify Platform, the Spotify service, or Spotify content to source code or another human-perceivable form, except where the law allows it.
- The author of `meteora` is responsible for `meteora`, and Spotify is not. Spotify is not liable for any direct, indirect, incidental, special, consequential, or punitive damages that arise from your use of `meteora`.
- Spotify is a third-party beneficiary of these terms and may enforce them directly.
- You must also follow [Spotify's Terms of Use](https://www.spotify.com/legal/end-user-agreement/).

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

meteora provides a command-driven CLI and an interactive TUI for Spotify Connect
controls, search, paginated library browsing, podcasts and audiobooks, saving albums, podcasts, and audiobooks, following artists and playlists, Top rankings, playlist creation
and editing, and track insertion and reordering. It also includes
local Spotify launch, album artwork in supported terminals, PKCE authentication,
quota-aware requests, update checks, shell completions, a configurable default
device, and compact status output. Cross-platform CI checks both the source and
packed installation. See [CHANGELOG.md](CHANGELOG.md) for release history.
