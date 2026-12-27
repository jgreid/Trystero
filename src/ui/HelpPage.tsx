// The help page (`?help`): how to use the cardroom, in plain words, for a
// player who has never used it and may not be at home with apps. One column of
// questions and short answers that names each control by the words on its
// button, so the answer can be followed with the page closed. The rules of a
// game are not here (Settings → Rules has them, per game); neither is what is
// stored and sent (docs/PRIVACY.md, and its short form in Settings → Save).
//
// A lazy chunk, off every table's path: the home screen's foot and
// Settings → Save link to it. When a control named here is renamed, rename it
// here (tests/ui/helpPage.test.tsx checks the names against the Settings tabs).

import type { ReactNode } from 'react';
import { REPO_URL } from './data/reportProblem.js';

/** One question and its answer. Exported for the test that checks the control names. */
export interface HelpItem {
  readonly q: string;
  readonly a: readonly ReactNode[];
}

const B = ({ children }: { readonly children: ReactNode }) => <strong style={{ color: 'var(--t-text)' }}>{children}</strong>;

export const HELP: readonly HelpItem[] = [
  {
    q: 'How do I start a game?',
    a: [
      <>
        The first screen lists the games. Choose one, read its short introduction, and press <B>Begin</B>. You play the bottom seat; the other
        seats are played by the computer (the “bots”).
      </>,
      <>
        The first time you sit down to a game it asks <B>First time?</B> Answer <B>I’m new</B> and it walks you through one hand, a step at a
        time. Answer <B>I know it</B> and it deals.
      </>,
      <>
        To change games, press <B>Games</B> at the top of the table (<B>Change game</B> on a wide screen). Your match is kept, and the
        first screen offers to continue it.
      </>,
    ],
  },
  {
    q: 'How do I play a card?',
    a: [
      <>
        On a phone or a tablet, touch a card to lift it, then touch it again to play it. Touch a different card to change your mind. With a
        mouse, one click plays the card.
      </>,
      <>
        A card that is dimmed cannot be played now, usually because you must follow the suit that was led. In a game with an auction the bids work the
        same way: touch once to see what the bid means, again to make it.
      </>,
      <>
        You can choose one touch or two in <B>Settings</B>, on the <B>Visual</B> tab, under <B>Playing a card</B>.
      </>,
    ],
  },
  {
    q: 'I played the wrong card. Can I take it back?',
    a: [
      <>
        Yes. A <B>Take back</B> button appears beside your cards right after you play, and when you play alone against the bots it is offered
        again at your next turn, a few times each hand.
      </>,
      <>On a daily deal only a slip of the finger can be taken back, in the moment after it, so that everyone plays the deal on equal terms.</>,
      <>A move that showed you something stays played: a card that laid the dummy down, a kitty picked up, a bid you called.</>,
    ],
  },
  {
    q: 'The writing is too small, or hard to see.',
    a: [
      <>
        Press <B>Settings</B>, then the <B>Visual</B> tab. <B>Text size</B> has <B>Large</B> and <B>Largest</B>. <B>Contrast</B> makes pale
        writing and thin lines stronger. <B>4 colours</B> prints clubs in green and diamonds in blue, so the four suits cannot be mistaken
        for one another.
      </>,
      <>
        Under <B>Table look</B> the same tab has the table by night or by day and two other tables, <B>Less motion</B> if the moving cards bother you, and <B>Sound</B>, which is
        off until you turn it on.
      </>,
    ],
  },
  {
    q: 'Where are the rules?',
    a: [
      <>
        Press <B>Settings</B>: the first tab, <B>Rules</B>, has the rules of the game on the table, how it is scored, and where the rules
        come from.
      </>,
      <>
        During a hand the bar across the top of the table says what you are trying to do. The score sheet stands beside the table on a
        wide screen, and behind the <B>Scores</B> button on a phone.
      </>,
    ],
  },
  {
    q: 'Can the table help me more, or less?',
    a: [
      <>
        Yes. In <B>Settings</B>, on the <B>Visual</B> tab, <B>Table help</B> has three levels. <B>Beginner</B> counts the cards that have been
        played for you; <B>Normal</B> and <B>Expert</B> leave more of the remembering to you.
      </>,
      <>
        The bots have three levels too, on the <B>Bots</B> tab: <B>Beginner</B>, <B>Standard</B> and <B>Expert</B>. Each seat can be set on
        its own.
      </>,
    ],
  },
  {
    q: 'How do I play with friends?',
    a: [
      <>
        On the first screen choose <B>Play with friends</B>, pick a game, and start a table. You are given a link: send it to your friends
        by message or e-mail. Whoever opens the link sits down at your table. Nobody needs an account or a password.
      </>,
      <>Seats nobody takes are played by bots.</>,
    ],
  },
  {
    q: 'What are the deals under “Today”?',
    a: [
      <>
        One deal a day of Bridge and of The Muted Horn. Everyone who plays that day gets the same cards. A card is filled until you have
        played it, then shows how you did. In Bridge you are scored against other tables playing those cards, so a poor hand played well
        still scores well.
      </>,
      <>Hearts and Spades have a daily hand too, scored the same way: pick the game, then <B>Today’s hand</B>.</>,
      <>Play on consecutive days and it keeps count; a friends’ board compares your week with your friends’.</>,
    ],
  },
  {
    q: 'Is my progress saved?',
    a: [
      <>
        Yes, by itself, in the browser you are using on this device. Nothing needs to be pressed. It is not saved anywhere else, so another
        phone or computer starts fresh.
      </>,
      <>
        To move your progress, or to keep a copy, press <B>Settings</B>, then the <B>Save</B> tab: <B>Save</B> gives you a file or a code,
        and <B>Restore</B> on the other device takes it.
      </>,
    ],
  },
  {
    q: 'Does it work without the internet?',
    a: [
      <>
        Playing against the bots does, once you have opened the cardroom on this device with a connection. A table with friends and the
        friends’ boards need the internet.
      </>,
    ],
  },
  {
    q: 'Something has gone wrong.',
    a: [
      <>
        Close the page and open it again: your match is kept and picks up where it stopped. If a notice offers a newer version, take it.
      </>,
      <>
        If it keeps happening, the error screen and the <B>Rules</B> tab of Settings have <B>report a problem</B>, which copies a short
        description you can paste into a message to whoever invited you.
      </>,
    ],
  },
  {
    q: 'What do you know about me?',
    a: [
      <>
        Very little. There is no account, no advertising and no tracking. Your play stays in your browser, apart from a table with friends,
        a daily result and a note you choose to send.{' '}
        <a href={`${REPO_URL}/blob/main/docs/PRIVACY.md`} target="_blank" rel="noreferrer" style={{ color: 'var(--t-gold-bright)', textDecoration: 'underline' }}>
          The privacy note
        </a>{' '}
        says exactly what.
      </>,
    ],
  },
];

export function HelpPage({ onLeave }: { readonly onLeave: () => void }) {
  return (
    <main
      aria-label="Help"
      style={{
        minHeight: '100dvh',
        background: 'var(--t-bg)',
        color: 'var(--t-text-2)',
        fontFamily: 'Outfit, sans-serif',
        fontSize: '1.125rem',
        lineHeight: 1.55,
        padding: '1.25rem 1.25rem 3rem',
      }}
    >
      <div style={{ maxWidth: '40rem', margin: '0 auto' }}>
        <button
          type="button"
          onClick={onLeave}
          className="t-hover-text"
          style={{ minHeight: 44, padding: '0 1rem', borderRadius: 999, border: '1px solid var(--t-gold)', color: 'var(--t-gold-bright)', background: 'transparent', fontWeight: 600, fontSize: '1rem' }}
        >
          ← Back to the cards
        </button>
        <h1 style={{ margin: '1.25rem 0 0.25rem', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontWeight: 600, fontSize: '2.25rem', lineHeight: 1.1, letterSpacing: 0, textTransform: 'none', color: 'var(--t-gold-bright)' }}>
          Help
        </h1>
        <p style={{ margin: 0 }}>How the cardroom works, in plain words. Words in bold are the words on the buttons.</p>
        {HELP.map(({ q, a }) => (
          <section key={q} style={{ marginTop: '1.75rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 700, lineHeight: 1.25, letterSpacing: 0, textTransform: 'none', color: 'var(--t-text)' }}>{q}</h2>
            {a.map((p, i) => (
              <p key={i} style={{ margin: '0.5rem 0 0' }}>
                {p}
              </p>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
