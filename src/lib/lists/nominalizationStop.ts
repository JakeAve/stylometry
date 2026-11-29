const STEMS = [
  "city",
  "nation",
  "generation",
  "wilderness",
  "witness",
  "garment",
  "raiment",
  "firmament",
  "moment",
  "station",
  "pity",
  "business",
];

// Words the -tion/-ment/-ness/-ity suffix catches that are not nominalizations, plus plurals.
export const NOMINALIZATION_STOP = new Set(
  STEMS.flatMap((w) => [
    w,
    w.endsWith("y") ? `${w.slice(0, -1)}ies` : w.endsWith("ss") ? `${w}es` : `${w}s`,
  ]),
);
