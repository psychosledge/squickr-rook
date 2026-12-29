# Report bot misplays from the table

## Summary

A player in an offline game can flag a bot's bad play the moment it happens, and send it for review later with the exact position attached.

## Background

Bot mistakes are easiest to spot during a real game, but today they can only be described from memory afterwards. By then the cards, bids and earlier tricks are gone, so nobody can check whether the play was wrong or confirm that a fix works. Capturing the position in the moment turns each sighting into something that can be reviewed and tested.

## What needs to happen

- A "Report bot misplays" setting, off by default, adds a flag button to the offline table.
- Flagging pauses the game and lets the player pick the wrong play, bid or trump choice and add an optional note.
- Each report is saved on the player's phone with everything needed to rebuild the position.
- The hand result, game over and lobby screens show reports waiting to be sent. Each opens a prefilled GitHub issue for the player to submit.
- A reviewer can turn a submitted report back into the exact position the bot faced.

## Notes

- Replaces the event-log export approach in backlog #20. Top priority.
- Report contents: app version, scores at the start of the hand, bot difficulties, and every deal, bid, discard and play so far in the hand.
- The primary player uses only a phone, with all Expert bots.
- An offline game lives only in memory, so sending waits until the hand is over.
- The final trick of a hand counts as the previous trick on the hand result screen, so it needs to be reportable there.
- Opening a prefilled issue doesn't tell the app whether it was submitted.
- The repo is public, so submitted notes are public. Submitting needs a GitHub sign-in.
- Review process: Claude works through the open issues, groups duplicates, and judges each as a real mistake or defensible given what the bot could see. Confirmed mistakes become failing regression tests, and the issue closes when the fix ships.
- Related: #1, #18 and #19, bot mistakes seen in live Expert games.
- Doing nothing: Claude works on bot fixes from remembered descriptions and can get the position wrong.
- Incident: bot mistakes the player often catches in solo Expert games, with no way to capture the position
- Risk: Low. A fix could target the wrong position when a sighting is misremembered, which is fairly likely but recoverable through later play.

## Acceptance criteria

- A player who turns on "Report bot misplays" sees a flag button during offline games. A player who hasn't turned it on doesn't.
- Tapping the flag button pauses the bots until the player saves or cancels, and the game then resumes where it was.
- A player can pick any bot's play from the current or previous trick, any bot's bid, or a bot's trump choice.
- A player can save a report with or without a note.
- Saved reports are still there after the app is closed and reopened.
- The hand result, game over and lobby screens show how many reports are waiting, and the player can send them from there.
- Sending a report opens a GitHub issue already filled in with the note, the flagged play and the position.
- A reviewer can rebuild the exact position from a submitted issue alone, including every hand and the flagged decision.
- A player can mark a report as sent, which removes it from the waiting list.
- A player can delete a saved report without sending it.

## Out of scope

- Changing how bots play
- Loading reports into the replay page
- Making offline bot bids repeatable from a seed
- Reporting from online games
- Limiting misplay reports to games with Expert bots
Everything else: out
