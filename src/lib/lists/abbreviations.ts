// Lowercase, without the trailing period. A period after these is not a sentence end.
export const ABBREVIATIONS = new Set(
  (
    "mr mrs ms dr prof rev st jr sr gen col capt lt sgt gov sen rep hon mt ft no vol ch pp " +
    "vs etc cf viz ibid jan feb mar apr jun jul aug sep sept oct nov dec inc ltd co corp"
  ).split(" "),
);
