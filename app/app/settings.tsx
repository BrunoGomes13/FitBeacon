import { useState, type ReactNode } from 'react';
import { Alert, Linking, Pressable, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { Activity, Bell, Check, Globe, LogOut, MapPin, Moon, Shield, Sun } from 'lucide-react-native';
import { BrandLockup, Button, Card, ErrorState } from '../src/components';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { StudentTabBar } from '../src/components/StudentTabBar';
import { logout } from '../src/api/services';
import { useAppStore } from '../src/state/store';
import { useTheme } from '../src/theme/ThemeProvider';
import type { ThemePreference } from '../src/state/store';

export default function SettingsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const accessToken = useAppStore((state) => state.accessToken);
  const refreshToken = useAppStore((state) => state.refreshToken);
  const user = useAppStore((state) => state.user);
  const setThemePreference = useAppStore((state) => state.setThemePreference);
  const themePreference = useAppStore((state) => state.themePreference);
  const clearSession = useAppStore((state) => state.clearSession);
  const [settingsActionError, setSettingsActionError] = useState<string | null>(null);

  const confirmSignOut = (): void => {
    Alert.alert('Sair do FitBeacon?', 'Você precisará entrar novamente para acessar sua conta.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Sair',
        style: 'destructive',
        onPress: () => {
          const logoutRequest = logout(refreshToken);
          clearSession();
          router.replace('/login');
          void logoutRequest.catch((error: unknown) => {
            console.warn('Não foi possível invalidar a sessão remota ao sair.', {
              name: error instanceof Error ? error.name : 'UnknownError',
            });
          });
        },
      },
    ]);
  };

  return (
    <View style={{ backgroundColor: theme.colors.background, flex: 1 }}>
      <ScreenContainer>
        <Button accessibilityLabel="Voltar ao perfil" label="Voltar ao perfil" onPress={() => router.back()} variant="ghost" />
        <ScreenHeader eyebrow="FITBEACON · PREFERÊNCIAS" subtitle="Ajuste sua experiência no app." title="Configurações" />
        {settingsActionError ? (
          <Card>
            <ErrorState accessibilityLabel="Falha ao abrir configurações do sistema" description={settingsActionError} onRetry={() => setSettingsActionError(null)} retryLabel="Entendi" title="Não foi possível abrir as configurações" />
          </Card>
        ) : null}
        <Card>
          <View style={{ gap: theme.spacing.sm }}>
            <Text style={{ color: theme.colors.text, fontFamily: theme.typography.fontFamily.semiBold, fontSize: theme.typography.fontSize.md }}>
              Tema
            </Text>
            <View accessibilityLabel="Preferência de tema" accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
              {([
                ['system', 'Sistema', Activity],
                ['light', 'Claro', Sun],
                ['dark', 'Escuro', Moon],
              ] as const).map(([preference, label, Icon]) => (
                <Pressable
                  accessibilityLabel={`Tema ${label}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: themePreference === preference }}
                  key={preference}
                  onPress={() => setThemePreference(preference satisfies ThemePreference)}
                  style={{
                    alignItems: 'center',
                    backgroundColor: themePreference === preference ? theme.colors.primaryStart : theme.colors.elevated,
                    borderColor: themePreference === preference ? theme.colors.primaryStart : theme.colors.border,
                    borderRadius: theme.radius.pill,
                    borderWidth: theme.sizes.border,
                    flexDirection: 'row',
                    gap: theme.spacing.xs,
                    minHeight: theme.sizes.controlHeight,
                    paddingHorizontal: theme.spacing.md,
                  }}
                >
                  <Icon color={themePreference === preference ? theme.colors.onPrimary : theme.colors.text} size={18} />
                  <Text style={{ color: themePreference === preference ? theme.colors.onPrimary : theme.colors.text, fontSize: theme.typography.fontSize.sm }}>
                    {label}
                  </Text>
                  {themePreference === preference ? <Check color={theme.colors.onPrimary} size={16} /> : null}
                </Pressable>
              ))}
            </View>
          </View>
          <PreferenceRow icon={Bell} label="Notificações" theme={theme} disabled>
            <Text style={{ color: theme.colors.secondary, fontSize: theme.typography.fontSize.xs }}>Em breve</Text>
          </PreferenceRow>
          <PreferenceRow icon={Globe} label="Idioma" theme={theme}>
            <Text style={{ color: theme.colors.secondary, fontSize: theme.typography.fontSize.sm }}>Português</Text>
          </PreferenceRow>
          <Pressable
            accessibilityLabel="Abrir configurações de permissões de localização"
            accessibilityRole="button"
            onPress={() => {
              void Linking.openSettings().catch((error: unknown) => {
                setSettingsActionError(error instanceof Error ? error.message : 'Não foi possível abrir as configurações do sistema.');
              });
            }}
            style={{ alignItems: 'center', flexDirection: 'row', gap: theme.spacing.md, minHeight: theme.sizes.controlHeight }}
          >
            <MapPin color={theme.colors.primary} size={18} />
            <Text style={{ color: theme.colors.text, flex: 1, fontSize: theme.typography.fontSize.sm }}>Permissões de localização</Text>
            <Text style={{ color: theme.colors.secondary, fontSize: theme.typography.fontSize.xs }}>Configurações do sistema</Text>
          </Pressable>
          <PreferenceRow icon={Shield} label="LGPD" theme={theme} onPress={() => router.push('/profile-info?section=privacy')} />
          <Pressable
            accessibilityLabel="Sair da conta"
            accessibilityRole="button"
            disabled={!accessToken || !user}
            onPress={confirmSignOut}
            style={{ alignItems: 'center', flexDirection: 'row', gap: theme.spacing.md, minHeight: theme.sizes.controlHeight }}
          >
            <LogOut color={theme.colors.error} size={18} />
            <Text style={{ color: theme.colors.error, flex: 1, fontSize: theme.typography.fontSize.sm }}>Sair</Text>
          </Pressable>
        </Card>
        <Card>
          <Text style={{ color: theme.colors.text, fontFamily: theme.typography.fontFamily.semiBold, fontSize: theme.typography.fontSize.md }}>
            Diagnóstico
          </Text>
          <Text style={{ color: theme.colors.secondary, fontSize: theme.typography.fontSize.sm }}>
            A detecção de aparelhos reais funciona automaticamente enquanto o app está aberto.
          </Text>
          <Button accessibilityLabel="Abrir diagnóstico BLE" label="Abrir Diagnóstico" onPress={() => router.push('/diagnostics')} variant="secondary" />
        </Card>
        <View style={{ alignItems: 'center', gap: theme.spacing.xs, paddingVertical: theme.spacing.xl }}>
          <BrandLockup variant="settings" />
          <Text style={{ color: theme.colors.secondary, fontSize: theme.typography.fontSize.xs }}>
            Versão {Constants.expoConfig?.version ?? '1.0.0'}
          </Text>
        </View>
      </ScreenContainer>
      <StudentTabBar />
    </View>
  );
}

function PreferenceRow({
  icon: Icon,
  label,
  theme,
  disabled = false,
  onPress,
  children,
}: {
  icon: typeof Moon;
  label: string;
  theme: ReturnType<typeof useTheme>;
  disabled?: boolean;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const content = (
    <>
      <Icon color={disabled ? theme.colors.secondary : theme.colors.primary} size={18} />
      <Text style={{ color: disabled ? theme.colors.secondary : theme.colors.text, flex: 1, fontSize: theme.typography.fontSize.sm }}>
        {label}
      </Text>
      {children}
    </>
  );

  return onPress ? (
    <Pressable accessibilityLabel={label} accessibilityRole="button" onPress={onPress} style={{ alignItems: 'center', flexDirection: 'row', gap: theme.spacing.md, minHeight: theme.sizes.controlHeight }}>
      {content}
    </Pressable>
  ) : (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: theme.spacing.md, minHeight: theme.sizes.controlHeight }}>
      {content}
    </View>
  );
}
