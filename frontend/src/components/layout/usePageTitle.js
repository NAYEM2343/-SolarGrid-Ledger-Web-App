import { useEffect } from 'react';

export const APP_NAME = 'SolarGrid Ledger';

/** Sets document.title to "<page> | SolarGrid Ledger" while the page is mounted. */
export default function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} | ${APP_NAME}` : APP_NAME;
  }, [title]);
}
