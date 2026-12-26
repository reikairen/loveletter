# Love Letter

An unofficial fan table for Love Letter, for two to six players, in a browser.

Love Letter is published by Z-Man Games. The ten portraits are original drawings of characters from The Legend of Zelda, which is Nintendo’s. This project is not affiliated with Z-Man Games or Nintendo, and it does not include the rulebook.

There are no accounts. The host opens a table, shares a four-letter code, and deals. A guest who drops out can sit back down in the same seat. If they stay away, the computer plays that seat.

## Play on this machine

```bash
npm install
npm start
```

Open `http://localhost:8792`. The port is `PORT` if you set it.

`GAME_ZONE_URL` and `GAME_ZONE_KEY` turn on the "Show in Game Zone" switch and send waiting tables there. Without both, nothing is sent.

`npm test` runs the rules and the room tests. `npm run smoke` plays a short game over a real socket.

## Deck

The full deck is the 21-card bag edition. The classic game, for two to four players, removes one Guard, both Chancellors, and both Spies. Favor to win is 6, 5, 4, 3, and 3 for two through six players.

The host chooses the cards before the deal. Court uses the original portraits. Microfilm uses the printed spy deck: Sleeper, Counterintelligence, Wiretap, Checkpoint, Safe House, Handler, Cipher Clerk, Double Agent, Ambassador, and Defector. The ranks are the same.

Practice a round plays the decisions in order: what to keep, what a look is worth, and when to spend it. On a real table, Remember this round keeps the looks, misses, and comparisons listed until the round ends. A fact says when it has gone stale.
