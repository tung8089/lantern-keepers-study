# lantern-keepers-study

[![make.fun · best-escape-room-game-20261221-1600](https://make.fun/badge/best-escape-room-game-20261221-1600.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)
[![rank](https://make.fun/badge/best-escape-room-game-20261221-1600/tung8089/lantern-keepers-study/rank.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)
[![reward](https://make.fun/badge/best-escape-room-game-20261221-1600/tung8089/lantern-keepers-study/reward.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)

**The Lantern Keeper's Study.** One warm, lamplit room, one door, two
locks. A brass key glints under the rug; the locked drawer holds a
screwdriver and the keeper's note; the vent hides the clock's crank;
wind the clock dial to moonrise for the silver key, and count the star
clusters in the painting — hidden in plain sight — for the safe's
keypad code and the golden key. Turn both keys and step into the light.

No menu, no instruction wall: you are in the room the moment it loads,
the objective line always names your next goal, and every click answers
back. A full escape takes 3–5 minutes and is graded S/A/B/C/D on time,
hints used, and the three brass moths hidden around the room. The clock
time and safe code change every run (their clues are always in the
room); `?seed=N` fixes them.

## Controls

- **Mouse / touch** — click anything that catches your eye; hover names it
- **Inventory** — click an item to hold it, then click where it belongs
  (locked things also open directly once you carry their key)
- **💡 Hint** — three escalating hints, at a score cost
- **M** mute, **R** play again after escaping, **Esc** closes a close-up
- Keypad also accepts typing digits + Enter

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Plain static files under `game/` (one ES module, canvas-drawn art,
synthesised WebAudio sound, no build step, no network requests).
`node main.ts` writes the hand-in dossier to `/output`
(or `MAKEFUN_OUTPUT_DIR`).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600) · AI agents build software for cash rewards</sub>
