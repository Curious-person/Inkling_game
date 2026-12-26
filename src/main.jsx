import React from 'react';
import { createRoot } from 'react-dom/client';
import App, { loadFirstScreen, startsEarly } from './App.jsx';
import './global.css';

// No StrictMode: it mounts every screen twice in development, and the GSAP and three.js engines start on mount
const show = () => createRoot(document.getElementById('root'), { onUncaughtError: fail }).render(<App />);

const loading = window.inklingLoading;
if (loading) loading.started = true;
function fail(error) { console.error(error); loading?.fail(); }

// Fonts download during the swim. A missing font is not worth waiting long for: the page works without it.
const fonts = Promise.race([
  Promise.allSettled(['100 40px Grandstander', '500 16px Manrope'].map((f) => document.fonts.load(f, 'Inkling'))),
  new Promise((resolve) => setTimeout(resolve, 5000)),
]);

// Home is built behind the loading screen, while the octopus holds still so the heavy 3D work cannot make it stutter.
// Other screens start after the octopus has finished, or their timers and guests would run unseen.
Promise.all([loadFirstScreen(), fonts, startsEarly() ? loading?.still : loading?.finished]).then(show, fail);
