// Simple-past forms that differ from the past participle (plus was/were/had/did/said and KJV forms).
export const IRREGULAR_PRETERITES = new Set(
  `was were had did said went came saw took gave knew wrote spoke began ran ate drew drove flew grew rode
rose sang swam threw wore broke chose fell forgot froze hid shook stole spake begat smote sware bare
became rang sank drank shrank sprang stank awoke woke bore swore tore lay forbade forsook mistook
overcame undertook withdrew blew slew strove arose`.split(/\s+/),
);

// Words ending in -ed (4+ letters) that are never, or almost never, past tense.
export const ED_STOP = new Set(
  `indeed hundred need seed feed speed bleed breed creed deed greed weed shed sled wed naked sacred wicked
kindred hatred crooked beloved ragged rugged succeed exceed proceed embed fred ted reed
based endangered complicated related armed`.split(/\s+/),
);
