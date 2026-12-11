# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.0.1] - 2026-12-11

### Fixed

- `meteora logout` now also deletes the playlist track saved for `meteora playlist undo`, so logging out leaves no Spotify data on your computer.

### Changed

- Messages and docs use Spotify's current name, the Personal tier, instead of "development mode".
- The README now has a privacy policy and terms of use.

## [2.0.0] - 2026-12-10

This is the last release for now. Spotify's updated Developer Terms and Developer Policy take effect on January 7, 2027, and they no longer allow parts of what this project was. spoti becomes Meteora, loses its lyrics, and goes to rest. Thank you for listening with it.

### Changed

- spoti is now Meteora. Spotify's updated Developer Policy does not allow app names that begin with "Spot". Install `@bzenky/meteora` and run `meteora` instead of `spoti`. Every command, option, and alias is otherwise the same.
- The first time you run `meteora`, it moves your settings and login from `~/.config/spoti` to `~/.config/meteora`, so you do not need to set up or log in again. If you set `XDG_CONFIG_HOME`, the move happens there.
- Run `meteora completion bash|zsh|fish` again to install shell completions for the new name.
- The browser page shown after `meteora login` uses Meteora's own colors instead of Spotify's.

### Removed

- `spoti lyrics`, its `ly` alias, and the interactive Lyrics screen (`y`). Spotify's updated Developer Policy does not allow apps to combine Spotify with content from another service, and names song lyrics as an example. Meteora no longer contacts LRCLIB.

## [1.20.0] - 2026-12-08

### Added

- `spoti playlist create <name> --from top|recent|liked` creates a playlist from your top tracks, your recently played tracks, or your newest liked tracks. It adds 50 tracks by default; `--limit` takes 1 to 100. `--from top` covers the last 4 weeks, and `--range medium` or `--range long` covers about 6 months or a year. Each song is added once, local files are skipped, and nothing is created when the source has no tracks.

### Changed

- Playlist commands are grouped under `spoti playlist`: `list`, `show`, `create`, `edit`, `move`, `remove`, `undo`, and `add`. Library commands are grouped under `spoti library`: `tracks`, `albums`, `artists`, `podcasts`, `episodes`, `audiobooks`, and `recent`. Run `spoti playlist` or `spoti library` alone to list them. `spoti playlist <name>` still shows a playlist.
- The old names, such as `spoti liked`, `spoti playlists`, and `spoti playlist-create`, still work, but `--help` and shell completions no longer show them. The first time you run an old name, spoti prints its new name. The README lists every old name and its replacement.

### Fixed

- The interactive Lyrics screen no longer shows the previous song's lyrics after you play something from Search or Library. It shows "Loading the next song…" until Spotify reports the new song, and asks LRCLIB only for the new song's lyrics.
- zsh completion now completes after the first word, such as `spoti config set` keys and the options of each command. Before, it completed only command names.

## [1.19.0] - 2026-12-05

### Added

- Press `0` on the interactive Player or Lyrics screen to restart the current track, as `spoti restart` does.

### Changed

- In terminals that show album artwork, the interactive Player shows the title, artist, album, volume, shuffle, repeat, and device beside the artwork, with a wider progress bar and the liked status under it. The spacing tightens in short windows instead of letting lines overlap, and without room for the artwork the Player keeps its text layout.
- The interactive TUI uses an orange-red accent instead of the terminal's green: for the title, the active screen and category, selected rows, headings, the current lyric line, the play state, the liked status, and active shuffle or repeat. The elapsed part of the progress bar uses the accent, and the rest of the bar, the total time, and the volume, shuffle, and repeat labels are dimmed. Success messages keep the terminal's green.

### Fixed

- Album artwork on the interactive Player no longer flickers every second, or loses a strip, in terminals that show images, such as Windows Terminal.
- In the interactive Library, rows no longer draw over each other when the terminal is short or narrow, such as 80×24. Before, some playlists and tracks were hidden, others showed text from their neighbours, and the key hints disappeared.

## [1.18.0] - 2026-12-02

### Added

- Podcasts. `spoti play show <query>` plays a podcast's newest episode, and `--track <number>` plays that episode, newest first; `podcast` works as another word for `show`. `spoti play episode <query>` plays a searched episode. `spoti podcast <query>` lists a podcast's episodes with their date, length, and how far you listened, and plays the one you select. `spoti podcasts` opens your saved podcasts the same way, `spoti episodes` lists the episodes saved to Your Episodes, and `spoti save|unsave podcast <query>` saves and removes podcasts.
- Audiobooks. `spoti play audiobook <query>` continues an audiobook where you stopped, and `--track <number>` plays that chapter. `spoti audiobook <query>` lists an audiobook's chapters with how far you listened, `spoti audiobooks` opens your saved audiobooks the same way, and `spoti save|unsave audiobook <query>` saves and removes them. Audiobooks are available only where Spotify sells them.
- Episodes and chapters start where you stopped listening, unless you finished them.
- `--help` for `play`, `podcast`, `podcasts`, `episodes`, `audiobook`, and `audiobooks` explains where playback starts and the video podcast rule. The README has a new Podcasts and audiobooks section with every command, the TUI keys, and a troubleshooting table.
- Lists mark video podcasts with `video`. Spotify's desktop app does not start a video podcast for another app until you have played something in the Spotify app yourself since opening it. spoti checks a few seconds after starting a video podcast episode and, if it has not moved, explains this instead of reporting it as playing.
- The interactive Library has Podcasts, Episodes, and Audiobooks categories, after Top artists, so ← from Playlists reaches them. Enter opens a podcast's episodes or an audiobook's chapters and plays the one you select. Search has Podcasts, Episodes, and Audiobooks categories: Enter on a podcast or audiobook opens its episodes or chapters so you can choose one, and Esc returns to the same results. `h` saves and removes podcasts, episodes, and audiobooks in both.
- When you play something from Search, Library, or Player in the interactive TUI and no Spotify device is active, spoti opens Devices instead of telling you to run `spoti device`. Choose a device and spoti starts what you asked for there; `o` opens Spotify on this computer and Esc goes back.
- `spoti now`, `--watch`, and the interactive Player and Lyrics screens show a playing podcast episode or audiobook chapter, with its show or audiobook. Before, spoti reported that nothing was playing.
- `spoti like` and `spoti unlike`, and `h` on Player and Lyrics, save or remove the playing podcast episode. For an audiobook chapter they save or remove the audiobook, because Spotify cannot save a single chapter.
- Durations of an hour or more show hours, such as `1:16:20` instead of `76:20`.
- `spoti undo` puts back the last track you removed from a playlist, at its old position. In the interactive Library, press `u` in the playlist it came from. Undo restores one copy, even if Spotify removed several.

### Changed

- spoti now asks Spotify for permission to read where you stopped in episodes and chapters, so it asks you to log in again once after you upgrade.

### Fixed

- `spoti seek +30` and `-10` work while a podcast or audiobook plays.
- When Spotify blocks repeat or previous for a podcast or audiobook, spoti says why instead of "Restriction violated".
- `spoti lyrics`, `spoti add`, and `a` on Player say that podcasts and audiobooks have no lyrics and cannot be added to playlists, instead of saying that nothing is playing.
- On Search, switching category while a result was starting no longer leaves "Starting playback…" on screen and Enter ignored.
- Library switches category while one is still loading, instead of ignoring Tab and the arrows until Spotify answers. A category you pass within a quarter second is not loaded, so holding Tab sends at most two requests.
- Library and Search no longer lose a category switch when Tab or the arrows are pressed faster than the screen redraws.
- After `n` or `p` on the Lyrics screen, the previous song's lyrics no longer come back before the new ones load. Spotify can report the old song for a moment after a skip, so spoti keeps "Loading the next song…" up and asks again every 2 seconds until the new song arrives, for at most 10 seconds.

## [1.17.0] - 2026-12-01

### Added

- The interactive Lyrics screen shows "Loading the next song…" instead of the previous song's lyrics when a song ends or while `n`/`p` skips. When a song ends, spoti asks Spotify for the next one right away instead of waiting up to 10 seconds, so Player switches sooner too.

### Changed

- Typing in `spoti interactive` is smoother. Each key now redraws only the lines that changed, about 90 bytes instead of 1.9 KB, which reduces flicker on terminals such as Windows Terminal. Keys that arrive back to back reach the screen in about 19 ms instead of 36 ms.

### Fixed

- A space typed in Search, the Queue track search, or the Library filter appears right away. Before, it appeared only after the next letter.
- The interactive Help screen lists every key the screens handle. It covers Ctrl+X on every screen, Ctrl+R on Queue and Devices, the playlist edit menu, the add-to-playlist picker, and scrolling Help itself. It also says `x` exits only from Player and Help.
- Playlist name, description, and move-position fields show pasted control characters as spaces instead of sending them to the terminal.

## [1.16.0] - 2026-12-01

### Added

- `spoti play album|playlist <query> --track <number>` starts the album or playlist at that track and continues from there, for example `spoti play album "Meteora" --track 5`.

### Changed

- Every command starts about 40% faster (`spoti --version` went from 134 ms to 77 ms on a Linux test machine). spoti now caches compiled code between runs, loads the browser opener only when it opens something, and no longer depends on zod.
- `spoti interactive` shows the current track and its liked status sooner. It asks Spotify for both while the interactive screen is still loading.

### Fixed

- The interactive Search and Queue screens no longer lose keys that arrive in a burst, such as fast typing or a held Backspace on a busy or remote terminal.

## [1.15.0] - 2026-11-29

### Added

- `spoti changelog` (alias `spoti whats-new`) shows what changed since the version you used before, or one release with `spoti changelog <version>`. The notes ship in the package, so it works offline.
- After an update, the first command run in a terminal prints a one-line hint pointing to `spoti changelog`. `spoti update` ends with the same hint.
- `spoti doctor` checks the client ID, redirect URI, callback port, saved login and permissions, Spotify account access, and online devices, and prints the fix for each problem.
- When a command fails because the saved login is missing new Spotify permissions, has expired, or was revoked, spoti asks in a terminal whether to log in now, then re-runs the command.
- `spoti interactive` logs in first, starting the guided setup if needed, when no Spotify credentials are saved, instead of opening on "You are not logged in" errors.

### Fixed

- Spotify 403 errors now explain the cause: the developer app's owner lacks Premium, the account is not added to the app's User Management, or a playlist's tracks belong to someone else. The owner-Premium case no longer reports "Spotify Premium is required for playback control".
- `spoti setup` keeps a client ID typed or pasted before its prompt appears.

## [1.14.0] - 2026-11-28

### Added

- `spoti albums` browses your saved albums and `spoti following` browses the artists you follow. Selecting one plays it.
- `spoti save album` and `spoti unsave album` change your saved albums. `spoti follow` and `spoti unfollow` follow or unfollow an artist or playlist. `spoti unfollow playlist` refuses playlists you own, because Spotify treats unfollowing your own playlist as deleting it.
- The interactive Library has Albums and Artists tabs. Press `h` on a selected item in Library or Search to like a track, save an album, or follow an artist or playlist, and press it again to undo that. It is ignored while filtering or editing.
- Shell completions cover the new commands.

### Changed

- spoti now asks for the `user-follow-read` and `user-follow-modify` Spotify permissions. Existing logins must run `spoti login` again to grant them; until then, spoti asks you to log in.

## [1.13.0] - 2026-11-24

### Added

- `spoti setup` is now a guided first run: it shows the Spotify Developer Dashboard link and the exact redirect URI to register, offers to open the dashboard, notes that Spotify requires Premium, and continues straight into login. `spoti setup <client-id>` still only saves the ID. `spoti login` starts the same guide when no client ID is saved.
- After login, `spoti` lists online Spotify devices or explains how to bring one online, and suggests first commands. Setup warns when `SPOTIFY_CLIENT_ID` overrides the saved client ID.
- The browser callback page is a styled confirmation page instead of plain text.

### Changed

- `spoti setup` and `spoti config set spotifyClientId` reject values that are not 32-character Spotify client IDs. Saved configurations are not affected.

### Fixed

- `spoti login` prints the authorization URL and keeps waiting when a browser cannot be opened, for example in WSL.
- A login timeout now explains the likely redirect URI or client ID mismatch, includes the SSH port-forwarding command, and a busy callback port reports how to recover instead of a raw `EADDRINUSE` error.

## [1.12.0] - 2026-11-23

### Added

- `spoti playlist-remove <playlist> <position>` removes a track from a playlist you own, with a confirmation prompt (`--yes` skips it). In the interactive Library, press `e` then `r` on a selected playlist track and confirm with `y`. Spotify removes every copy of the track from the playlist.

### Fixed

- Playlist descriptions display Spotify's HTML-escaped text as plain text (`&amp;` becomes `&`) and no longer show `null` for playlists created without a description. `spoti playlist-create` now sets an empty description so Spotify does not store `null`.

## [1.11.0] - 2026-11-12

### Added

- Press `/` inside an interactive Library playlist to filter all its tracks by title and artist, ignoring case and accents and matching all query words. Results and loading progress update as pages arrive; Ctrl+R retries failed reads, Enter plays a match, and Esc restores the original page and selection.

## [1.10.0] - 2026-11-05

### Added

- The Player and Lyrics shortcut hint shows `Like` or `Unlike` based on the current track's saved status.
- Press `h` on the interactive Player or Lyrics screen to like or unlike the current track, with a saved-status indicator and refreshed Liked library pages after changes. Player shows saved status below playback progress, separate from the track title, with one blank row after artist/album details.

## [1.9.2] - 2026-10-06

### Fixed

- Hide the album artwork placeholder text behind graphics-protocol images in the interactive Player while retaining the screen-reader label.
- Reload and redraw Player artwork when terminal dimensions change, without refreshing or interrupting playback.
- Adapt artwork height to terminal cell dimensions to reduce padding above square album covers without stretching or cropping them.

## [1.9.1] - 2026-10-05

### Fixed

- Cancel CLI track, album, artist, playlist, action, and paginated selections with Escape without pressing Enter.
- Cancel setup and update prompts with Escape; cancelling an update never confirms installation.
- Settle CLI prompts on Ctrl+C or Ctrl+D and restore terminal input.
- Abort pending playlist saves and moves when cancelling an edit, and ignore ownership checks that finish after cancellation.
- Abort pending Library and playlist-add requests when leaving cached screens.
- Keep Escape and the advertised `x` exit shortcut working when the TUI terminal is too small, including from Lyrics.

## [1.9.0] - 2026-10-03

### Added

- Press `o` in the interactive Devices screen to open Spotify locally and refresh available devices, with launch status and retry guidance.

### Changed

- Enlarge the Player album cover from 16 × 8 to 18 × 9 terminal cells and remove the link below it.
- Document terminal artwork compatibility and minimum window dimensions.
- Refresh repository and website documentation for playback polling, shortcuts, device launch, and current feature scope.

## [1.8.1] - 2026-10-01

### Fixed

- Guide device selection with an explicit command example, explain how to start Spotify when no Connect devices are available, and clarify when Spotify can no longer find a selected device.

### Changed

- Update README and website guidance for the device list and selection flow.

## [1.8.0] - 2026-10-01

### Added

- `spoti device` lists available Spotify Connect devices without a selector and transfers playback when given a device number, name, or ID; `devices`, `dev`, and `devs` remain aliases.

### Changed

- Update shell completions, command guidance, and website examples for the unified device command.

## [1.7.0] - 2026-09-30

### Added

- Playback controls in the interactive Lyrics screen: play/pause, next/previous track, seek, volume, shuffle, repeat, and manual playback refresh.
- Playback status, action feedback, and playback errors alongside lyrics.

### Changed

- Use Enter to retry lyrics loading errors, reserving `r` for repeat consistently with Player.
- Extend TUI Help and shortcut hints with Lyrics playback controls.

## [1.6.0] - 2026-09-29

### Added

- Album artwork in the interactive Player on terminals with inline image support, with a link back to the playing Spotify item.

## [1.5.0] - 2026-09-28

### Added

- `spoti top tracks|artists` and Top tracks / Top artists categories in the Library TUI, with short-, medium-, and long-term ranges.
- `spoti tt` and `spoti ta` shortcuts for browsing top tracks and top artists directly.
- The Spotify `user-top-read` scope for accessing affinity rankings.

### Changed

- Document Top rankings, range windows, and CLI shortcuts in the README, website, and shell completions.

## [1.4.0] - 2026-09-28

### Added

- `spoti playlist-move <playlist> <from> <to>` and a Library TUI workflow for moving tracks within playlists you own.

## [1.3.0] - 2026-09-27

### Added

- `spoti playlist-edit <playlist>` for changing the name, description, or public/private visibility of playlists owned by the authenticated user.
- Owner-only playlist-detail editing in the TUI Library screen through the `e` shortcut, including inline name and description entry plus confirmed visibility changes.
- A real interactive TUI screenshot on `spoti.bzenky.dev`.

### Fixed

- Keep TUI Search results scrollable in short terminal layouts instead of clipping entries below the screen footer.

### Changed

- Extend Bash, Zsh, and Fish completions, TUI Help, README, and the website with playlist-editing workflows.
- Retire the completed project roadmap in favor of future GitHub issues and release discussions.

## [1.2.0] - 2026-09-26

### Added

- `spoti launch` and its `spoti app` alias for opening the locally installed Spotify application through the operating system's `spotify:` URI handler.
- Devices-screen controls to set or clear the selected default device and show or hide Spotify device IDs.

### Changed

- Preselect the active device in the TUI and make transfer to that device a safe no-op.
- Keep restricted or ID-less Spotify Connect devices visible in the TUI, with an explanation when they cannot be controlled.
- Extend the README, website, TUI Help, Bash, Zsh, and Fish completions with the local-launch and improved device-management workflows.

## [1.1.0] - 2026-09-24

### Added

- `spoti playlist-create <name>` for creating private playlists by default, with `--public` for public playlists.
- `spoti add <playlist> --search <query>` for selecting a searched track and adding it to an existing playlist; `--first` selects both first matches non-interactively.
- An `a` action for selected track results in TUI Search, reusing the paginated playlist picker without starting playback.
- `spoti restart` and its `rst` alias for restarting the current track at `0:00` through the existing playback seek control.

### Changed

- Extend Bash, Zsh, and Fish completions, the README, roadmap, and `spoti.bzenky.dev` static site with playlist-management and restart workflows.

## [1.0.0] - 2026-09-24

### Added

- Cross-platform smoke testing that packs the real npm artifact, installs it into an isolated prefix, and exercises its version, help, completion, and non-interactive TUI behavior on Linux, macOS, and Windows.

### Changed

- Declare the command-driven CLI, Ink TUI, configuration model, and documented command aliases stable for the first major release.
- Remove the redundant `user-read-currently-playing` OAuth scope because all current playback reads use `/me/player` with `user-read-playback-state`.
- Update compatible production and development dependencies within their existing version ranges.
- Align the README, contribution guide, security policy, roadmap, CI, and release workflow with the stable setup and npm-before-tag release process.

## [0.10.1] - 2026-09-14

### Fixed

- Start selected tracks through their album context and exact track offset when Spotify silently ignores one-item URI playback requests.
- Avoid redundant resume requests from bare `spoti play` and `spoti p` when playback is already active.

## [0.10.0] - 2026-09-13

### Added

- `spoti add` for adding the current track to an existing playlist by paginated selection, displayed number, or playlist name.
- A TUI playlist picker opened with `a` from Player, including lazy session-cached pagination, cancellation, and optimistic item counts.
- A `defaultDevice` setting and `spoti device <device> --default` for choosing the fallback Spotify Connect device when none is active.
- `spoti open` for opening the current track in Spotify through the system browser or registered handler.
- Compact one-line playback output through `spoti now --short` for prompts and status bars.

### Changed

- Apply active, configured-default, and single-device fallback resolution consistently across playback controls that support Spotify's `device_id` parameter.
- Request the minimum public and private playlist-modification scopes required by playlist insertion; existing users must authorize the new scopes once with `spoti login`.
- Extend Bash, Zsh, and Fish completions, the README, roadmap, and companion website with the new commands and configuration.

## [0.9.0] - 2026-09-12

### Added

- A responsive static project website for `spoti.bzenky.dev`, including installation, Spotify setup, CLI/TUI examples, limitations, privacy information, and LRCLIB attribution.
- Vercel static-site configuration with clean URLs and restrictive browser security headers.
- Structured LRCLIB search fallback when exact metadata lookup does not find lyrics.

### Changed

- Accept fallback lyrics only when normalized title, primary artist, album, and duration produce a strong, unambiguous match.
- Refresh Spotify playback at the normal bounded interval while Lyrics is open so track changes load the new song's lyrics automatically.
- Refresh playback immediately when returning to Player while preserving single-flight polling and quota-aware pauses.
- Point the npm package homepage and README website link to `https://spoti.bzenky.dev`.

### Fixed

- Reject weak, incorrect-version, and ambiguous LRCLIB fallback results instead of displaying potentially unrelated lyrics.

## [0.8.0] - 2026-09-11

### Added

- LRCLIB lyrics for the current track or a Spotify search result through `spoti lyrics`, its `spoti ly` alias, and `--first` selection.
- A TUI Lyrics screen opened with `y`, including synchronized current-line highlighting, automatic following, manual scrolling, and retry controls.
- Defensive LRCLIB response validation, client identification, request cancellation, a ten-second timeout, bounded `429`/`503` retries, and a session-only lyrics cache.
- Visible LRCLIB attribution and documentation describing metadata sharing, availability, and lyric-content licensing limitations.

### Changed

- Continue advancing the local playback clock while synchronized lyrics are open without polling Spotify outside the Player screen.
- Add lyrics commands and aliases to Bash, Zsh, and Fish completion scripts.

### Fixed

- Run POSIX file-permission assertions only on platforms that expose POSIX permission semantics.
- Increase the Vitest timeout budget for slower Ink tests on Windows CI while retaining bounded test execution.

## [0.7.0] - 2026-09-10

### Added

- A full Ink-based terminal UI through `spoti interactive` and `spoti i`, with dedicated Player, Search, Queue, Devices, Library, and Help screens.
- Keyboard playback controls for play/pause, track navigation, seeking, volume, shuffle, repeat, and manual refresh.
- Responsive list viewports, compact narrow-terminal layouts, grapheme-safe query editing, and scrollable shortcut help.
- Cross-platform CI coverage for Node.js 22 on Linux, macOS, and Windows, plus Node.js 24 compatibility coverage on Linux.

### Changed

- Replace the previous interactive-search-only mode with the complete TUI while preserving every command-driven CLI workflow.
- Require Node.js 22 or newer and update Ink, React, Commander, TypeScript, Vitest, ESLint, and related tooling.
- Keep Search and Library pages cached while navigating between TUI screens.
- Update queue additions, device transfers, and deterministic Player controls optimistically to avoid unnecessary Spotify state requests.
- Cache credentials in memory during a running process and coordinate short rate-limit cooldowns across concurrent API requests.
- Use `npm.cmd` for self-updates on Windows and document PowerShell environment configuration.

### Fixed

- Cancel stale playback, search, queue, device, library, and watch-mode requests when changing screens or exiting.
- Prevent overlapping Player polls and repeated manual refresh requests, and stop automatic polling after Spotify development quota exhaustion until a manual retry.
- Avoid redundant token refreshes when a delayed `401` response arrives after another request already refreshed the access token.
- Restore alternate-screen and cursor state after TUI or watch-mode termination signals.
- Keep long Spotify metadata within terminal bounds and provide a minimum-size fallback for very small terminals.

## [0.6.0] - 2026-09-08

### Added

- Lazy, cached `n`/`p` pagination for artist albums, playlists, playlist tracks, liked tracks, and recently played tracks.
- Direct track selection from playlist details and Back navigation throughout the nested artist-album flow.
- Current-volume output when `spoti volume` or `spoti vol` is run without a value.
- `alb`, `art`, and `sk` aliases for album, artist, and seek commands.

### Changed

- Show visible progress while `spoti play <query>` searches Spotify and document that ordinary multi-word queries do not require quotes.
- Order each artist-album page newest-first and fetch additional pages only when requested.
- Preserve Spotify playlist order so global displayed numbers can resolve playlists beyond the first page.
- Treat collection `--limit` values as page sizes while keeping search capped at 10 results.

### Fixed

- Stop long Spotify `Retry-After` windows from holding the terminal on a spinner; waits over five seconds now produce an immediate human-readable rate-limit message.
- Make network, timeout, malformed-response, and temporary Spotify server failures provide actionable retry guidance.
- Enforce safe offset and mutually exclusive cursor pagination without following Spotify-provided continuation URLs.

## [0.5.0] - 2026-09-07

### Added

- TTY-aware semantic terminal styling with `NO_COLOR` support and safe normalization of Spotify-provided text.
- Optional numbered playback selection after listing playlists, liked tracks, or recently played tracks.
- Current-state output when `spoti shuffle` or `spoti repeat` is run without a value.

### Changed

- Make interactive search editable, cache results for the active query, and allow retries after temporary search or playback failures.
- Cancel in-flight interactive requests immediately on `Esc` or `Ctrl+C`, including device discovery, rate-limit waits, and response parsing.
- Prefer an active controllable device during playback fallback and preserve request parameters when retrying playback.
- Report an empty queue when Spotify returns only repeated copies of the current track.

### Fixed

- Restore terminal state reliably after interactive completion, cancellation, setup errors, and cleanup failures.
- Validate numbered prompts with a clear error and retry instead of silently accepting invalid input.
- Report unknown commands explicitly and tighten Spotify API error, rate-limit, and external-text handling.

## [0.4.0] - 2026-09-06

### Added

- Keyboard-driven multi-category search through `spoti interactive` and its `spoti i` alias.
- Short aliases for common playback, search, queue, device, playlist, and library commands.
- Static Bash, Zsh, and Fish completion scripts through `spoti completion <shell>`.
- TTY-only loading indicators for interactive network operations.
- `spoti config path` for locating the active configuration file.
- `spoti config unset <key>` for resetting one setting without clearing the full configuration.

### Changed

- Show the complete command overview when `spoti` is run without a command.
- Upgrade GitHub Actions checkout and Node setup actions to their Node 24-based releases.

### Fixed

- Restore terminal input and screen state after interactive search exits, is cancelled, or encounters an error.
- Stop interactive search from keeping the Node.js process alive after the terminal UI closes.

## [0.3.0] - 2026-09-06

### Added

- Album, artist, and playlist discovery with guided interactive playback actions.
- Explicit track, album, artist, and playlist context playback through `spoti play <type>`.
- User playlist listing and deterministic numeric playlist selection.
- Shuffle and repeat playback controls.
- Liked-track listing plus commands to like or unlike the current track.
- Recently played track history.
- Cached, non-blocking npm update notifications and explicit `spoti update --check` and confirmed `spoti update` commands.
- Persistent Spotify client ID setup through `spoti setup` and `spoti config set spotifyClientId`.
- Numeric Spotify Connect device selection.

### Changed

- Sort devices and user playlists deterministically so displayed numbers remain stable across commands.
- Prefer `SPOTIFY_CLIENT_ID` when present, then fall back to the locally stored client ID.
- Request only the additional scopes needed for private playlists, library access, and recently played tracks.
- Use current Spotify playlist item endpoints and response fields instead of deprecated variants.

### Fixed

- Accept successful playback mutations when Spotify returns an undocumented non-JSON response body.
- Handle episodes, local tracks, unavailable items, null playlist entries, and future unknown playback item types safely.
- Install the exact npm version confirmed by the update check instead of a mutable dist-tag.

## [0.2.0] - 2026-09-05

### Added

- Persistent configuration with `config`, `config get`, `config set`, and `config reset` commands.
- Live playback watch mode for `now` and `play` with configurable refresh intervals.
- Absolute and relative volume control.
- Spotify Connect device listing and playback transfer.
- Absolute and relative seek controls.
- Playback queue viewing and track search-to-queue.

### Changed

- Automatically target the only controllable Spotify device when playback has no active device.
- Track granted OAuth scopes and request reauthorization when a release requires new permissions.
- Derive the CLI version from `package.json` to keep npm packages and release tags synchronized.

## [0.1.0] - 2026-09-04

### Added

- Authorization Code with PKCE login, logout, and authentication status.
- Secure local credential storage and automatic access-token refresh.
- Current playback display.
- Track search and interactive track selection.
- Play, pause, resume, next, and previous playback commands.
- Spotify API error mapping, request timeouts, and rate-limit backoff.
