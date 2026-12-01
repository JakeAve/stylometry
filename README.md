# Stylometry

Paste in a text and see where its style falls on a set of measurable axes,
compared with a fixed reference corpus of very different writing.

Status: the first pass is built on reference corpus version 1 (135 chunks).
The design was checked against the literature in November 2026.

## Goal

For any text, show:

1. **How it writes**: a radar chart of interpretable style features.
2. **What it sounds like**: a 2-D map that places it among reference texts
   by function-word similarity.
3. **Flags**: separate scores for archaic English and sentence-initial "And".

Reference sources: historical texts (before 1800, including a sample of the
King James Bible), books (about 1800 to 1930), news and articles, blogs, and
AI-generated prose.

## How it works

1. **Clean.** Strip boilerplate (navigation, comments), verse numbers and
   headings. Normalize quotes and dashes, after marking quoted spans.
2. **Tokenize.** A word is `/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu`, lowercased:
   an apostrophe joins (`don't`, `o'er`) and a hyphen splits (`to-day` is two
   words). Conventions differ between tools, so this rule is frozen with the
   corpus.
3. **Chunk.**
   - Map: 2,000-word segments, close to the length of a pasted text.
   - Radar: whole text, or the same chunks.
   - Plot each chunk as its own point, so a source shows up as a cloud and
     you see its spread, not just its average.
4. **Measure.** Count each feature, as a rate per 1,000 words where a rate
   makes sense.
5. **Normalize.** Convert each feature to a z-score against the reference
   corpus: `z = (value − corpus mean) / corpus std`. The mean and std come
   from the reference chunks only, so a new text never shifts them. On the
   radar, 0 is typical and ±2 is very unusual.
6. **Plot.** Draw the radar, the flags panel and the map.

Everything in the first pass runs in the browser on tokenization and word
lists. No POS tagger, no parser, no backend.

## Reference corpus

- Use a balanced pool across all five source types, about 54k words each, cut
  into 2,000-word chunks. That gives 27 points per type. The earlier
  plan of 10–20k words in 5,000-word chunks gave 2–4 points per type, too few
  for a standard deviation or a cloud.
- Keep chunk counts equal across types, or the largest type sets the mean,
  the std and the map's axes.
- **Freeze it before comparing.** z-scores and Delta both depend on what is
  in the reference set. [Proisl et al. (2018)](https://aclanthology.org/L18-1523.pdf)
  saw accuracy swing by as much as 20 percentage points with the choice of
  comparison texts, for every method they tested, not only Delta.
- The King James Bible is not its own source type. A sample of it sits among
  the historical texts, capped at 10k words like any other text. It is a
  translation, so it shows its translators' 1611 English, not the original
  authors.
- AI prose: two model families across a grid of prompts and topics, so it
  measures more than one prompt. Claude (opus, run as Claude Code subagents)
  gives 13 chunks and free ChatGPT on the web (gpt-5.6-luna) gives 14, pooled
  into the one ai type. Two families are still few; more would widen the cloud.
- Historical texts and books both come from Project Gutenberg, split by
  period: prose from before 1800, and novels and non-fiction from about 1800
  to 1930, where the public domain ends. Use several authors in each.
- That leaves no long-form human prose after 1930. Modern human writing is
  represented only by news and blogs.

## Radar axes

First pass. All eight need only the tokenizer and word lists. Every axis
passed the correlation check on the 135 reference chunks; the largest |r|
between two axes is word length against involvement (−0.63).

| #   | Axis                   | Measure                                                                                                                                              | Evidence                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Sentence length        | Mean words per sentence, z-scored on its log                                                                                                         | Standard feature since Yule (1939). Lengths are roughly lognormal, so the raw mean is driven by the tail ([Covington](https://www.covingtoninnovations.com/mc/8570/TextStatistics.pdf))                                                                                                                                                                                                                                |
| 2   | Word length            | Mean letters per word, skipping numbers and URLs                                                                                                     | Loads −.58 on Biber's Dimension 1, informational side ([loadings table](https://www.uni-bamberg.de/fileadmin/eng-ling/fs/Chapter_21/23DimensionsofEnglish.html))                                                                                                                                                                                                                                                       |
| 3   | Vocabulary richness    | MATTR with a 100-word window; no value below 100 words                                                                                               | Usual windows are 50 or 100. MATTR can compare texts of different lengths, but it measures local diversity, and [Bestgen](https://perso.uclouvain.be/yves.bestgen/images/RMAL24.pdf) prefers HD-D for a whole-text view. McCarthy & Jarvis (2010) advise using several indices                                                                                                                                         |
| 4   | Comma rate             | Commas per 1,000 words                                                                                                                               | Punctuation frequencies are among the most common stylometric features ([Lagutina et al. 2019](https://www.hse.ru/data/2021/11/25/1448867181/6.2019-A%20Survey%20on%20Stylometric%20Text%20Features.pdf)); JGAAP and writeprints-static ship them                                                                                                                                                                      |
| 5   | Involvement            | _I, me, my, mine, myself, we, us, our, ours, ourselves, you, your, yours, yourself, yourselves, thou, thee, thy, thine, thyself, ye_ per 1,000 words | Biber Dimension 1: second person loads .86, first person .74. Pronoun forms follow [Nini's MAT](https://raw.githubusercontent.com/andreanini/multidimensionalanalysistagger/master/Manual.pdf)                                                                                                                                                                                                                         |
| 6   | Third-person reference | _he, she, they, him, her, them, his, their, himself, herself, themselves_ per 1,000 words                                                            | Biber Dimension 2, loading .73. Past tense (.90) is the other half of narrativity and is in reserve below                                                                                                                                                                                                                                                                                                              |
| 7   | Contraction rate       | _n't, 'll, 're, 've, 'm, 'd_ forms per 1,000 words, plus _'s_ only after _it, that, he, she, there, here, what, who, let_                            | Biber Dimension 1, loading .90. The _'s_ rule is our own, to keep possessives out                                                                                                                                                                                                                                                                                                                                      |
| 8   | Rhythm                 | Std of log sentence length; no value below 40 sentences                                                                                              | Not established stylometry. One study reports a variation score of 0.33 for human arXiv abstracts against 0.18–0.31 for two small models ([arXiv 2507.10475](https://arxiv.org/html/2507.10475v1)), and defines the score two different ways. [arXiv 2308.09067](https://arxiv.org/abs/2308.09067) shows a histogram only. Promoted from reserve: its \|r\| with every other axis is at most 0.48 (word length, −0.48) |

Involvement uses the whole text. The rate outside quoted speech is shown as
a secondary number, because the KJV has no quotation marks and its speech
cannot be removed while the NIV's can. Egbert & Mahlberg (2017) split
Dickens's novels at quotation marks and found speech and narration far apart
on Dimension 1.

**In reserve.** These are measured and can replace an axis that fails the
correlation check.

| Axis                  | Measure                                                                                       | Why it waits                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nominalization        | Words ending _-tion, -ment, -ness, -ity_ and their plurals, per 1,000 words, minus a stoplist | Biber's definition ([corpora docs](https://rdrr.io/cran/corpora/man/BNCbiber.html)) counts nouns and loads on Dimension 3. Without a stoplist the KJV scores on _city, nation, generation, wilderness, witness, garment_. Build the stoplist from the top 50 matches per source type. Stays in reserve: word length against nominalization is r = 0.79                                         |
| Past tense            | Irregular preterites (_went, came, saw, spake, begat_) plus _-ed_ words not after _have/be_   | Biber Dimension 2, loading .90. A word list is a rough stand-in for a tagger; validate it once offline against spaCy on the frozen corpus. Not needed on the radar; third person against past tense is r = 0.64, under the threshold                                                                                                                                                           |
| Function-word density | Tokens in the map's closed word list, per 1,000 words                                         | Function words are the best-validated feature family ([Stamatatos 2009](https://www.clips.uantwerpen.be/~walter/educational/material/Stamatatos_survey2009.pdf), [Koppel et al. 2009](https://u.cs.biu.ac.il/~koppel/papers/authorship-JASIST-final.pdf)). Collapsing the profile to one density number is our simplification. Left the radar: word length against function words is r = −0.82 |

**Dropped: stance** (hedges minus boosters).
[Hyland (1998)](https://jolantasinkuniene.wordpress.com/wp-content/uploads/2014/03/hyland-boosting-hedging-and-the-negotiation-of-academic-knowledge-1998.pdf)
lists his 180 items in one alphabetical appendix without labelling them as
hedges or boosters, checked every hit by hand, and reports two separate
rates (14.60 hedges and 5.88 boosters per 1,000 words). We found no source
that uses a difference score. If it comes back, it is two rates from short
unambiguous lists with no modals.

Before keeping any axis, check its correlation with the others on the
reference corpus and drop one of any pair above about 0.7. On the 135
reference chunks two pairs failed: word length against function-word density
(−0.82), so function-word density, the later of the two, left the radar, and
word length against nominalization (0.79), which keeps nominalization in
reserve. Contractions against involvement, the other pair we watched, came
to 0.49. No axis was swapped for lack of spread: the most zeros on any axis
is contractions, 0 in 24% of chunks. Flesch–Kincaid is left out because it
is a linear combination of sentence length and syllables per word.

Two limits on what the radar means:

- Surveys find sentence length, word length and vocabulary richness weak for
  telling authors apart within one genre
  ([Juola 2008](https://www.clips.uantwerpen.be/~walter/educational/material/fnt-aa.pdf),
  Koppel et al. 2009). This tool describes register and period across very
  different sources, which is a different task, but these axes will not
  separate similar sources.
- These are related features, not Biber dimension scores. Dimension 1 alone
  has 28 features. Real multidimensional analysis needs a tagger and his full
  feature set (see [MAT](https://sites.google.com/site/multidimensionaltagger/about)).

## Flags panel

Kept off the radar so they don't dominate its shape.

**Archaism**

- Rate per 1,000 words from a word list: _thee, thou, thy, thine, thyself,
  ye, unto, hath, doth, hast, dost, shalt, saith_, plus the pairs _thou art_
  and _art thou_. Bare _art_ is out because it is also the modern noun. Skip
  _ye_ before _olde_.
- Words ending _-eth_, minus a small stoplist (_teeth_, names such as
  _Elizabeth_ and _Seth_, ordinals such as _twentieth_). Count _-est_ only
  next to _thou_, since the suffix alone also catches _best_ and _interest_.
- This measures Early Modern English, not the Bible as such. Shakespeare will
  score high too. There is no established archaism index to copy.

**Paratactic "And"**, shown as its own number.

- Rate of sentence-initial "And": strip verse numbers, then count "And" only
  at the start of the text or after `.`, `?` or `!`. Use the same rule for
  every source.
- The KJV has 12,846 capitalised "And", about 16,229 per million words,
  against 4,048 in spoken and 263 in academic American English
  ([Language Log](https://languagelog.ldc.upenn.edu/nll/?p=1876)). That count
  includes capitals at the start of verses that continue a sentence. Under
  the rule above the whole KJV measures 14.03 per 1,000 words, about 14,030
  per million.
- In Greek, 410 of the 678 verses in Mark begin with _kai_
  ([source](https://catholic-resources.org/Bible/Mark-Literary.htm)).
- This is parataxis, a feature of translation from Hebrew and Greek, not of
  old English. Plain modern prose can score here too.

**Dropped: 2024 LLM-marker vocabulary** (November 2026). It mostly measured
function words and was a side quest.

Deferred until there is a parser: the grammatical features in
[Reinhart et al. (PNAS 2025)](https://arxiv.org/html/2410.16107). GPT-4o
uses present participial clauses at 5.3× the human rate, nominalizations at
2.1× and agentless passives at about half. The 2–5× range across
instruction-tuned models is for participial clauses only, and the 93–98%
accuracy is for one model against humans (their seven-way classifier reached
66%). They counted these on a dependency parse.

This panel shows word choice, never a verdict. Detectors flagged 61% of
non-native speakers' TOEFL essays as AI on average, and 97.8% were flagged by
at least one detector
([Liang et al. 2023](https://arxiv.org/html/2304.02819)).

**Left out on purpose**

- **Em-dash rate.** It depends on the era and the model. _Jane Eyre_ uses
  about as many as GPT-4.1, and newer OpenAI models use few while Claude
  models still use many.
- **Transition words** (_however, moreover_). The evidence is weak:
  Reinhart et al. found conjuncts near the human rate.
- **Perplexity.** Memorized texts read as machine-written. The US
  Constitution scored as the most machine-like of 11 famous texts in
  [Binoculars](https://arxiv.org/html/2401.12070).

## Map

- **Features:** relative frequencies of 150–200 function words, z-scored
  against the reference chunks.
- **Word list:** average relative frequency within each source type, take
  the top 300 or so across types, then prune once by hand to closed-class
  words and auxiliaries. Keep pronouns and archaic forms (_thou, unto,
  hath_). A pooled top-1,000 list would admit _lord, god, israel_ and news
  topics, and the map would then show topic.
- **Why not 1,000 words:** Schöch (2013) found author dominant in frequency
  ranks up to about 1,150 and genre taking over past about 1,650, using
  sliding 100-word windows over 32 French plays
  ([paper](https://zenodo.org/records/10912784)). That cut-off protects an
  author signal from genre. Here register and period are the signal.
- **Distance:** Cosine Delta, the best and most robust Delta variant
  ([Evert et al. 2015](https://aclanthology.org/W15-0709.pdf)). Evert et al.
  (2017) traced the gain to vector normalization. "Nearest sources" are
  computed with it in full dimension, not read off the 2-D map.
- **Plot:** PCA on z-vectors scaled to length 1, fitted offline on the
  reference chunks. For unit vectors, squared distance is `2(1 − cos)`, so
  this is the flat view of Cosine Delta. Plain PCA on z-scores would show the
  less robust quadratic Delta instead. Show the variance the two axes
  explain.
- **Placing a new text:** `z = (f − μ) / σ`, `u = z / ‖z‖`,
  `xy = (u − m) · V`, with the word list, `μ`, `σ`, `m`, the two loading
  vectors `V` and the reference coordinates shipped as one small JSON file.
  The browser only counts words.
- **Sample size:** Eder found authorship results poor below 5,000 words and
  "disastrous" below 3,000 for English novels
  ([DH2010](https://dh2010.cch.kcl.ac.uk/academic-programme/abstracts/papers/html/ab-744.html)),
  and later as little as 2,000 in many cases
  ([DH2017](https://dh2017.adho.org/abstracts/341/341.pdf)). Those are
  authorship numbers. Starting floors here: place normally at 2,000 words,
  mark low-confidence from 1,000, show only the nearest cloud from 500, and
  do not place below 500.
- **Calibrate the floors:** cut reference chunks down to 500, 1,000 and 2,000
  words and record how often each still lands nearest its own source type.
- **Expect:** the first axis will probably be archaic against modern, which
  repeats the archaism flag. Look at the second and third components too.

Delta on most-frequent words with PCA is the standard toolkit for authorship
within one genre (R `stylo` is the reference tool). Using it as a register
map is off-label, so the calibration above is the only real validation.

## Several texts and attribution

Up to four texts share the radar, one polygon each, with a pairwise
**Cosine Delta** table on their eight radar z-scores. Charts are the default
view; each chart's exact numbers sit behind a "Show numbers" disclosure. The radar measures
register, so two chapters of one novel land together and a magazine article
lands far off, but two authors writing the same kind of prose overlap.

**Attribution** is a separate panel, the same-genre Delta setup this README
calls the standard toolkit. The user supplies candidate authors, each with
known texts (pasted with a `--- label` line before each, or loaded as `.txt`
files), and the texts above are compared with them. Everything is computed
in the page:

- **Words:** the 100 most frequent words across the known texts, topic words
  included. Not the fixed function-word list: among same-genre texts the
  batch's own most frequent words are standard (`stylo`'s default), and in a
  Federalist test 100 did best (50/65 known papers, against 46/65 for the
  213-word list; 500 fell to 40 as topic words took over).
- **Scores:** rate per 1,000 words, z-scored across the known texts; each
  author's centroid is the mean of their z-vectors.
- **Distance:** Cosine Delta from a text to each centroid.
- **Views:** a one-line verdict per text (distances behind a disclosure), a
  strip plot along the line between two chosen authors (known texts as small
  dots, one row per author), and the 15 words whose centroids sit furthest
  apart as a circle grid (area = rate).
- **Unsupervised map:** Burrows' PCA on the same z-scores, each scaled to
  length 1 so distance follows Cosine Delta, fitted on the known texts
  without their labels, with the 8 heaviest-loading words as arrows. On the
  Book of Mormon speakers PC1 is narrative (_came, had_) against sermon and
  revelation (_ye, behold, the_): genre, not author.
- **Rolling classification** (Eder 2016): texts of 1,250 words or more are
  also cut into 1,000-word windows every 250 words, each given to its nearest
  author, drawn as a coloured strip along the text to show where the hand
  may change.
- **Consensus tree:** Eder's bootstrap consensus tree, as in `stylo`: Ward
  clustering on Cosine Delta at 100, 200, … 1,000 words, keeping only the
  groupings more than half the runs agree on. It runs only when opened,
  in the same Web Worker as the vocabulary curve.
- **Track record:** leave-one-out over the known texts, shown with every
  verdict, so a weak setup reads as weak.
- **Track record by vocabulary size:** the same leave-one-out rerun with
  25 to 1,000 most frequent words, as a line chart against guessing, so a
  project can see whether 100 suits it (`stylo` users read this off repeated
  runs). Computed only when opened, since it refits once per text per size.

Checks so far: the disputed Federalist papers go to Madison, as in Mosteller
& Wallace (1964), with _upon, on, there, by, an_ among the top markers. Genre
beats author when the candidates' known texts differ in genre: with Joseph
Smith's revelations against Brigham Young's sermons, Young's own revelation
(D&C 136) is assigned to Smith. Known texts must match the disputed text's
genre, or the verdict measures genre.

## Known confounds

- **KJV punctuation** was revised across printings, and the 1769 Oxford
  edition became the standard. Verse divisions (Stephanus 1551) often fall
  mid-sentence. This affects sentence length, comma rate and rhythm for
  scripture. Never split the KJV on verses.
- **Quoted speech** inflates first- and second-person rates (divine speech in
  the Bible, quotes in news). The KJV has no quotation marks, so the split
  only works on some sources.
- **Sentence splitting** fails on unlisted abbreviations, lists without end
  punctuation and ellipses. In semicolon-heavy Early Modern prose a sentence
  can run past 100 words.
- **Spelling variation** in historical texts (_shew/show_, _to-day_) breaks
  word counts and inflates vocabulary richness. Normalize first.
- **POS tagging**, when it arrives: CLAWS drops from 96–97% accuracy on
  modern English to about 82% on Shakespeare and 88% on Lampeter
  ([Baron, Rayson et al. 2008](https://eprints.lancs.ac.uk/id/eprint/41666/1/BaronRaysonAston2008.pdf)).
  Of the browser taggers, winkNLP gives universal tags only, so it cannot
  tell past tense from past participle; compromise can.
- **Short texts:** blogs may fall below the chunk size. Show them on the
  radar, but mark their map position as low-confidence.

## Still unverified

- The 0.7 correlation check is now measured on corpus version 1 (see Radar
  axes): two pairs failed, and function-word density left the radar.
- The KJV sentence-initial "And" rate is now measured: 14.03 per 1,000 words
  over the whole text, about 14,030 per million, matching the roughly 14,000
  estimated from the Language Log count.
- The map's length floors, until the calibration is run.
- Grieve (2007), the main evaluation behind "weak for authorship", was read
  only through other papers' summaries.
- The em-dash comparison across models rests on one preprint
  ([arXiv 2603.27006](https://arxiv.org/html/2603.27006)).
- That modern translations (NIV, ESV) cut the "And" rate. The tool can
  measure this itself.

## Open questions

- Whether to show per-chunk points on the radar too, or only on the map.
- Whether to add a bootstrap ellipse on the map (resample the pasted text's
  sentences, project each resample) to show how sure a placement is.

## Background reading

- Surveys: Stamatatos (2009), Koppel, Schler & Argamon (2009), Juola (2008),
  Lagutina et al. (2019), all linked above.
- Biber, _Variation across Speech and Writing_ (1988). Summaries:
  [Biber 1995](<https://jan.ucc.nau.edu/~biber/Biber/Biber%20(1995).pdf>),
  [Xiao & McEnery](https://www.lancaster.ac.uk/fass/projects/corpus/ZJU/xpapers/Xiao_genre_analysis.pdf).
- Burrows (2002) Delta; Hoover (2004)
  [explainer](https://mimno.infosci.cornell.edu/info3350/readings/delta.pdf).
- Tools to sanity-check against: R `stylo`, JGAAP, Nini's MAT.
