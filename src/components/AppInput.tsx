import React, {
  forwardRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { colors } from '../theme/colors';

interface Props extends TextInputProps {
  label: string;
  error?: string;
  hideLabel?: boolean;
  accessory?: ReactNode;
}

export const AppInput = forwardRef<ComponentRef<typeof TextInput>, Props>(
  function AppInputField(
    {
      label,
      error,
      accessory,
      hideLabel = false,
      onFocus,
      onBlur,
      style,
      ...props
    },
    ref,
  ) {
    const [focused, setFocused] = useState(false);
    return (
      <View style={styles.field}>
        {!hideLabel && <Text style={styles.label}>{label}</Text>}
        <View
          style={[
            styles.border,
            focused && styles.focused,
            error && styles.invalid,
          ]}
        >
          <TextInput
            placeholderTextColor={colors.secondary}
            {...props}
            onFocus={event => {
              setFocused(true);
              onFocus?.(event);
            }}
            onBlur={event => {
              setFocused(false);
              onBlur?.(event);
            }}
            ref={ref}
            accessibilityLabel={label}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, style]}
          />
          {accessory}
        </View>
        {!!error && (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {error}
          </Text>
        )}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { color: colors.text, fontSize: 15, fontWeight: '600' },
  border: {
    borderWidth: 1,
    borderColor: colors.inputBorder,
    backgroundColor: colors.subtle,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  focused: { borderColor: colors.primary, backgroundColor: colors.surface },
  invalid: { borderColor: colors.error },
  input: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    minHeight: 50,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  error: { color: colors.error, fontSize: 14 },
});
