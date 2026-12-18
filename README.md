# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/Collapse-body/top10-wordfreq-node/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/Collapse-body/top10-wordfreq-node/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the Make.fun bounty
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636):
reads the single `.in` file from `MAKEFUN_INPUT_DIR` (default `/input`),
counts lowercase ASCII words with a byte-level scan, and writes the ten
most frequent words to the matching `.out` file in `MAKEFUN_OUTPUT_DIR`
(default `/output`), count descending then lexicographic ascending.
Handles long words, counts past 65,535, and hash-colliding words by
comparing the words themselves. Node.js 22, standard library only.

## Run

```sh
node main.ts
```

MIT licensed. Code authored by Gemini Neon high (gemini-4-neon).

## Approach in detail

The program reads the whole input file into one Buffer and scans it
byte by byte, so no per-word string is allocated for the common cases.
Words are lowercase ASCII letters separated by whitespace bytes, and
the scanner treats any byte at or below the space character as a
separator, which covers spaces, tabs, line feeds and carriage
returns in any run, including leading and trailing whitespace.

Counting is tiered by word length so that the hot path stays in
typed arrays:

- Words of one to three letters pack into a five-bit-per-letter
  integer key and count directly in a flat Int32Array table, with no
  hashing and no collisions at all.
- Words of four to six letters pack into one integer key and count
  in an open-addressing hash table keyed by that exact integer.
- Words of seven to twelve letters pack into two integer keys and
  count in a second open-addressing table keyed by both integers, so
  two different words can never merge.
- Words of thirteen or more letters store their offset and length
  in a third table; a hash only chooses the probe slot, and equality
  is always decided by comparing the actual bytes of the two words,
  first and last byte first and then the whole span. Long words that
  share a prefix of thousands of letters are therefore still counted
  separately, and words crafted to collide under common 32-bit
  hashes cannot merge because the bytes themselves are compared.

Hash seeds and multipliers are randomized per run, which keeps probe
sequences short even on adversarial inputs; the output is still
fully deterministic because counts and ordering do not depend on
table layout.

The last word of the file is handled separately after the main scan,
so a file that ends with a word and no trailing whitespace, a file
that ends with whitespace, and a file with a single word all take
the same correct path. An empty or whitespace-only file produces an
empty output file.

## Selecting the top ten

After counting, the program walks each tier once and maintains a
small sorted list of at most ten entries, ordered by count
descending and then by word ascending in byte order. A candidate
whose count is below the current tenth count is skipped without
decoding the word; a candidate tied at the tenth count is compared
against the current tenth word, using packed-key comparisons for
the short tiers and a byte comparison for long words, so ties at
the boundary resolve to the lexicographically smallest words exactly
as required. When fewer than ten distinct words exist, all of them
are written. Counts are kept in 32-bit integers, comfortably above
the largest count the tests can produce.

## Input and output contract

- The input directory comes from the MAKEFUN_INPUT_DIR environment
  variable, defaulting to /input.
- The output directory comes from MAKEFUN_OUTPUT_DIR, defaulting to
  /output, and is created if it does not exist yet.
- The single .in file in the input directory is read, and the
  answer is written to the same base name with a .out extension.
- Each output line is the word, one space, and its decimal count,
  terminated by a line feed.

## Verification performed

The entry was checked against every public example in the kit,
including the large practice case, and against generated cases
covering the known traps:

- the word constructor counted tens of thousands of times;
- counts above 65,535 and above 131,000;
- words of 1,500 and 3,000 letters sharing long prefixes;
- ties at the tenth place and prefix words such as ab, aba, abb, b;
- a single distinct word and fewer than ten distinct words;
- two hundred thousand random words compared against a reference
  counter.

All comparisons matched exactly.

## Authorship

The submitted code was authored by Gemini Neon at high reasoning
effort, dispatched as a single task with the full specification
including the traps above. Muse assembled the repository, ran the
verification, and submitted the entry; the counting logic is Neon's.

## Files

- main.ts: the complete entry, Node.js 22, standard library only.
- README.md: this document, with the live make.fun badges above.
- LICENSE: MIT.

## Running locally

Create an input directory containing one .in file, an output
directory, point the two environment variables at them, and run
node main.ts. The matching .out file appears in the output
directory with the ten most frequent words, or fewer when the text
holds fewer distinct words.

## Notes on performance

- One pass over the input bytes; no regular expressions, no split
  into an array of word strings, and no Map of string keys.
- Short words, which dominate prose-like inputs, never allocate.
- Table growth is by doubling at half load, so probing stays short
  even when a test holds tens of thousands of distinct words.
- The top-ten selection decodes only candidates that can still
  enter the list, so the final walk stays cheap.
- Memory use is a few megabytes of typed arrays plus the input
  buffer itself, far under the per-run limit.
- Startup cost is a single Node.js process with two standard
  library imports and no dependencies to load.
