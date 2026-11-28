import type { ViewStyle } from 'react-native';
import { colors } from './colors';

export const cardSurface: ViewStyle = {
  backgroundColor: colors.surface,
  borderWidth: 1,
  borderColor: colors.border,
  borderRadius: 18,
  shadowColor: colors.text,
  shadowOpacity: 0.05,
  shadowOffset: { width: 0, height: 3 },
  shadowRadius: 10,
  elevation: 1,
};
