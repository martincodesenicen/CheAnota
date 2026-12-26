import { createContext, useContext } from 'react';

export interface CaptureContextValue {
  openCapture: () => void;
}

export const CaptureContext = createContext<CaptureContextValue | null>(null);

export function useCaptureModal(): CaptureContextValue {
  const ctx = useContext(CaptureContext);
  if (!ctx) {
    throw new Error('useCaptureModal debe usarse dentro de AppShell.');
  }
  return ctx;
}