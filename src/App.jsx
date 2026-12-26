import React, { Suspense, lazy, useEffect, useState } from 'react';

/* Each screen loads on its own, so three.js only downloads for the home page */
const FILES = {
  '': () => import('./screens/Home.jsx'),
  setup: () => import('./screens/Setup.jsx'),
  lobby: () => import('./screens/Lobby.jsx'),
  game: () => import('./screens/Game.jsx'),
  results: () => import('./screens/Results.jsx'),
};
const SCREENS = Object.fromEntries(Object.entries(FILES).map(([name, load]) => [name, lazy(load)]));

/* "#/results?winner=a guest" opens a screen with those props, which is how to see its other states */
function read() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  return { screen: SCREENS[path] ? path : '', props: Object.fromEntries(new URLSearchParams(query)), key: location.hash.startsWith('#/') ? location.hash : '' };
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
    const change = () => { go(read()); scrollTo(0, 0); };
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  const Screen = SCREENS[at.screen];
  // Home says itself when it is ready, because its 3D pen is drawn a moment after the page
  return <Suspense fallback={null}><Screen key={at.key} {...at.props} onReady={leaveLoading} />{at.screen ? <Ready /> : null}</Suspense>;
}
