export type CompletionShell = 'bash' | 'zsh' | 'fish';

const bashCompletion = `# bash completion for meteora
_meteora_completion() {
  local cur command
  cur="\${COMP_WORDS[COMP_CWORD]}"
  command="\${COMP_WORDS[1]}"

  local commands="setup login logout status config interactive now open launch pause resume next previous device seek restart volume queue shuffle repeat album artist playlist library like unlike podcast audiobook save unsave follow unfollow top tt ta update changelog whats-new doctor search play completion i p pa r np q s vol devices dev devs pl rep n prev sk rst app alb art pod"
  local global_options="-h --help -V --version"

  if (( COMP_CWORD == 1 )); then
    COMPREPLY=( $(compgen -W "$commands $global_options" -- "$cur") )
    return
  fi

  case "$command" in
    config)
      if (( COMP_CWORD == 2 )); then
        COMPREPLY=( $(compgen -W "get set reset path unset -h --help" -- "$cur") )
      elif (( COMP_CWORD == 3 )) && [[ "\${COMP_WORDS[2]}" == get || "\${COMP_WORDS[2]}" == set || "\${COMP_WORDS[2]}" == unset ]]; then
        COMPREPLY=( $(compgen -W "spotifyClientId defaultDevice watchAfterPlay refreshIntervalMs" -- "$cur") )
      elif (( COMP_CWORD == 4 )) && [[ "\${COMP_WORDS[2]}" == set && "\${COMP_WORDS[3]}" == watchAfterPlay ]]; then
        COMPREPLY=( $(compgen -W "true false" -- "$cur") )
      fi
      ;;
    completion)
      COMPREPLY=( $(compgen -W "bash zsh fish -h --help" -- "$cur") )
      ;;
    now|np)
      COMPREPLY=( $(compgen -W "-w --watch --short -h --help" -- "$cur") )
      ;;
    queue|q|album|alb|artist|art|podcast|pod|audiobook)
      COMPREPLY=( $(compgen -W "--first -h --help" -- "$cur") )
      ;;
    playlist|pl)
      if (( COMP_CWORD == 2 )); then
        COMPREPLY=( $(compgen -W "list show create edit move remove undo add --first -h --help" -- "$cur") )
        return
      fi
      case "\${COMP_WORDS[2]}" in
        list) COMPREPLY=( $(compgen -W "-l --limit -h --help" -- "$cur") ) ;;
        create)
          case "\${COMP_WORDS[COMP_CWORD-1]}" in
            --from) COMPREPLY=( $(compgen -W "top recent liked" -- "$cur") ) ;;
            --range|-r) COMPREPLY=( $(compgen -W "short medium long" -- "$cur") ) ;;
            *) COMPREPLY=( $(compgen -W "--public --from --limit -l --range -r -h --help" -- "$cur") ) ;;
          esac
          ;;
        edit) COMPREPLY=( $(compgen -W "--name --description --public --private -h --help" -- "$cur") ) ;;
        remove) COMPREPLY=( $(compgen -W "--yes -h --help" -- "$cur") ) ;;
        add) COMPREPLY=( $(compgen -W "--search --first -h --help" -- "$cur") ) ;;
        move|undo) COMPREPLY=( $(compgen -W "-h --help" -- "$cur") ) ;;
        *) COMPREPLY=( $(compgen -W "--first -h --help" -- "$cur") ) ;;
      esac
      ;;
    library)
      if (( COMP_CWORD == 2 )); then
        COMPREPLY=( $(compgen -W "tracks albums artists podcasts episodes audiobooks recent -h --help" -- "$cur") )
      else
        COMPREPLY=( $(compgen -W "-l --limit -h --help" -- "$cur") )
      fi
      ;;
    search|s)
      COMPREPLY=( $(compgen -W "-l --limit -h --help" -- "$cur") )
      ;;
    save|unsave)
      COMPREPLY=( $(compgen -W "album podcast audiobook --first -h --help" -- "$cur") )
      ;;
    follow|unfollow)
      COMPREPLY=( $(compgen -W "artist playlist --first -h --help" -- "$cur") )
      ;;
    top)
      COMPREPLY=( $(compgen -W "tracks artists --range -r --limit -l -h --help" -- "$cur") )
      ;;
    tt|ta)
      COMPREPLY=( $(compgen -W "--range -r --limit -l -h --help" -- "$cur") )
      ;;
    device|devices|dev|devs)
      COMPREPLY=( $(compgen -W "--default -h --help" -- "$cur") )
      ;;
    update)
      COMPREPLY=( $(compgen -W "--check -h --help" -- "$cur") )
      ;;
    play|p)
      COMPREPLY=( $(compgen -W "track album artist playlist show podcast episode audiobook --first --watch --no-watch --track -h --help" -- "$cur") )
      ;;
    shuffle)
      COMPREPLY=( $(compgen -W "on off -h --help" -- "$cur") )
      ;;
    repeat|rep)
      COMPREPLY=( $(compgen -W "off track context -h --help" -- "$cur") )
      ;;
    *)
      COMPREPLY=( $(compgen -W "-h --help" -- "$cur") )
      ;;
  esac
}

complete -F _meteora_completion meteora
`;

const zshCompletion = `#compdef meteora
# zsh completion for meteora

_meteora() {
  local context state line
  local -a commands
  commands=(
    'setup:save your Spotify application client ID'
    'login:log in to Spotify'
    'logout:remove locally stored Spotify credentials'
    'status:show authentication status'
    'config:view and update meteora configuration'
    'interactive:open the interactive meteora TUI'
    'now:show the current Spotify playback'
    'open:open the current track in Spotify'
    'launch:open the local Spotify app'
    'pause:pause playback'
    'resume:resume playback'
    'next:skip to the next track'
    'previous:return to the previous track'
    'device:list Spotify Connect devices or transfer playback to one'
    'seek:seek within the current track'
    'sk:alias for seek'
    'restart:restart the current track from the beginning'
    'rst:alias for restart'
    'volume:show, set, or adjust the active device volume'
    'queue:show the playback queue or add a searched track'
    'shuffle:show or change the playback shuffle state'
    'repeat:show or change the playback repeat mode'
    'album:search for and show an album'
    'alb:alias for album'
    'artist:search for and show an artist'
    'art:alias for artist'
    'playlist:show, browse, create, edit, and add to your playlists'
    'library:browse and play your liked tracks, saved items, followed artists, and recent tracks'
    'like:add the current track to your Spotify library'
    'unlike:remove the current track from your Spotify library'
    'podcast:search for a podcast and play one of its episodes'
    'pod:alias for podcast'
    'audiobook:search for an audiobook and play one of its chapters'
    'save:save a searched album, podcast, or audiobook to your library'
    'unsave:remove a searched album, podcast, or audiobook from your library'
    'follow:follow a searched artist or playlist'
    'unfollow:unfollow an artist or a playlist you follow'
    'top:browse and optionally play your top tracks or artists'
    'tt:browse and optionally play your top tracks'
    'ta:browse and optionally play your top artists'
    'update:check for or install the latest meteora version'
    'changelog:show what is new in meteora'
    'doctor:check the meteora setup, login, and Spotify connection'
    'whats-new:show what is new in meteora'
    'search:search Spotify tracks'
    'play:play a track, album, artist, playlist, podcast, episode, or audiobook'
    'completion:print a static shell completion script'
    'i:alias for interactive'
    'app:alias for launch'
    'p:alias for play'
    'pa:alias for pause'
    'r:alias for resume'
    'np:alias for now'
    'q:alias for queue'
    's:alias for search'
    'vol:alias for volume'
    'dev:alias for device'
    'devices:alias for device'
    'devs:alias for device'
    'pl:alias for playlist'
    'rep:alias for repeat'
    'n:alias for next'
    'prev:alias for previous'
  )

  _arguments -C \\
    '(-h --help)'{-h,--help}'[display help]' \\
    '(-V --version)'{-V,--version}'[display version]' \
    '1:command:->command' \
    '*::argument:->arguments'

  case "$state" in
    command)
      _describe 'meteora command' commands
      ;;
    arguments)
      case "$words[1]" in
        config)
          local -a config_commands
          config_commands=(
            'get:read a configuration value'
            'set:set a configuration value'
            'reset:reset configuration to defaults'
            'path:show the configuration file path'
            'unset:remove a configuration value'
          )
          if (( CURRENT == 2 )); then
            _describe 'config command' config_commands
          elif [[ "$words[2]" == get || "$words[2]" == set || "$words[2]" == unset ]]; then
            _values 'configuration key' spotifyClientId defaultDevice watchAfterPlay refreshIntervalMs
          fi
          ;;
        completion)
          _values 'shell' bash zsh fish
          ;;
        now|np)
          _arguments '(-w --watch)'{-w,--watch}'[continuously refresh playback information]' '--short[print one compact line]'
          ;;
        queue|q|album|alb|artist|art|podcast|pod|audiobook)
          _arguments '--first[select the first result without prompting]' '*:query:'
          ;;
        playlist|pl)
          local -a playlist_commands
          playlist_commands=(
            'list:browse and optionally play your playlists'
            'show:show one of your playlists'
            'create:create a Spotify playlist'
            'edit:edit the details of a playlist you own'
            'move:move a track within a playlist you own'
            'remove:remove a track from a playlist you own'
            'undo:put back the last track you removed from a playlist'
            'add:add the current or a searched track to a playlist'
          )
          if (( CURRENT == 2 )); then
            _describe 'playlist command' playlist_commands
          else
            shift words
            (( CURRENT-- ))
            case "$words[1]" in
              list) _arguments '(-l --limit)'{-l,--limit}'[number of items per page]:number:' ;;
              create) _arguments '--public[make the playlist public]' '--from[add your top, recent, or liked tracks]:source:(top recent liked)' '(-l --limit)'{-l,--limit}'[with --from, how many tracks to add]:number:' '(-r --range)'{-r,--range}'[with --from top, short, medium, or long term]:range:(short medium long)' '*:playlist name:' ;;
              edit) _arguments '--name[set the playlist name]:name:' '--description[set the playlist description]:description:' '(--public --private)--public[make the playlist public]' '(--public --private)--private[make the playlist private]' '*:playlist:' ;;
              move) _arguments '1:playlist:' '2:current position:' '3:new position:' ;;
              remove) _arguments '--yes[skip the confirmation prompt]' '1:playlist:' '2:position:' ;;
              add) _arguments '--search[search for a track to add]:query:' '--first[select first matches without prompting]' '*:playlist:' ;;
              undo) ;;
              *) _arguments '--first[select the first match without prompting]' '*:playlist:' ;;
            esac
          fi
          ;;
        library)
          local -a library_commands
          library_commands=(
            'tracks:browse and optionally play your liked tracks'
            'albums:browse and optionally play your saved albums'
            'artists:browse and optionally play the artists you follow'
            'podcasts:browse your saved podcasts and play one of their episodes'
            'episodes:browse and optionally play your saved episodes'
            'audiobooks:browse your saved audiobooks and play one of their chapters'
            'recent:browse and optionally play recently played tracks'
          )
          if (( CURRENT == 2 )); then
            _describe 'library command' library_commands
          else
            shift words
            (( CURRENT-- ))
            _arguments '(-l --limit)'{-l,--limit}'[number of items per page]:number:'
          fi
          ;;
        save|unsave)
          _arguments '--first[select the first result without prompting]' '1:type:(album podcast audiobook)' '*:query:'
          ;;
        follow|unfollow)
          _arguments '--first[select the first result without prompting]' '1:type:(artist playlist)' '*:query:'
          ;;
        top)
          _arguments '1:type:(tracks artists)' '(-r --range)'{-r,--range}'[short, medium, or long term]:range:(short medium long)' '(-l --limit)'{-l,--limit}'[number of items per page]:number:'
          ;;
        tt|ta)
          _arguments '(-r --range)'{-r,--range}'[short, medium, or long term]:range:(short medium long)' '(-l --limit)'{-l,--limit}'[number of items per page]:number:'
          ;;
        search|s)
          _arguments '(-l --limit)'{-l,--limit}'[maximum number of results]:number:' '*:query:'
          ;;
        device|devices|dev|devs)
          _arguments '--default[save this device as the playback fallback]' '*:device:'
          ;;
        update)
          _arguments '--check[check without installing]'
          ;;
        play|p)
          _arguments '--first[play the first result without prompting]' '--watch[continuously refresh playback information]' '--no-watch[return after starting playback]' '--track[start an album or playlist at this track number, a podcast at this episode, or an audiobook at this chapter]:number:' '1:type:(track album artist playlist show podcast episode audiobook)' '*:query:'
          ;;
        shuffle)
          _values 'shuffle state' on off
          ;;
        repeat|rep)
          _values 'repeat mode' off track context
          ;;
      esac
      ;;
  esac
}

_meteora "$@"
`;

const fishCompletion = `# fish completion for meteora
complete -c meteora -f
complete -c meteora -s h -l help -d 'Display help'
complete -c meteora -s V -l version -d 'Display version'

function __meteora_needs_command
  not __fish_seen_subcommand_from setup login logout status config interactive now open launch pause resume next previous device devices seek restart volume queue shuffle repeat album artist playlist library like unlike podcast audiobook save unsave follow unfollow top tt ta update changelog whats-new doctor search play completion i p pa r np q s vol dev devs pl rep n prev sk rst app alb art pod
end
complete -c meteora -n __meteora_needs_command -a setup -d 'Save your Spotify application client ID'
complete -c meteora -n __meteora_needs_command -a login -d 'Log in to Spotify'
complete -c meteora -n __meteora_needs_command -a logout -d 'Remove locally stored Spotify credentials'
complete -c meteora -n __meteora_needs_command -a status -d 'Show authentication status'
complete -c meteora -n __meteora_needs_command -a config -d 'View and update configuration'
complete -c meteora -n __meteora_needs_command -a interactive -d 'Open the interactive meteora TUI'
complete -c meteora -n __meteora_needs_command -a now -d 'Show current playback'
complete -c meteora -n __meteora_needs_command -a open -d 'Open the current track in Spotify'
complete -c meteora -n __meteora_needs_command -a launch -d 'Open the local Spotify app'
complete -c meteora -n __meteora_needs_command -a pause -d 'Pause playback'
complete -c meteora -n __meteora_needs_command -a resume -d 'Resume playback'
complete -c meteora -n __meteora_needs_command -a next -d 'Skip to the next track'
complete -c meteora -n __meteora_needs_command -a previous -d 'Return to the previous track'
complete -c meteora -n __meteora_needs_command -a device -d 'List devices or transfer playback to one'
complete -c meteora -n __meteora_needs_command -a seek -d 'Seek within the current track'
complete -c meteora -n __meteora_needs_command -a restart -d 'Restart the current track from the beginning'
complete -c meteora -n __meteora_needs_command -a volume -d 'Show, set, or adjust volume'
complete -c meteora -n __meteora_needs_command -a queue -d 'Show or add to the queue'
complete -c meteora -n __meteora_needs_command -a shuffle -d 'Show or change playback shuffle state'
complete -c meteora -n __meteora_needs_command -a repeat -d 'Show or change playback repeat mode'
complete -c meteora -n __meteora_needs_command -a album -d 'Search for an album'
complete -c meteora -n __meteora_needs_command -a artist -d 'Search for an artist'
complete -c meteora -n __meteora_needs_command -a playlist -d 'Show, browse, create, edit, and add to your playlists'
complete -c meteora -n __meteora_needs_command -a library -d 'Browse and play your liked tracks, saved items, followed artists, and recent tracks'
complete -c meteora -n __meteora_needs_command -a like -d 'Like the current track'
complete -c meteora -n __meteora_needs_command -a unlike -d 'Unlike the current track'
complete -c meteora -n __meteora_needs_command -a podcast -d 'Search for a podcast and play one of its episodes'
complete -c meteora -n __meteora_needs_command -a audiobook -d 'Search for an audiobook and play one of its chapters'
complete -c meteora -n __meteora_needs_command -a save -d 'Save a searched album, podcast, or audiobook to your library'
complete -c meteora -n __meteora_needs_command -a unsave -d 'Remove a searched album, podcast, or audiobook from your library'
complete -c meteora -n __meteora_needs_command -a follow -d 'Follow a searched artist or playlist'
complete -c meteora -n __meteora_needs_command -a unfollow -d 'Unfollow an artist or a playlist you follow'
complete -c meteora -n __meteora_needs_command -a top -d 'Browse and optionally play your top tracks or artists'
complete -c meteora -n __meteora_needs_command -a tt -d 'Browse and optionally play your top tracks'
complete -c meteora -n __meteora_needs_command -a ta -d 'Browse and optionally play your top artists'
complete -c meteora -n __meteora_needs_command -a update -d 'Check for or install updates'
complete -c meteora -n __meteora_needs_command -a changelog -d 'Show what is new in meteora'
complete -c meteora -n __meteora_needs_command -a doctor -d 'Check setup, login, and connection'
complete -c meteora -n __meteora_needs_command -a whats-new -d 'Show what is new in meteora'
complete -c meteora -n __meteora_needs_command -a search -d 'Search Spotify tracks'
complete -c meteora -n __meteora_needs_command -a play -d 'Play a track, album, artist, playlist, podcast, episode, or audiobook'
complete -c meteora -n __meteora_needs_command -a completion -d 'Print a shell completion script'
complete -c meteora -n __meteora_needs_command -a 'i app p pa r np q s vol dev devices devs pl rep n prev sk rst alb art pod tt ta' -d 'Command alias'

complete -c meteora -n '__fish_seen_subcommand_from config; and not __fish_seen_subcommand_from get set reset path unset' -a 'get set reset path unset'
complete -c meteora -n '__fish_seen_subcommand_from config; and __fish_seen_subcommand_from get set unset' -a 'spotifyClientId defaultDevice watchAfterPlay refreshIntervalMs'
complete -c meteora -n '__fish_seen_subcommand_from completion' -a 'bash zsh fish'
complete -c meteora -n '__fish_seen_subcommand_from now np' -s w -l watch -d 'Continuously refresh playback information'
complete -c meteora -n '__fish_seen_subcommand_from now np' -l short -d 'Print one compact line'
complete -c meteora -n '__fish_seen_subcommand_from queue q album alb artist art podcast pod audiobook' -l first -d 'Select the first result without prompting'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and not __fish_seen_subcommand_from list show create edit move remove undo add' -a 'list show create edit move remove undo add'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and not __fish_seen_subcommand_from list create edit move remove undo add' -l first -d 'Select the first match without prompting'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from list' -s l -l limit -r -d 'Number of items per page'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from add' -l first -d 'Select first matches without prompting'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from add' -l search -r -d 'Search for a track to add'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from create' -l public -d 'Make the playlist public'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from create' -l from -x -a 'top recent liked' -d 'Add your top, recent, or liked tracks'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from create' -s l -l limit -r -d 'With --from, how many tracks to add'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from create' -s r -l range -x -a 'short medium long' -d 'With --from top, the time range'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from edit' -l name -r -d 'Set the playlist name'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from edit' -l description -r -d 'Set the playlist description'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from edit' -l public -d 'Make the playlist public'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from edit' -l private -d 'Make the playlist private'
complete -c meteora -n '__fish_seen_subcommand_from playlist pl; and __fish_seen_subcommand_from remove' -l yes -d 'Skip the confirmation prompt'
complete -c meteora -n '__fish_seen_subcommand_from library; and not __fish_seen_subcommand_from tracks albums artists podcasts episodes audiobooks recent' -a 'tracks albums artists podcasts episodes audiobooks recent'
complete -c meteora -n '__fish_seen_subcommand_from library; and __fish_seen_subcommand_from tracks albums artists podcasts episodes audiobooks recent' -s l -l limit -r -d 'Number of items per page'
complete -c meteora -n '__fish_seen_subcommand_from save unsave follow unfollow' -l first -d 'Select the first result without prompting'
complete -c meteora -n '__fish_seen_subcommand_from save unsave' -a 'album podcast audiobook'
complete -c meteora -n '__fish_seen_subcommand_from follow unfollow' -a 'artist playlist'
complete -c meteora -n '__fish_seen_subcommand_from search s' -s l -l limit -r -d 'Maximum number of results'
complete -c meteora -n '__fish_seen_subcommand_from top' -a 'tracks artists'
complete -c meteora -n '__fish_seen_subcommand_from top' -s r -l range -r -d 'short, medium, or long term'
complete -c meteora -n '__fish_seen_subcommand_from top' -s l -l limit -r -d 'Number of items per page'
complete -c meteora -n '__fish_seen_subcommand_from tt ta' -s r -l range -r -d 'short, medium, or long term'
complete -c meteora -n '__fish_seen_subcommand_from tt ta' -s l -l limit -r -d 'Number of items per page'
complete -c meteora -n '__fish_seen_subcommand_from device devices dev devs' -l default -d 'Save this device as the playback fallback'
complete -c meteora -n '__fish_seen_subcommand_from update' -l check -d 'Check without installing'
complete -c meteora -n '__fish_seen_subcommand_from play p' -l first -d 'Play the first result without prompting'
complete -c meteora -n '__fish_seen_subcommand_from play p' -l watch -d 'Continuously refresh playback information'
complete -c meteora -n '__fish_seen_subcommand_from play p' -l no-watch -d 'Return after starting playback'
complete -c meteora -n '__fish_seen_subcommand_from play p' -l track -r -d 'Start an album or playlist at this track number, a podcast at this episode, or an audiobook at this chapter'
complete -c meteora -n '__fish_seen_subcommand_from play p' -a 'track album artist playlist show podcast episode audiobook'
complete -c meteora -n '__fish_seen_subcommand_from shuffle' -a 'on off'
complete -c meteora -n '__fish_seen_subcommand_from repeat rep' -a 'off track context'
`;

/** Return a self-contained completion definition without running the meteora CLI. */
export function generateCompletionScript(shell: CompletionShell): string {
  switch (shell) {
    case 'bash':
      return bashCompletion;
    case 'zsh':
      return zshCompletion;
    case 'fish':
      return fishCompletion;
    default:
      throw new Error(`Unsupported shell: ${String(shell)}`);
  }
}
