import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { desktop, type AppState } from "./api";
import { setCurrentAppState } from "./server";

interface AppStateValue {
  state: AppState | null;
  setState: (state: AppState) => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

/** The app and server state from the main process, kept current through its change events. */
export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setStateRaw] = useState<AppState | null>(null);
  const setState = (next: AppState) => {
    setCurrentAppState(next);
    setStateRaw(next);
  };

  useEffect(() => {
    let alive = true;
    const unsubscribe = desktop().onChanged((next) => {
      if (alive) setState(next);
    });
    desktop()
      .state()
      .then((next) => alive && setState(next))
      .catch(() => undefined);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  return <AppStateContext.Provider value={{ state, setState }}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const value = useContext(AppStateContext);
  if (!value) throw new Error("useAppState must be used inside AppStateProvider");
  return value;
}

/** The app state once it has loaded (inside the gate). */
export function useLoadedAppState(): AppState {
  const { state } = useAppState();
  if (!state) throw new Error("App state not loaded yet");
  return state;
}
