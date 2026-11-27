# Stylometry

Paste in a text and see where its style falls on a set of measurable axes,
compared with a fixed reference corpus of very different writing.

Status: idea / design. No code yet.

## Goal

For any text, show:

1. **How it writes**: a radar chart of interpretable style features.
2. **What it sounds like**: a 2-D map that places it among reference texts
   by word-frequency similarity.
3. **Flags**: separate scores for archaic English and AI-typical prose.

Sources to compare: my own writing, Bible translations, historical texts,
news and articles, blogs, and AI-generated prose.

## How it works

1. **Clean.** Strip boilerplate (navigation, comments), normalize quotes and
   dashes, lowercase for word counts. Split quoted speech from narration.
2. **Chunk.**
   - Map: segments of 5,000 words or more.
   - Radar: whole text, or the same chunks.
   - Plot each chunk as its own point, so a source shows up as a cloud and
     you see its spread, not just its average.
3. **Measure.** Count each feature, as a rate per 1,000 words where a rate
   makes sense.
4. **Normalize.** Convert each feature to a z-score against the reference
   corpus: `z = (value − corpus mean) / corpus std`. On the radar, 0 is
   typical and ±2 is very unusual.
5. **Plot.** Draw the radar, the flags panel and the map.

## Reference corpus

- Use a balanced pool across all six source types, roughly 10–20k words each
  to start.
- **Freeze it before comparing.** z-scores and Delta both depend on what is
  in the reference set. Proisl et al. (2018) saw Delta accuracy swing by as
  much as 20 percentage points with the choice of comparison texts.
- Bible: pick one translation for consistency, or compare translations on
  purpose. The tool measures the translator, not the original authors.
- AI prose: generate it with several models, prompts and topics, or you will
  be measuring one prompt.
- My own writing: include different modes (essays, emails, messages).

## Radar axes

| #   | Axis                | Measure                                                        | Evidence                                                                                                                                                                                                                                                  |
| --- | ------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Sentence length     | Mean words per sentence                                        | Standard feature                                                                                                                                                                                                                                          |
| 2   | Rhythm              | Coefficient of variation (std ÷ mean) of sentence length       | AI text varies less: CV 0.33 for human writing vs 0.18–0.24 for small LLMs ([arXiv 2507.10475](https://arxiv.org/html/2507.10475v1)); also [arXiv 2308.09067](https://arxiv.org/abs/2308.09067). Using CV this way is not established stylometry practice |
| 3   | Vocabulary richness | MATTR (fixed 500-word window), with MTLD as a cross-check      | MATTR removes the length effect ([Bestgen](https://perso.uclouvain.be/yves.bestgen/images/RMAL24.pdf)). McCarthy & Jarvis (2010) advise using several indices                                                                                             |
| 4   | Word length         | Mean characters per word                                       | Feature on Biber's Dimension 1, informational side                                                                                                                                                                                                        |
| 5   | Involvement         | _I/me/my/you/we_ per 1,000 words, outside quoted speech        | Biber Dimension 1. Egbert & Mahlberg (2017) split fiction at quotation marks                                                                                                                                                                              |
| 6   | Narrativity         | Past-tense verbs plus _he/she/they_ per 1,000 words            | Biber Dimension 2. Needs a POS tagger                                                                                                                                                                                                                     |
| 7   | Nominalization      | Words ending _-tion/-ment/-ness/-ity_ per 1,000 words          | Biber's own feature definition ([corpora docs](https://rdrr.io/cran/corpora/man/BNCbiber.html))                                                                                                                                                           |
| 8   | Stance              | Hedges minus boosters, using Hyland's (1998) list of 180 items | [Hyland 1998](https://jolantasinkuniene.wordpress.com/wp-content/uploads/2014/03/hyland-boosting-hedging-and-the-negotiation-of-academic-knowledge-1998.pdf). He checked every hit by hand, so raw counts over-count _may_ and _must_                     |

Before adding any axis, check its correlation with the others on the
reference corpus and drop one of any pair above about 0.7. Flesch–Kincaid,
for example, is a linear combination of sentence length and syllables per
word.

These are related features, not Biber dimension scores. Real
multidimensional analysis needs a tagger and his full feature set (see
[MAT](https://sites.google.com/site/multidimensionaltagger/about)).

## Flags panel

Kept off the radar so they don't dominate its shape.

**Archaism**

- Rate per 1,000 words from a word list: _thee, thou, thy, thine, ye, unto,
  hath, doth, art, shalt, saith_. Use a word list, not an _-eth/-est_ suffix
  rule, which also catches _best_, _interest_, _Elizabeth_.
- Rate of sentence-initial "And". The KJV has about 16,229 per million words,
  against 4,048 in spoken and 263 in academic American English
  ([Language Log](https://languagelog.ldc.upenn.edu/nll/?p=1876)). In Greek,
  410 of the 678 verses in Mark begin with _kai_
  ([source](https://catholic-resources.org/Bible/Mark-Literary.htm)).
- This measures Early Modern English, not the Bible as such. Shakespeare will
  score high too.

**AI-typical**, ordered by strength of evidence:

1. **Grammatical features** ([Reinhart et al., PNAS 2025](https://arxiv.org/html/2410.16107)):
   - GPT-4o uses present participial clauses at 5.3× the human rate,
     nominalizations at 2.1×, and agentless passives at about 0.5×.
   - Instruction-tuned models are in the 2–5× range. Base models are close
     to human.
   - Classifiers on these features separated human from AI text 93–98% of
     the time.
2. **Marker words.** Effects are large: _delves_ 28×, _underscores_ 13.8×,
   _showcasing_ 10.7× in PubMed abstracts
   ([Kobak et al. 2024](https://arxiv.org/html/2406.07016)); _meticulous_
   34.7×, _intricate_ 11.2×, _commendable_ 9.8× in peer reviews
   ([Liang et al. 2024](https://arxiv.org/html/2403.07183)).
   Caveats:
   - The markers drift between model versions.
   - People now use them more themselves
     ([Yakura et al.](https://arxiv.org/abs/2409.01754v3)), which can make
     human writing from after 2023 look AI-ish.

Treat this panel as "how AI-typical", never as a detector. Detectors flagged
61% of non-native speakers' TOEFL essays as AI on average, and 97.8% were
flagged by at least one detector
([Liang et al. 2023](https://arxiv.org/html/2304.02819)).

**Left out on purpose**

- **Em-dash rate.** It depends on the era and the model. Brontë uses more
  than GPT-4.1, and the newest models barely use them.
- **Transition words** (_however, moreover_). The evidence is weak and
  conflicting.
- **Perplexity.** Memorized texts read as machine-written. The US
  Constitution scored as the most machine-like of 11 famous texts in
  [Binoculars](https://arxiv.org/html/2401.12070), and GPTZero has flagged
  Bible passages.

## Map

- **Features:** relative frequencies of the most frequent words, z-scored.
  Use about 1,000 words at most. In Schöch (2013), author dominated within
  the top ~1,150 words and genre took over past ~1,650.
- **Distance:** Cosine Delta, the best and most robust Delta variant
  ([Evert et al. 2015](https://aclanthology.org/W15-0709.pdf)). Evert et al.
  (2017) traced the gain to vector normalization.
- **Plot:** PCA to 2-D, with reference chunks as colored clouds by source
  type and the new text overlaid.
- **Sample size:** Eder found results poor below 5,000 words and "disastrous"
  below 3,000
  ([DH2010](https://dh2010.cch.kcl.ac.uk/academic-programme/abstracts/papers/html/ab-744.html)).
  The threshold varies by genre and language.
- **Expect:** period, genre and translation are a real risk to dominate the
  map with a corpus this mixed. That is a risk, not a certainty.

## Known confounds

- **KJV punctuation** was revised across printings, and the 1769 Oxford
  edition became the standard. Verse divisions (Stephanus 1551) often fall
  mid-sentence. This affects sentence length and rhythm for scripture.
- **POS tagging Early Modern English:** CLAWS drops from 96–97% accuracy on
  modern English to about 82% on Shakespeare and 88% on Lampeter
  ([Baron, Rayson et al. 2008](https://eprints.lancs.ac.uk/id/eprint/41666/1/BaronRaysonAston2008.pdf)).
  Spelling normalization helps (VARD, MorphAdorner).
- **Spelling variation** in historical texts (_shew/show_, _to-day_) breaks
  word counts. Normalize first.
- **Quoted speech** inflates first- and second-person rates (divine speech in
  the Bible, quotes in news).
- **Short texts:** blogs may fall below the chunk size. Show them on the
  radar, but mark their map position as low-confidence.

## Still unverified

- That characters per word is more robust than syllables per word on
  archaic text. Characters is the choice regardless, since it avoids a
  syllable counter.
- That modern translations (NIV, ESV) cut the "And" rate. The tool can
  measure this itself.

## Open questions

- Stack: TypeScript (Vite+, with a JS NLP library for POS tagging, such as
  winkNLP or compromise) or a Python backend for spaCy's tagger.
- Which radar axes survive the correlation check on the real corpus.
- Whether to show per-chunk points on the radar too, or only on the map.
- Where the reference corpus comes from: Project Gutenberg for historical
  texts and translations, plus my own exports.

## Background reading

- Biber, _Variation across Speech and Writing_ (1988). Summaries:
  [Biber 1995](<https://jan.ucc.nau.edu/~biber/Biber/Biber%20(1995).pdf>),
  [Xiao & McEnery](https://www.lancaster.ac.uk/fass/projects/corpus/ZJU/xpapers/Xiao_genre_analysis.pdf).
- Burrows (2002) Delta; Hoover (2004)
  [explainer](https://mimno.infosci.cornell.edu/info3350/readings/delta.pdf).
- Tools to sanity-check against: R `stylo`, JGAAP, Nini's MAT.
