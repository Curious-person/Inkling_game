export const modeName = (mode) => (mode === 'coop' ? 'Co-op' : 'Race');
const parts = (s) => [modeName(s.mode), s.theme, `${s.size} × ${s.size}`, `${s.seconds / 60} minutes`];
/* "Race, Animals, 12 × 12, 5 minutes" */
export const settingsText = (s) => parts(s).join(', ');
export const settingsList = (s) => ['Game mode', 'Theme', 'Grid size', 'Time limit'].map((name, i) => ({ name, value: parts(s)[i] }));
/* "Mia, Jun and Leo" */
export const listNames = (names) => (names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0] ?? '');
