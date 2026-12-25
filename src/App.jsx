import React, { Suspense, lazy, useEffect, useState } from 'react';

/* Each screen loads on its own, so three.js only downloads for the home page */
const SCREENS = {
  '': lazy(() => import('./screens/Home.jsx')),
  setup: lazy(() => import('./screens/Setup.jsx')),
  lobby: lazy(() => import('./screens/Lobby.jsx')),
  game: lazy(() => import('./screens/Game.jsx')),
  results: lazy(() => import('./screens/Results.jsx')),
};

/* "#/results?winner=a guest" opens a screen with those props, which is how to see its other states */
function read() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  return { screen: SCREENS[path] ? path : '', props: Object.fromEntries(new URLSearchParams(query)), key: location.hash.startsWith('#/') ? location.hash : '' };
}

export default function App() {
  const [at, go] = useState(read);
  useEffect(() => {
    const change = () => { go(read()); scrollTo(0, 0); };
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  const Screen = SCREENS[at.screen];
  return <Suspense fallback={null}><Screen key={at.key} {...at.props} /></Suspense>;
}
