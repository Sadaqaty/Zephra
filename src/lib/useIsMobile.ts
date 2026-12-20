import { useEffect, useState } from 'react';

const QUERY = '(max-width: 767px)';

/**
 * Tracks whether the viewport is phone-sized. Updates on resize so layouts can
 * swap between the floating desktop panel and the mobile bottom sheet without
 * remounting the whole explorer.
 */
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(QUERY).matches,
  );

  useEffect(() => {
    const mql = window.matchMedia(QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}

export default useIsMobile;
