import React, { Suspense, lazy, useEffect, useState } from 'react';
import { readRoute } from './lib/route.js';

/* Each screen loads on its own, so three.js only downloads for the home page.
   "room" is every address that is a code: it shows the join screen, lobby, game or results, as the server says */
const FILES = {
  '': () => import('./screens/Home.jsx'),
  setup: () => import('./screens/Setup.jsx'),
  room: () => import('./screens/Room.jsx'),
};
const SCREENS = Object.fromEntries(Object.entries(FILES).map(([name, load]) => [name, lazy(load)]));

function read() {
  const { screen, code } = readRoute(), known = Object.hasOwn(SCREENS, screen) && (screen !== 'room' || code) ? screen : '';
  return { screen: known, code, key: known + '/' + (code ?? '').toLowerCase() };
}

/* Downloads the screen in the address without showing it, so the loading screen can cover the wait */
export const loadFirstScreen = () => FILES[read().screen]();

/* Home has no clock or guests, so it can start behind the loading screen */
export const startsEarly = () => read().screen === '';

const leaveLoading = () => { window.inklingLoading?.leave(); };

/* Sits beside the screen, so it only mounts once that screen is really on the page */
function Ready() {
  useEffect(leaveLoading, []);
  return null;
}

export default function App() {
  const [at, go] = useState(read);
  useEffect(() => {
    const change = () => go((was) => { const now = read(); if (now.key === was.key) return was; scrollTo(0, 0); return now; });
    addEventListener('hashchange', change); addEventListener('popstate', change);
    return () => { removeEventListener('hashchange', change); removeEventListener('popstate', change); };
  }, []);
  const Screen = SCREENS[at.screen];
  // Home says itself when it is ready, because its 3D pen is drawn a moment after the page
  return <Suspense fallback={null}><Screen key={at.key} code={at.code} onReady={leaveLoading} />{at.screen ? <Ready /> : null}</Suspense>;
}
