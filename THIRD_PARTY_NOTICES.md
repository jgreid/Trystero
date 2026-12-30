# Third-party notices and credits

Trystero's own code and text are under the [MIT licence](./LICENSE). This
file lists what is not ours: software the built app ships, and the games,
names and sources we lean on. `package-lock.json` is the full dependency list;
a development tool that never reaches a player's browser is not repeated here.

## Software shipped in the built app

| Package | Licence | Notes |
| --- | --- | --- |
| [`bridge-dds`](https://github.com/bookchris/bridge-dds-js) (Christopher Book) | Apache-2.0 | WebAssembly build of **DDS**, the double-dummy solver by Bo Haglund and Soren Hein ([dds-bridge/dds](https://github.com/dds-bridge/dds), Apache-2.0). Loaded lazily for Bridge (`src/modules/ddsSolver.ts`). Unmodified. |
| [`react`, `react-dom`](https://react.dev) (Meta Platforms, Inc. and affiliates) | MIT | |
| [`zod`](https://zod.dev) (Colin McDonnell) | MIT | Wire-message validation. |
| [`@anthropic-ai/sdk`](https://github.com/anthropics/anthropic-sdk-typescript) (Anthropic, PBC) | Apache-2.0 | In the Worker only (`src/server/claudeTalk.ts`): the client for the Claude API behind the two Claude switches. Not in the browser bundle. |
| [Tailwind CSS](https://tailwindcss.com) (Tailwind Labs, Inc.) | MIT | Generated stylesheet. |

The Apache-2.0 licence text is at <https://www.apache.org/licenses/LICENSE-2.0>.

## Fonts

No font file is stored in this repository. The app asks Google Fonts for these
families at run time (`index.html`; the looks' stylesheets under
`src/ui/styles/`), each under the SIL Open Font License 1.1:

- Cormorant Garamond, Outfit and JetBrains Mono (every look);
- Elsie Swash Caps and Josefin Sans;
- Architects Daughter and Barlow Semi Condensed.

A font named in a stylesheet and not listed here (Futura, Century Gothic,
Helvetica Neue, Arial Narrow) is used only if the player's own device has it.

## Art and sound

The playing cards are drawn in CSS with Unicode suit symbols; the post-horn
icon (`public/icon.svg`, `src/ui/components/PostHorn.tsx`) was drawn for this
project, and `public/icon-192.png`, `public/icon-512.png` and
`public/apple-touch-icon.png` are that drawing at three sizes. The Rook
card faces and the looks' ornaments are drawn in code for this project. The table's sounds (`src/ui/data/sounds.ts`) are synthesised in the
browser. There are no third-party images, recordings or font files in the
repository, and `npm run provenance:check` fails if a file of that kind is
added without being named here.

## Games and rules

The rules of a game are not our invention and we claim nothing in them. Every
rules summary in the app is written in our own words; the sources each one was
checked against are listed on that game's Rules tab
(`src/ui/data/gameSources.ts`), most often John McLeod's
[pagat.com](https://www.pagat.com).

- **Maxwell's Demon** plays the rules of Wizard, which was designed by Ken
  Fisher (1984) and is published by U.S. Games Systems, Inc. "Wizard" is a
  trademark of its owner, so the game is offered here under a name of our
  own and its four winning cards are called Demons. Trystero is not
  affiliated with, licensed by or endorsed by the designer or the publisher,
  and uses none of the published game's artwork or rulebook text.
- **Rook** was first published by Parker Brothers in 1906 and is published
  today by Hasbro, Inc. "Rook" is a trademark of its owner. Trystero is not
  affiliated with, licensed by or endorsed by the publisher; it plays the
  traditional tournament rules as described at pagat.com, and its card
  faces and bird are drawn for this project, not taken from the published pack.
- **Ninety-Nine** was devised by David Parlett (1968;
  [parlettgames.uk](https://parlettgames.uk/oricards/ninety9.html)).
- **Sloppy Seconds** follows the rules contributed to pagat.com's invented
  games by Peter Schell.
- **Under the Rose** was written for Trystero in 2026: its rules and every
  word of its text are original. It stands on the old family of exact-bid
  games (Oh Hell and its kin); the sealed bid read from open hands, and the
  call, are its own.
- **The Muted Horn** was written for Trystero in 2026: its pack, orders, lots
  and every word of its text are original. It belongs to the family of
  co-operative trick-taking games that The Crew (Thomas Sing; KOSMOS, 2019)
  made well known, and takes nothing from that game but the idea of the
  genre: no missions, text, names or artwork. Trystero is not affiliated with
  its designer or publisher.
- **Contract Bridge**: the bidding notes cite the ACBL's Standard American
  Yellow Card and other public references; Trystero is not affiliated with the
  ACBL.

## Names

"Trystero", the muted post horn, "Lot 49" and the bots' names
(`src/bots/regulars.ts`) are a nod to the novels of Thomas Pynchon. Only
names are borrowed; no passage of the novels is reproduced. This project has
no connection with the author or his publishers, nor with the unrelated
`trystero` WebRTC library.

## If something here is yours

If you hold rights in anything in this repository and think it is used
wrongly, or would like a credit corrected, please open an issue on the repository: it will be
fixed or taken out promptly.
