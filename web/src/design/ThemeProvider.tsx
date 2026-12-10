import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  themeStorageKey,
  type ThemeMode,
  type ThemePreference,
} from './theme';

type ThemeContextValue = {
  mode: ThemeMode;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(themeStorageKey);
    if (stored === 'dark') return 'dark';
    if (stored === 'light') return 'light';
    window.localStorage.setItem(themeStorageKey, 'light');
    return 'light';
  } catch {
    return 'light';
  }
}

export function AppTheme({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState(readThemePreference);
  const mode = preference;

  const setPreference = (next: ThemePreference): void => {
    setPreferenceState(next);
    try {
      window.localStorage.setItem(themeStorageKey, next);
    } catch {
      // The in-memory choice still applies for this session.
    }
  };

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    document.documentElement.dataset.themeMode = preference;
  }, [mode, preference]);

  const value = useMemo(
    () => ({ mode, preference, setPreference }),
    [mode, preference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useAppTheme deve ser usado dentro de AppTheme.');
  return value;
}
