# Changelog

All notable changes to Sonara Desktop. Versions follow [Semantic Versioning](https://semver.org/); they are independent of the Sonara server's versions.

## [Unreleased]

## [0.11.0] - 2026-12-22

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Changed
- The player's shared parts are in step with Sonara 1.16.
- On Sonara 1.16 and later, a workflow that tells this computer's Visualizer what to do hears straight away that the app doesn't show it (the Visualizer is on the website), instead of waiting for an answer that never comes.

### Fixed
- A song you start from its beginning counts as heard from the start. On a busy computer its play said it began a few milliseconds in.

## [0.10.0] - 2026-12-21

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Added
- When a song's usual file can't be reached (its storage location is down), the song carries on where it was with another version of the recording the server plays instead, on servers that do this (Sonara 1.8 and later). Before, it stopped with an error.
- **Songs you play without your server count too:** plays wait on this computer while the server can't be reached, for up to 30 days, and are sent once it's back. They're only ever sent for the account that played them; signing out or clearing your listening history forgets them.
- On Sonara 1.15 and later, your Insights know more about what you play here: that it was this computer, what you started it from (a mix, a radio, a search, an artist, a playlist, your library), whether the server was away, and how much of the song you heard. A song you move to another device with Sonara Connect goes on as one play there instead of becoming two. Music videos from your server count as watched, too.
- The app notices when your server goes away while it's open (it says **Offline** at the top) and when it's back: it asks every half minute, and at once when you return to the window. What couldn't be loaded then loads by itself.

### Changed
- The player's shared parts are in step with Sonara 1.15. Servers before 1.15 get plays the way they know them.

### Fixed
- When the app had started without a connection and the network came back, the player could make way for the loading screen for a moment and the music stopped. It keeps playing now.
- A radio station that was only open here, paused, could fetch more songs and save its copy of the queue over the one another device was playing. Stations go on only while this computer plays.
- Songs selected together (Ctrl or Shift) stay selected after you move them, in a playlist and in the queue, so you can move them again. Before, the selection went away after the first move. A click elsewhere or Esc still clears it.

## [0.9.1] - 2026-12-05

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Fixed
- **Clear queue** clears only the songs coming up: the song playing goes on (it used to stop the music). Undo brings them back.
- Songs sometimes paused by themselves, and you had to press play again: when another device of your account changed the queue (opening Sonara there, adding a song from your phone), this app reloaded the queue from the server and stopped the song. It keeps playing now.
- Opening the website while this app played could stop the song here and start another: the website wrote an old copy of the queue over this one. A device that opens Sonara now takes the queue that’s playing instead.

## [0.9.0] - 2026-12-01

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Added
- Songs’ own EQs, set on the website, play here too (on top of your equalizer or instead of it), and a crossfade keeps each song’s EQ. The equalizer offers the presets you saved on the website and has an on/off switch to compare. An equalizer made in the website’s advanced editor plays as it is; the 10 sliders say so, and moving one switches to the 10 bands.
- Search shows the server’s top result, which can be a song: what’s named exactly what you typed, or what you play most (servers before Sonara 1.5 still get an artist or album picked here).
- Settings → Playback → **Buffer the next song**: automatically, always or never (saved to your account). Settings → Audio quality offers **Lossless only** on servers that have it.

### Changed
- The player is in step with the Sonara web app’s again (Sonara 1.4 and 1.5). A song whose file can’t be read the usual way (on a server that keeps music on remote storage) is tried again through the server, or skipped with a note saying why, instead of stopping the player.
- Ready for Sonara’s storage bandwidth and cost protection (its next release): the next song loads ahead only when the server allows it, and downloads are asked for as downloads, so the server can tell playing, loading ahead and downloading apart. A song the server won’t stream (a quota reached, approval needed, too many streams at once…) shows the server’s reason, and the player moves on to one that can play. The player lets go of a song’s stream once the next one has taken over.
- Downloads: a song whose file changed on the server is downloaded again at the next sync. When the server refuses downloads, the Downloads page says why, and stops trying the rest when the refusal is for every song.

## [0.8.3] - 2026-12-01

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Security
- Downloads stay with the account that made them. Before, after signing out, songs downloaded on this computer could still be played, and someone else signing in to the same server saw and could play them (until they downloaded something themselves). Now the app asks the server whose session it has and opens downloads only for that account. Signed out, or as another person, they’re hidden and never played (songs stream from the server, which checks what that person may hear), and they’re back when their owner signs in again, also without a connection. Downloads already running stop when the account changes.

## [0.8.2] - 2026-12-01

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Changed
- The Discord status is simpler: the song’s name, the artist under it, the cover and the progress bar. The album is no longer a line of its own (it’s the cover’s tooltip), and the member list still shows the song.

## [0.8.1] - 2026-12-01

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Fixed
- Lyrics in the middle: following the song scrolled the whole page a little along with the lyrics, cutting off the song’s name at the top and leaving a band at the bottom. Only the lyrics scroll now, the current line stays in the middle, and lines fade out at the top and bottom edges. Now Playing had the same problem and is fixed too.

## [0.8.0] - 2026-12-01

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Added
- Downloaded playlists and Liked Songs keep up with their songs: one added (here or anywhere) downloads by itself, and one removed is deleted from this computer. They’re synced as soon as their page shows the change, and every 10 minutes otherwise.
- While a song downloads, a ring in place of its number fills as it arrives (an empty ring while it waits its turn); the number comes back when it’s done.
- Next to the artist, songs show whether they’re downloaded, explicit and have a music video.
- The Discord status shows the album cover, with Sonara’s icon as a small badge on it. Discord loads the cover from your Sonara server through the server’s signed public cover link, so it needs a server reachable from the internet over https, running a Sonara version with that link (the next server release); otherwise, or with **Show the album cover** off in Settings, Sonara’s icon shows as before.
- Lyrics in the middle: the button at the top of the side panel’s lyrics moves them to the middle, big, over the cover’s colours, with Your Library and the side panel (now on the queue) still beside them. From then on the Lyrics button opens them there, and pressing it again goes back to the page you were on; the button at the top of the middle lyrics puts them back in the side panel. Settings → Lyrics has the same choice. Now Playing (cover and lyrics over the whole window) stays the third way.
- Listening history (in Your Library, under Downloads): every song you’ve played on any device, newest first, with when (“12 minutes ago”, “Yesterday, 9:00 PM”, the weekday, then the date). Play or shuffle it, double-click a song to play from there, search in it, and right-click songs as anywhere else. New plays show up while it’s open and when the window comes back to the front. **Clear history** asks first. When history collection is off, the page says so with a button to turn it on, and Settings → Listening history has the switch.

### Changed
- The Discord status says the song and its artist (“Wither by As We Burn”), which is what the member list shows; the album is the line under it.

## [0.7.1] - 2026-12-01

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Changed
- Discord’s member list and short status show the song (“♫ Midnight Drive”) instead of “Sonara”; the profile still says “Listening to Sonara” with the song, artist and album.

## [0.7.0] - 2026-12-01

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Added
- Discord: turn on **Settings → Discord → Show what you’re listening to on Discord** and your Discord status says “Listening to Sonara” with the song, its artist, its album and how far along it is, through the Discord app on this computer. Music you play on your other devices (the website too) shows while Sonara runs here, since it follows them through Sonara Connect. It clears when the music pauses, and it’s off until you turn it on.

## [0.6.0] - 2026-12-01

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Added
- An open playlist keeps itself up to date: songs that finish downloading into it show up without leaving the page (it checks every few seconds while something is on its way, otherwise every 10 seconds and when the window comes back to the front).
- A playlist shows the songs it can’t play yet, greyed out in their place, with where they stand: not in your library, waiting to download, waiting for approval, downloading (with progress for downloads started into the playlist), adding to your library, couldn’t be downloaded. In a playlist you may edit, they can be removed.
- Change a song’s lyrics in the app: **Change lyrics** under the lyrics (or **Find lyrics** when there are none, or **Change lyrics…** in a song’s menu) lists the lyrics found for it (the song file’s, a .lrc file next to it, LRCLIB’s records) with their kind, how their length compares and their first lines; **Use these** picks one. **Write lyrics** takes plain or timed lyrics ([01:23.45] at the start of lines), or marks the song instrumental. **Use the song file’s lyrics again** undoes a choice or an edit. For accounts that may edit metadata, as on the website.

### Fixed
- Lyrics and playlists changed elsewhere (on the website, say) show up when you come back to the app: switching back to its window now counts, and shown lyrics are checked every minute.

## [0.5.0] - 2026-11-30

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Added
- Undo and redo: **Ctrl+Z** takes back your last change and **Ctrl+Y** (or Ctrl+Shift+Z) makes it again, for changes from the last 15 minutes (the history starts over when the app starts). Removing songs from a playlist, removing something from Your Library, removing songs from the queue or clearing it show a toast with **Undo**. Undoable: songs added to, removed from (they go back to their places) and moved in a playlist; a playlist’s name and description; Liked Songs; removing an entry from Your Library; the queue (added, removed, moved, cleared, play next). Deleting a whole playlist can’t be undone (it asks first).

## [0.4.0] - 2026-11-30

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Added
- Right-click the mixes and recently played on Home, and the albums, artists and playlists in Search and on artist pages: play, shuffle, play next, add to queue, add to a playlist (or a new one named after it), save a mix as a playlist, save to or remove from Your Library, download, start an artist radio, go to the artist. A mix’s page has the same menu behind its **…** button.
- Right-click a song on Home for the song menu.
- Your Library’s menu can also play an entry next, add it to the queue or add its songs to a playlist.
- Select several songs in a list: click one, **Ctrl+click** to add or remove songs, **Shift+click** to select a range, **Ctrl+A** for all (Shift+↑/↓ also grows the selection). Right-click, the **…** button, dragging and **Delete** (in a playlist you may edit) then act on all of them: play next, add to the queue, add to a playlist, save to Liked Songs, move them together in a playlist, remove them. Esc or a click elsewhere clears the selection.
- The same in the queue: select songs coming up, then drag them into another order together, or right-click to play them next, remove them, add them to a playlist or Liked Songs, or go to the album or artist. **Delete** removes them.
- When the server fails on a page ("An unexpected error occurred."), the page shows the request’s reference, to find the error in the server’s log.

## [0.3.2] - 2026-11-30

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Added
- Double-click a playlist, album or Liked Songs in Your Library to play it.

### Changed
- The Now Playing button in the player bar opens Now Playing in the window again, without making the window full screen. For full screen, use the **Full screen** button in Now Playing or press **F11**. Esc leaves full screen first, then closes Now Playing.

### Fixed
- Music could stop playing after a few songs or an hour or so, until the app was restarted. Songs the player had stopped loading (after a skip or a seek) kept their connection to the server open, and once six were open nothing more could load. They are now closed.

## [0.3.1] - 2026-11-30

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies update to this version by themselves.

### Fixed
- When a song ended, it started over and played at the same time as the next song (since 0.3.0).

## [0.3.0] - 2026-11-30

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies of 0.2.0 update to this version by themselves.

### Added
- Your Library can be edited: the **+** button creates a playlist, a folder or a divider; right-click an entry (or its page's **…** button) to play, download, pin, rename, move into a folder, add a divider below, remove or delete it. Drag entries to reorder them or drop playlists into folders. Folders open and close.
- **Save to Your Library** on album, artist and shared playlist pages.
- **New playlist…** in a song's **Add to playlist** menu creates a playlist with that song.
- An equalizer: ten bands from −12 to +12 dB, with presets (Bass boost, Vocal, Rock, Late night…). It's in Settings and in the player's new sound button, with the playback speed and a sleep timer (minutes, or the end of this song). It is saved to your account, like on the web.
- A new Settings page, laid out like a desktop player's: your account; explicit content; streaming and download quality; autoplay, crossfade, volume normalization with its level, playback speed and the equalizer; how lyrics look (word highlighting, estimated words, dimmed past lines, follow along, text size, alignment); music videos (show them, switch to them automatically); a compact Your Library; desktop notifications (with the cover) when the song changes; tray and startup; the downloads folder and its size; hardware acceleration (with **Restart now**); keyboard shortcuts; updates.
- **Allow explicit content** (on by default) can be turned off on this computer: explicit songs are then skipped when you play a list and dimmed in lists. An administrator's restriction on your account still wins.
- Autoplay works in the desktop player: when the queue's last song plays, similar music is added. Radio stations keep going.
- Lyrics follow your text size and alignment settings.
- Playlists you may edit: drag songs into a new order; select the title or cover for **Edit details** (name, description, a picture of your own or the album mosaic); **Let's find something for your playlist** searches your library and adds songs from the playlist's page.
- Drag songs from any list onto a playlist or Liked Songs in Your Library to add them.
- Drag the songs coming up in the queue into another order (or onto a playlist in Your Library).
- **Ctrl+↑** and **Ctrl+↓** turn the volume up and down, and so does the mouse wheel over the volume slider (also for a device you control with Connect).
- Search in a playlist or Liked Songs (the search button next to the play button, or **Ctrl+F**): every word typed must be in the song's title, artists or album.
- **Speakers**: choose which audio output this computer plays on (Settings → Playback, or the Connect menu under This computer). The choice stays on this computer; if those speakers are unplugged, Sonara plays on the default ones until they're back.

### Changed
- The full-screen button switches back: pressing it again (or Esc) returns to the normal view. Full screen also puts the window in full screen.
- Home and search sit in the middle of the title bar, the same height.
- Lyrics load when a song starts (and the next song's shortly after), so they're there when you open them.

### Fixed
- When the last song in the queue ended, it could start again and stop and start many times a second, freezing the app.
- The next song's lyrics start at the top instead of where the last song's lyrics were scrolled to.
- A playlist's own picture shows instead of the mosaic of its albums.
- A playlist's page shows songs added from a song's menu without reopening it.
- Screen readers name the volume, position, equalizer and Settings sliders.

## [0.2.0] - 2026-11-30

The installers aren’t code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**. Installed copies of 0.1.0 update to this version by themselves.

### Changed
- **Sonara is now a player of its own** instead of the Sonara website in a window: Home, Search, Your Library, Liked Songs, album, artist, playlist and mix pages, the player bar, the queue and a full-screen Now Playing, made for the desktop. Managing the library, settings and administration stay in the web app.
- Signing in happens in the app: user name or e-mail and password, with the second step for two-factor sign-in. Single sign-on and the demo open the server's sign-in page in a separate window. The session token stays in the app's main process, encrypted with Windows' data protection; the player's pages never see it.
- The window draws its own title bar (back and forward, Home, search, your account), with Windows' own window buttons.

### Added
- Synced lyrics in a side panel and in Now Playing, word by word where the lyrics have word timings; select a line to jump there.
- Music videos: Sonara's own video files in the app, YouTube, Vimeo and Dailymotion in their players, back to the audio at the same moment for the same recording.
- Sonara Connect in the app: play on your other devices and control them, and let them play here.
- Downloads: download albums, playlists and Liked Songs (Data saver to Original quality) and play them without a connection to your server. When the server can't be reached, the player opens offline with your downloads.
- A song's menu (right-click or …): play next, add to queue, start radio, add to a playlist, save to Liked Songs, watch the video, go to the album or artist.
- Playback settings saved to your account: streaming quality, crossfade, volume normalization, autoplay.
- The window’s title (taskbar, Alt+Tab) names what’s playing.

## [0.1.0] - 2026-11-30

First version, for Windows (x64 and Arm). The installers aren't code-signed yet: if Windows SmartScreen says it protected your PC, select **More info**, then **Run anyway**.

### Added
- Connect to a Sonara server by its address. The app checks the address is a Sonara server first, falls back to http for addresses on a home network, remembers the servers you've used, and explains what went wrong when a server can't be reached (with **Try again**).
- The connected server's web UI in a window that remembers its size and position.
- Media keys and the Windows media overlay, through the web UI's Media Session support.
- Tray icon: show the window, change server, keep running in the tray when the window is closed, open when you sign in, check for updates, quit.
- Taskbar thumbnail buttons and tray controls (previous, play/pause, next) with what's playing, for servers whose web UI has the desktop bridge ([docs/BRIDGE.md](docs/BRIDGE.md)).
- The web UI can register the app with Sonara Connect as a desktop device named after the computer; other devices can start playback on it.
- `sonara://connect?server=…` links fill in a server address for the person to confirm.
- The installer's `/SERVER=` option sets the server for first start.
- Automatic updates from GitHub releases (one installer per architecture).
- Right-click menu with spelling suggestions, editing, link and navigation actions; Alt+Left/Right, mouse back/forward buttons, F5, zoom shortcuts and F12.
- Sign-in pages (single sign-on, Spotify, TIDAL) open in the window with the site named in the title bar; other links open in the browser.
