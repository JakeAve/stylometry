// Early Modern English pronouns and verb forms, lowercase.
export const ARCHAIC_WORDS = new Set(
  "thee thou thy thine thyself ye unto hath doth hast dost shalt saith".split(" "),
);

// Real -eth words that are not archaic verbs. Ordinals (-ieth) are excluded by rule instead.
export const ETH_STOP = new Set(
  "teeth seth elizabeth elisabeth kenneth macbeth gareth japheth nazareth heth beth teth meth".split(
    " ",
  ),
);
