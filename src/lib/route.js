/* Two kinds of address: "/k7tqmz" is a room, and "/#/setup" is a screen of the site. */
export function readRoute() {
  const { hash, pathname } = location;
  if (hash.startsWith('#/')) {
    // A link such as "#/" clicked in a room keeps the code in the address, so take it out
    if (pathname !== '/') history.replaceState(null, '', '/' + hash);
    return { screen: hash.slice(2).split('?')[0] };
  }
  const code = pathname.replace(/^\/+|\/+$/g, '');
  return code ? { screen: 'room', code } : { screen: '' };
}
/* Moves without loading the page again. App.jsx listens for popstate */
export function goTo(address, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', address);
  dispatchEvent(new PopStateEvent('popstate'));
}
