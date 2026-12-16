# Darts game

A home darts scorer. Tap where each dart landed on the on-screen board (camera detection is planned later).

- Games: 301/501/701 with checkout hints, Cricket, Around the Clock, Killer
- Big-screen view for a TV or projector
- Live AI commentary (Claude) read out by an ElevenLabs voice. Two commentators: Dez Harlow (classic TV darts) and Tam Ballantyne (Edinburgh comedy roast, with a Mild or Filthy setting)

## Keys

Open **Settings** in the app and paste your Claude API key, ElevenLabs API key and voice IDs.
They are stored only in that browser's local storage. Never commit keys to this repository.

## Files

- `engine.js`: game rules, pure logic. Input is a list of events: `{t:'dart', seg, mult}` and `{t:'next'}`.
- `voices.js`: commentator characters. Add an entry to add a voice.
- `index.html`: the app.
