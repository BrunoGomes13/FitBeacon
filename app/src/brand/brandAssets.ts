import fullLight from '../../assets/brand/logo-fitbeacon-claro.png';
import symbolLight from '../../assets/brand/simbolo-fitbeacon-claro.png';
import fullDark from '../../assets/brand/logo-fitbeacon-transparente.png';
import symbolDark from '../../assets/brand/simbolo-fitbeacon-transparente.png';
import splash from '../../../docs/design/Tela inicial FitBeacon no treino.png';
import type { ThemeMode } from '../theme';
import { selectThemeAsset } from './selectThemeAsset';

export function getBrandAssets(mode: ThemeMode) {
  return {
    full: selectThemeAsset(mode, fullLight, fullDark),
    symbol: selectThemeAsset(mode, symbolLight, symbolDark),
    splash,
  };
}
