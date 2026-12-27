/* The same cleaning as clean_nickname() in database/migrations/004_live_server.sql, which has the last word.
   Drops characters nobody can see, turns every kind of blank into one space, and keeps 16 characters.
   What is left is '' when there was nothing to see. */
const HIDDEN = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\u{E0000}-\u{E0FFF}]/gu;
const BLANK = /[\u0000-\u0020\u007F-\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u2800\u3000]+/gu;
const trim = (s) => s.replace(/^ +| +$/g, '');

export const cleanNickname = (raw) => trim([...trim(String(raw ?? '').replace(HIDDEN, '').replace(BLANK, ' '))].slice(0, 16).join(''));
