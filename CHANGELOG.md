# Changelog

All notable changes to Squickr Rook are documented here.

---

## [v1.10.0] — 2026-12-30

### New Features
- **Report bot misplays** — turn on "Report bot misplays" in Game Setup, and a 🚩 button appears during offline games. Tap it to pause the table, pick a bot's bid, trump choice or play, and add a note if you like. The report is saved on your phone with the exact position.
- **Send reports when you're ready** — saved reports wait on the hand result, game over and lobby screens. Send opens a filled-in GitHub issue, and you can mark reports as sent or delete them. Submitted reports and notes are public, and submitting needs a GitHub account.

### Improvements
- **Leave a game and come back** — going back from an offline game opens the lobby, and Continue returns you to the same game. The game is kept until you start a new one or close the app.

### Bug Fixes
- **Buttons cut off on short screens** — the hand result and game over screens now scroll when they don't fit, so Next Hand and Play Again can always be reached, offline and online.

---

## [v1.9.2] — 2026-11-21

### Bug Fixes
- **Online play is back** — online rooms connect again after our previous room host shut down. Creating a room, sharing its link, filling seats with bots, reconnecting after a refresh, and replacing a dropped player with a bot all work as before. If an installed app can't connect, accept the update prompt and try again.

---

## [v1.9.1] — 2026-11-20

### Improvements
- **Repeatable bot test games** — simulated bot games now replay identically from the same seed, so bot mistakes found in testing can be reproduced and fixed reliably. Bots play the same way they did before.

---

## [v1.9.0] — 2026-06-16

### Bot Improvements
- **Trump pull leads high** — the bidding team now leads its highest non-ROOK trump when pulling trump, forcing opponents to spend their high trumps (reverses the v1.2.0 low-probe behaviour)
- **Forcing out the bidder's trump** — Medium and Hard defenders lead a suit a bidding-team player is known to be void in, using the cheapest card in that suit, so the bidder has to spend trump to win it
- **Protecting point cards on leads** — Medium and Hard bots lead a cheap card instead of a point card when a higher card in that suit is still out
- **Protecting point cards when following** — Medium and Hard bots follow with a cheap card when the top card in the suit hasn't been played yet
- **Shortening suits to create voids** — Medium and Hard defenders lead from short, pointless suits so they can trump that suit sooner; Hard bots also discard from their shortest pointless suit when they can't follow

### Bug Fixes
- **ROOK lead treated as trump** — a trick led with the ROOK now counts as a trump lead

---

## [v1.8.1] — 2026-03-28

### Bug Fixes
- **Difficulty buttons overflow seat cards in online lobby** — Easy/Medium/Hard buttons were wider than the seat card bounds at all screen sizes; fixed by making buttons share the full card width equally (`flex: 1`) and bumping the mobile card minimum width slightly

---

## [v1.8.0] — 2026-03-28

### Improvements
- **Simplified difficulty picker** — the bot difficulty selector in both the offline setup screen and the online lobby now shows three clear options (**Easy**, **Medium**, **Hard**) instead of five numbered levels (L1–L5); maps to the same underlying engine presets (1, 3, 5) so existing games are unaffected

---

## [v1.7.0] — 2026-03-28

### Bug Fixes
- **Lobby difficulty buttons overflow on mobile** — the L1–L5 difficulty picker buttons inside bot seat cards were overflowing the card boundaries and pushing the Start Game button off-screen on small displays; fixed with compact button sizing, tighter seat card padding, and mobile CSS overrides; the redundant room-code block inside the lobby view was also removed (it was already shown in the connecting view above)

---

## [v1.6.0] — 2026-03-26

### New Features
- **Difficulty badges in online play** — bot seats in the online game now show their difficulty label (e.g. "Expert") just like the offline game, so you always know what you're up against
- **Cardinal seat grid in online lobby** — the seat selection layout now mirrors the actual in-game table positions (South at top, North at bottom, East/West on the sides) with the room code badge at the centre; makes it much easier to choose your seat intentionally

### Bug Fixes
- **Last trick button missing in online play** — the 🃏 button in the score bar was wired up in offline but not online; it now works identically in both modes
- **Cards pushed down when trump picker opens (online, mobile)** — the trump selection panel was `position: static`, causing it to push the hand cards outside the overflow-hidden page container and clip them; fixed to `position: fixed` so it floats above the game table
- **Trump picker scrim too dark on tablet/desktop** — the semi-transparent overlay behind the trump picker was `rgba(0,0,0,0.80)`, making it hard for P4 to see the cards on larger screens; reduced to `rgba(0,0,0,0.55)`

---

## [v1.5.0] — 2026-03-25

### Improvements
- **Larger text on tablets and phones** — font sizes now scale fluidly from 16px on mobile up to 20px on iPad and desktop via `clamp()`, making the game significantly more readable for older users and on smaller screens
- **Bigger touch targets** — bid step buttons (−/+) enlarged from 36→44px; all bidding overlay buttons, the score bar history button, and online lobby seat buttons now meet the 44px touch-target minimum
- **Larger card sizes on tablet** — cards on iPad-sized screens bumped from 52×74px to 56×80px (matching the previous desktop size); desktop cards bumped to 60×86px
- **Larger badge text** — dealer, bid, and difficulty badges bumped from ~10px to 12–15px depending on screen size

### Bug Fixes
- **"You" label in online multiplayer** — when playing online and seated in any position other than P1, the trick area was incorrectly labelling the P1 bot's played card as "You"; the label now correctly follows whichever seat the human player occupies
- **Dark bidding overlay on mobile** — the full-screen scrim behind the bidding panel was `rgba(0,0,0,0.55)`, obscuring opponent bids visible on the game table; reduced to `rgba(0,0,0,0.25)` so the table remains legible while the panel still feels elevated

---

## [v1.4.0] — 2026-03-16

### New Features
- **View last trick** — a 🃏 button in the score bar lets you inspect the last completed trick at any time during the playing, scoring, or hand-result phases; shows all four cards played, the trump suit, and which player won the trick
- **Moon shot hand result display** — when a moon shot hand ends, the Points and Outcome columns are now shown in the hand result overlay instead of being hidden; the Outcome column displays clear labels ("Instant win", "Instant loss", "Reset to 0") so the stakes of a moon bid are always visible

---

## [v1.3.0] — 2026-03-16

### New Features
- **Per-seat bot difficulty** — the host can now set a different difficulty level (L1–L5) for each bot seat in the online lobby before starting a game; defaults to L3; picker appears on all empty/bot seats, host-only

### Bug Fixes
- **Play Again loop** — clicking Play Again on the online game-over screen was re-navigating back to the same finished game instead of returning to the lobby; fixed by gating the reconnect-guard effect on `lobbyPhase !== 'idle'`
- **Empty lobby seats not marked as bot seats** — difficulty pickers were not showing because empty lobby seats were tagged `isBot: false`; they are now correctly `isBot: true` since any empty seat becomes a bot at game start
- **Seat card layout** — cards were left-aligned on wide screens and clipped at 480–640px viewport widths; seat grid is now centered and the responsive stacking breakpoint raised to 640px

---

## [v1.2.0] — 2026-03-15

### Bot Improvements
- **Bid ceiling hard cap** — bots no longer bid above their computed ceiling in competitive auctions; previously bluff resistance could push bids 5–9 pts over ceiling causing unnecessary sets
- **Trump pull sequencing** — bidding team now leads lowest non-ROOK trump when pulling (probe cheaply rather than leading the ace into an opponent's higher trump)
- **ROOK preservation** — bot no longer burns the ROOK (20 pts) on a trick it could win with a cheaper trump card
- **Trick-10 defensive awareness** — defending team at tricks 7–8 now preserves ROOK as a trick-10 contest weapon; when only trump/aces remain, leads lowest non-ROOK trump instead of the ROOK

---

## [v1.1.0] — 2026-03-07

### New Features
- **Opponent hand display** — face-down card backs are now shown for all opponent hands, with correct rotation for side seats (East/West), so the table always looks like a real game in progress
- **Automatic misdeal handling** — if any player is dealt a hand with no point cards, the engine silently redeals with an alternate deterministic seed; players never receive an unplayable all-blank hand, and online multiplayer stays in sync

### Bug Fixes
- **BiddingOverlay mobile layout** — the bidding overlay now uses `position: fixed` on mobile so it renders as a true overlay instead of pushing game content down
- **Blank screen on reconnect** — the reconnecting splash text was invisible (`color: #555` on a dark background); fixed to use the correct `--color-text` token so the "Reconnecting…" message is always legible
- **Redirect loop on mid-game rejoin** — when the server sent `Welcome { phase: "playing" }` without a game state (e.g. during a race between the new and old socket), the client entered an infinite navigate loop between the lobby and game pages; fixed by falling back to `lobbyPhase: "lobby"` in that case so the client waits for a full state sync
- **Game not pausing on non-active-player disconnect** — if a player who was NOT the current active player disconnected mid-game, `gamePaused` was never set; the game would silently continue until it stalled on that player's turn; now `gamePaused = true` for any human disconnect during the playing phase
- **Reconnect race: `gamePaused` not cleared** — if a player's new connection arrived at the server before their old connection's `onClose` fired, the reconnect path was taken correctly but `gamePaused` could remain `true`; the reconnect path now always checks `disconnectedSeats` and clears `gamePaused` when all seats are filled
- **Blank screen from masked hand crash** — `useLegalCards` called `cardFromId("??")` on masked opponent cards, throwing an error that unmounted the component tree; fixed with early-return guards for masked hands
- **Duplicate React key warnings** — `CardHand` used `cardId` as the React `key` prop; masked opponent hands (all `"??"`) caused React to warn "Encountered two children with the same key" on every interaction; fixed by using the array index as the key instead

---

## [v1.0.0] — 2026-03-05

### New Features
- **Online multiplayer** — play with up to 4 real players over the internet via a shared room code
  - Create or join a room from the lobby; share the 6-character room code with friends
  - Each player sees their own hand face-up; opponents' hands are hidden
  - Player display names shown throughout: bidding overlay, score bar, trick area, result overlays, and game over screen
  - Seats rotate so your hand is always at the bottom regardless of which seat you occupy
  - Full reconnect support — rejoining with the same browser tab restores your seat and game state
- **Moon bidding lock** — once any player shoots the moon, the bidding overlay hides the numeric stepper so only additional ShootMoon declarations are possible
- **Moon scoring display** — Points and Delta columns are hidden in the hand result overlay when a moon shot occurred, avoiding misleading deltas

### Bug Fixes
- **Card visibility** — your cards are always fully visible; only opponents' face-down hands are hidden
- **Card dimming** — unplayable cards dim correctly; no cards are incorrectly dimmed when it is not your turn
- **You Win / You Lose** — online players seated East or West now see the correct win/lose outcome
- **Bot delay** — bot think-time delay now fires before the bot acts (not after), making pacing feel natural in online rooms
- **Trick linger race condition** — event batches arriving during the 1-second trick-completion linger are now queued and applied in order, preventing game state corruption

---

## [v0.4.3] — 2026-03-04

### Improvements
- **A11y: nest card screen reader label** — cards dealt from the nest now announce `" (from nest)"` in their `aria-label`, giving screen readers parity with the visual amber pip indicator added in v0.4.1

### Internal
- Removed dead `outcomeBadge` field and `OutcomeBadge` type from `HandHistoryRow` — was computed but never rendered; outcome display is derived from `bidMade`/`shotMoon`/`moonShooterWentSet` at the render layer

---

## [v0.4.2] — 2026-03-04

### New Features
- **Bot bid pacing** — bots now pause for the same `botDelayMs` delay during bidding that they use when playing cards, making the bidding phase feel more natural
- **Bidding overlay stays open** — the overlay no longer flashes closed between bids; it remains visible throughout the entire bidding round and closes only when bidding is complete
- **"Thinking…" indicator** — while a bot is deciding its bid, the waiting message changes from "P2 is bidding…" to "P2 is thinking…" with a subtle opacity pulse animation

---

## [v0.4.1] — 2026-03-04

### New Features
- **Nest card indicator** — during the discard phase, cards that came from the nest show a small amber pip (●) in the top-left corner so you can instantly tell them apart from your hand cards
- **Bid amount in NestOverlay** — the discard screen now shows the winning bid amount (and 🌙 if Shoot the Moon was called) so you know your target while choosing discards
- **Hand History table redesign** — 5-column layout: outcome icon (✓/✗), Bidder, Bid (with 🌙 for moon bids), NS score (cumulative + delta), EW score (cumulative + delta)

### Bug Fixes
- **Hand History EW column** — EW score column was blank due to `display: flex` applied directly to `<td>`; fixed by wrapping content in an inner `<div>`
- **Hand History dark theme** — modal now uses correct CSS surface/text tokens instead of hardcoded light colours

---

## [v0.4.0] — 2026-03-04

### New Features
- **Score History / Hand Log** — track every hand's outcome across the full game
  - 📋 history button in ScoreBar opens a full hand-log modal at any point during the game
  - **History tab** in the post-hand result overlay shows cumulative scores after each hand
  - **Hand Log section** on the Game Over screen shows the complete match history with a collapsible toggle
  - Each row shows: hand #, bid team, bid amount, points taken, outcome badge (Made / Set / Moon), and running NS/EW scores

---

## [v0.3.0] — 2026-03-04

### New Features
- **Simplified bidding UX** — quick-bid button (one-tap minimum bid) plus always-visible +/− stepper; no more "Bid more…" toggle
- **Winning bid badge** — HUD/ScoreBar now shows the winning bidder, bid amount, and 🌙 indicator post-bidding
- **Shoot the Moon blocked after numeric bid** — once you've placed a numeric bid you can no longer switch to Shoot the Moon (engine + UI enforced)

### Bug Fixes
- **Shoot the Moon instant win/loss** — moon-set is now an instant loss; moon-made from a positive score is an instant win; moon-made while in the hole resets the shooting team's score to 0 and play continues
- **Game-over reason display** — EW-bidder moon outcomes now display correctly (was re-deriving winner from NS assumption)
- **Race condition** — human could play a card during the 1-second bot trick-completion animation delay; now blocked at both store and engine layers
- **Bot bidding** — bots were bidding too aggressively (nearly every hand); ceiling cap on `bidWillingness()` now produces realistic bid ranges (120–165)

### Developer
- `window.__rookCheat.dealMoonHand()` console cheat for UAT of Shoot the Moon scenarios (dev build only)

---

## [v0.2.1] — prior release
