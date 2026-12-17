import { showcaseRequested } from './Showcase.jsx';
import { TABS } from './deskState.js';

/** Parse hash and query parameters into the active tab, patient id, and showcase mode. */
export function parseRoute(hash = '', search = '', startHash = hash) {
  const [t, q] = hash.replace(/^#\/?/, '').split('?');
  // The old employer page now lives in the pilot's buyer section.
  const tab = t === 'today' ? 'desk' : t === 'plans' ? 'pilot' : TABS.some((x) => x.key === t) ? t : 'why';
  const params = new URLSearchParams(q);
  const showcase = showcaseRequested('', hash) || (showcaseRequested(search) && hash === startHash);
  return { tab: showcase ? 'desk' : tab, patient: params.get('p'), showcase };
}
