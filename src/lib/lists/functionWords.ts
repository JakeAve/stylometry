// Closed-class English plus archaic forms: no nouns, main verbs, adjectives or names.
export const FUNCTION_WORDS = new Set(
  `a an the this that these those some any each every no all both either neither another such
  of in on at by for with from to into onto upon over under above below about after before between through during against among within without across around along behind beside beyond near off out up down unto toward towards until till since than like via per despite inside outside
  and or but nor so yet for if because although though while whereas unless whether as once when where however therefore thus
  i me my mine myself we us our ours ourselves you your yours yourself yourselves he him his himself she her hers herself it its itself they them their theirs themselves thou thee thy thine thyself ye
  others someone somebody something anyone anybody anything everyone everybody everything nobody nothing none
  who whom whose which what whatever whoever how why there here then now
  be am is are was were been being have has had having do does did doing
  will would shall should can could may might must ought cannot
  not never ever also very too just only even still rather quite almost enough more most much many few less least several own same other else
  away forth
  hath doth hast dost shalt`.split(/\s+/),
);
