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
| [Tailwind CSS](https://tailwindcss.com) (Tailwind Labs, Inc.) | MIT | Generated stylesheet. |

The Apache-2.0 licence text is at <https://www.apache.org/licenses/LICENSE-2.0>.

## Fonts

Cormorant Garamond, Outfit and JetBrains Mono are loaded from Google Fonts at
run time and are not stored in this repository. Each is under the SIL Open
Font License 1.1.

## Art

The playing cards are drawn in CSS with Unicode suit symbols; the post-horn
icon (`public/icon.svg`, `src/ui/components/PostHorn.tsx`) was drawn for this
project. There are no third-party images or sounds in the repository.

## Games and rules

The rules of a game are not our invention and we claim nothing in them. Every
rules summary in the app is written in our own words; the sources each one was
checked against are listed on that game's Rules tab
(`src/ui/data/gameSources.ts`), most often John McLeod's
[pagat.com](https://www.pagat.com).

- **Wizard** was designed by Ken Fisher (1984) and is published by U.S. Games
  Systems, Inc. "Wizard" is a trademark of its owner. Trystero is not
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
- **Contract Bridge**: the bidding notes cite the ACBL's Standard American
  Yellow Card and other public references; Trystero is not affiliated with the
  ACBL.

## Names

"Trystero", the muted post horn and the bots' names are a nod to the novels of
Thomas Pynchon. This project has no connection with the author or his
publishers, nor with the unrelated `trystero` WebRTC library.
