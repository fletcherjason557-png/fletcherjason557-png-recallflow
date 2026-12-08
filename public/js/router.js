const listeners = [];

export function navigate(path, { replace = false } = {}) {
  if (replace) {
    window.history.replaceState({}, '', path);
  } else if (window.location.pathname !== path) {
    window.history.pushState({}, '', path);
  }
  notify();
}

export function onRouteChange(fn) {
  listeners.push(fn);
}

function notify() {
  const pathname = window.location.pathname || '/';
  for (const fn of listeners) fn(pathname);
}

window.addEventListener('popstate', notify);

export function matchRoute(pathname, routes) {
  const clean = pathname.replace(/\/+$/, '') || '/';
  for (const route of routes) {
    const keys = [];
    const regexStr =
      '^' +
      route.path.replace(/:([a-zA-Z0-9_]+)/g, (_, key) => {
        keys.push(key);
        return '([^/]+)';
      }) +
      '$';
    const match = clean.match(new RegExp(regexStr));
    if (match) {
      const params = {};
      keys.forEach((k, idx) => {
        params[k] = decodeURIComponent(match[idx + 1]);
      });
      return { route, params };
    }
  }
  return null;
}
