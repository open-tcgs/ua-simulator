import {
  createContext,
  createElement,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useContext,
  useMemo,
  useState,
} from 'react';

interface ResolutionOverlayPortalValue {
  outlet: HTMLElement | null;
  setOutlet: Dispatch<SetStateAction<HTMLElement | null>>;
}

const ResolutionOverlayOutletContext = createContext<ResolutionOverlayPortalValue>({
  outlet: null,
  setOutlet: () => undefined,
});
export const ResolutionActionOutletContext = createContext<HTMLElement | null>(null);

export function ResolutionPortalProvider({ children }: { children: ReactNode }) {
  const [outlet, setOutlet] = useState<HTMLElement | null>(null);
  const value = useMemo(() => ({ outlet, setOutlet }), [outlet]);

  return createElement(ResolutionOverlayOutletContext.Provider, { value }, children);
}

export function useResolutionOverlayOutlet(): HTMLElement | null {
  return useContext(ResolutionOverlayOutletContext).outlet;
}

export function useResolutionOverlayOutletRegistration(): Dispatch<
  SetStateAction<HTMLElement | null>
> {
  return useContext(ResolutionOverlayOutletContext).setOutlet;
}

export function useResolutionActionOutlet(): HTMLElement | null {
  return useContext(ResolutionActionOutletContext);
}
