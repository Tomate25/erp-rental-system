import { useEffect, useState } from 'react';
import {
  COMPANY_PROFILE_UPDATED_EVENT,
  getCachedCompanyProfile,
  getCompanyProfile,
  type CompanyDocumentProfile,
} from '../services/company.api';

export function useCompanyProfile(): CompanyDocumentProfile | null {
  const [profile, setProfile] = useState<CompanyDocumentProfile | null>(() =>
    getCachedCompanyProfile(),
  );

  useEffect(() => {
    let active = true;

    getCompanyProfile().then((data) => {
      if (active && data) {
        setProfile(data);
      }
    });

    const handleUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<CompanyDocumentProfile>;
      if (active && customEvent.detail) {
        setProfile(customEvent.detail);
      }
    };

    window.addEventListener(COMPANY_PROFILE_UPDATED_EVENT, handleUpdated);
    return () => {
      active = false;
      window.removeEventListener(COMPANY_PROFILE_UPDATED_EVENT, handleUpdated);
    };
  }, []);

  return profile;
}
