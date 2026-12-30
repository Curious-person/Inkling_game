/* The piece of a letter grid shown in the How to play demos. A test checks that the words are really there. */
export const LETTERS = ['KOTTERMWCA', 'FULCOHNSRV', 'TIGERYKBPD', 'WNHSLUEOFC', 'PANDAZIGMH'];
/* As people drag them, so ZEBRA runs up from its Z. TIGER is also dragged from its R */
export const WORDS = {
  OTTER: { r: 0, c: 1, dr: 0, dc: 1, len: 4 },
  TIGER: { r: 2, c: 0, dr: 0, dc: 1, len: 4 },
  ZEBRA: { r: 4, c: 5, dr: -1, dc: 1, len: 4 },
  PANDA: { r: 4, c: 0, dr: 0, dc: 1, len: 4 }
};
export const reverse = (w) => ({ r: w.r + w.dr * w.len, c: w.c + w.dc * w.len, dr: -w.dr, dc: -w.dc, len: w.len });
