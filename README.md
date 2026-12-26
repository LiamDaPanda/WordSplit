# WordSplit

**Live: https://liamdapanda.github.io/WordSplit/**

An Add to Home Screen vocabulary app for the **Upper Level SSAT**. It breaks a
word into its prefix, root and suffix, shows what each piece means, and then
drills the words the way the test asks about them.

> **incredulous** = `in-` (not) + `cred` (to believe) + `-ulous` (tending to)

Learn `cred` and you get *credible*, *credence* and *credulity* nearly free.

No account, no tracking, no build step. After one visit it works offline.

## Installing on an iPhone

1. Open the link above in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.

## Install it as an iPhone app (.ipa)

The same app also builds as a native one, for iOS 16.4 or later.

1. Open the **Actions** tab on GitHub, pick **iOS app**, open the latest run and
   download **WordSplit-ipa**. Unzip it to get `WordSplit.ipa`.
2. On a computer, use [Sideloadly](https://sideloadly.io) or
   [AltStore](https://altstore.io) to put it on the phone. They sign it with your
   own Apple ID.
3. On iOS, turn on **Developer Mode** (Settings, Privacy & Security) and trust your
   Apple ID (Settings, General, VPN & Device Management).

With a free Apple ID the app stops opening after 7 days, until it is installed
again. The native app and the website keep separate progress.

The code is in `ios/`. `.github/workflows/ios.yml` builds it and tests it in the
simulator.

## What's in it

| | |
|---|---|
| Study list | 4,884 SSAT words |
| More words it can define | 2,354 written for the app, 11,684 from WordNet |
| Word parts | 93 prefixes, 439 roots, 135 suffixes |
| Synonym questions | about 1,000 words have one |
| Analogies | 25 relations, 388 hand-written pairs |

**Today.** One button starts the right session: words you are about to forget,
plus new ones at your level. Below it are your week, an estimate of how many of
the words you know, and the word parts and mix-ups that keep catching you.

**Practice.** Synonyms and analogies in the SSAT's five-choice form, six ways to
learn words and parts, and a **practice test**: 30 synonyms, 30 analogies, 30
minutes, a quarter point off for a wrong answer. Skip, mark and change answers.
The test survives closing the app, and it ends when time runs out. It reports a
raw score only. The real scaled score depends on the form you sit, so the app
does not make one up.

**Play.** Three games over the same words.

**Explore.** Split any word, find how two words are related, browse the list, or
browse the word parts. A misspelling gets a suggestion.

**Settings.** Session length, daily goal, time per question, theme, and your own
memes, which stay on the device.

## How it decides what to ask

`js/store.js` keeps a memory estimate for each word using
[FSRS](https://github.com/open-spaced-repetition/fsrs4anki) 4.5 with its default
settings. Each answer moves the estimate, and *how* you answered counts: typing a
word from memory says more than picking it from four, and a slow answer says less.

`js/smart.js` plans sessions. Fading words come first, but at least a quarter of
a session is new. New words are chosen by how often you already know words that
rare, with a nudge for words sharing a root you have been getting right. A missed
word returns a few questions later.

Wrong answers are chosen to be tempting but fair: words you have confused with
this one, its opposite, words that look like it. Anything a dictionary treats as
close in meaning is excluded.

## The splitter

`js/splitter.js` searches for ways to take a word apart, and scores them with
weights learned from 766 words split by hand (`js/weights.js`). One of the
readings is always "this word does not come apart". Evidence includes whether
the parts turn up in other words, whether what is left is a real word, and
whether the parts' meanings appear in the definition.

`node tools/evaluate.js` measures it on words it was not trained on (five-fold):

| | |
|---|---|
| Words that come apart, split exactly right | 82% |
| Words that should be left whole, left whole | 75% |
| Overall | 81% |

So about one unfamiliar word in five is split differently from how a person would
do it. Earlier versions of this file claimed 85% "coverage", which counted
nonsense like `fath + er`. Measured the same way, that version left only 25 of 141
whole words alone.

If a split looks wrong, tap **Show other readings** and pick the right one. That
word keeps your answer, and similar words shift with it.

## How it looks

The app is a test paper, and a chalkboard in dark mode. `css/styles.css` keeps to
four inks. Green is the printed form. Graphite is what you fill in. Red pen is the
marking. Highlighters are only for word parts: pink prefix, yellow root, blue
suffix. `js/ink.js` draws the marks and makes the sounds from scratch, so there are
no sound files. With Reduce Motion on, nothing moves.

## Memes

Every answer gets one of 43 photos with a caption: Grumpy Cat, Serious Cat, the
monkey selfie, Moo Deng, a doge, pandas, capybaras and friends. All come from
Wikimedia Commons under licences that allow sharing (public domain, CC0, CC BY,
CC BY-SA). Settings lists each author, licence and source. The app crops the
photos and adds the captions, and each captioned version is shared under its
photo's licence. You can add your own, or turn them off.

Drake, Distracted Boyfriend and the like are missing on purpose: someone owns
those pictures and has not licensed them for this.

To change the set, edit the list in `tools/fetch-memes.py` and `js/memes.js`.
The script refuses licences that do not allow redistribution.

## Working on it

```sh
python3 -m http.server 8000          # then open http://localhost:8000
node --test tests/logic.test.js      # splitter, memory, questions, assets
node --test tests/browser.test.js    # the real app; needs Playwright
```

For every release, raise `VERSION` in `sw.js` and the matching `?v=` in
`index.html`. A test fails if they differ, or if a file is missing from the
offline list.

After changing word parts, scoring or hand-made splits, run `node tools/train.js`
and then `node tools/evaluate.js`. New word parts go at the end of their list,
because learned weights refer to them by position.

To rebuild the WordNet files:

```sh
npm pack wordnet-db && tar xzf wordnet-db-*.tgz
node tools/build-lexicon.js package/dict
```

```
js/app.js              screens and study sessions
js/test.js             the practice test
js/ssat.js             writes synonym and analogy questions
js/smart.js            what to ask next, and which wrong answers to offer
js/store.js            settings, progress, the memory model
js/splitter.js         takes words apart
js/learn.js            learns from your corrections, on the device
js/lexicon.js          synonyms, opposites, suggestions
js/analogy.js          how two words are related by their parts
js/game.js             the three games
js/ink.js              pencil, pen, stickers, the cut, sounds
js/memes.js            captions, photos and credits
js/data/               word lists, WordNet data, the analogy bank
tools/                 training, measuring, and fetching data and photos
```

GitHub Pages serves `main` as it is. Do not add a deploy workflow: one that uses
the `pages` concurrency group cancels the built-in build.

## Credits

Synonyms, opposites and the extra definitions come from
[WordNet](https://wordnet.princeton.edu/) 3.1, © Princeton University, under the
licence in `licenses/WORDNET.txt`. The fonts (Besley, Libre Franklin, Nanum Pen
Script, Anton) are under the SIL Open Font License, in `licenses/FONTS.txt`. Photo credits are in the app's Settings.

The word lists were put together for this app. They are not an official SSAT list,
and the app is not connected to the test's makers.
