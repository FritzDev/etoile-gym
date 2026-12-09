"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";

// The trail is drawn by the shell, so it can only name the page shown after the
// page's own render has mounted. A layout effect registers the crumb before the
// browser paints, so the section never appears as the current page on screen.
const useRegisterEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

type DetailCrumb = { href: string; label: string };

type ManageCrumbContextValue = {
  detail: DetailCrumb | null;
  setDetail: (detail: DetailCrumb | null) => void;
};

const ManageCrumbContext = createContext<ManageCrumbContextValue | null>(null);

// The trail is drawn by the shell, outside the page, but only a detail page
// knows the name it shows. It registers that name here; the trail appends it
// only when its address is the page being shown, so a crumb the page just left
// can never name the next one (docs/DECISIONS.md, 061).
export function ManageCrumbProvider({ children }: { children: ReactNode }) {
  const [detail, setDetail] = useState<DetailCrumb | null>(null);
  const value = useMemo(() => ({ detail, setDetail }), [detail]);
  return (
    <ManageCrumbContext.Provider value={value}>
      {children}
    </ManageCrumbContext.Provider>
  );
}

export function useManageCrumb(): DetailCrumb | null {
  return useContext(ManageCrumbContext)?.detail ?? null;
}

// Renders nothing: it tells the trail what the page shown is called.
export function ManageCrumb({ label }: { label: string }) {
  const href = usePathname();
  const setDetail = useContext(ManageCrumbContext)?.setDetail;
  useRegisterEffect(() => {
    if (!setDetail) {
      return;
    }
    setDetail({ href, label });
    return () => setDetail(null);
  }, [href, label, setDetail]);
  return null;
}
