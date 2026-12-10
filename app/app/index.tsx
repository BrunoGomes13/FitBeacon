import { useEffect, useRef } from 'react';
import { Image, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppStore } from '../src/state/store';
import { useTheme } from '../src/theme/ThemeProvider';
import { getBrandAssets } from '../src/brand/brandAssets';

export default function AppEntryScreen() {
  const router = useRouter();
  const theme = useTheme();
  const brand = getBrandAssets(theme.mode);
  const hasHydrated = useAppStore((state) => state.hasHydrated);
  const user = useAppStore((state) => state.user);
  const hasNavigated = useRef(false);

  useEffect(() => {
    if (!hasHydrated || hasNavigated.current) return;
    const timer = setTimeout(() => {
      hasNavigated.current = true;
      router.replace(user ? '/home' : '/login');
    }, 350);
    return () => clearTimeout(timer);
  }, [hasHydrated, router, user]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#02070D',
      }}
    >
      <Image
        accessibilityLabel="FitBeacon, tecnologia que te guia no seu treino"
        resizeMode="cover"
        source={brand.splash}
        style={{ height: '100%', width: '100%' }}
      />
    </View>
  );
}
