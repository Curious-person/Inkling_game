# Design sources

- `canvas/` holds the original Claude Design canvas, exactly as it was when this project was exported. `Main` is the home page that was chosen. `LetterGrid` and `PlayedTogether` are the two home page ideas that were not. These files only open inside Claude Design; the app in `src/` does not use them.
- `draw-avatars.cjs` is the script that drew the eight avatar pictures with three.js. It is kept as a record and is not set up to run from here.

The app was converted from this canvas once. The two do not stay in step: from here on, `src/` is the version to change.
