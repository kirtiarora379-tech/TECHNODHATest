import React, { type ComponentRef, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { AppInput } from '../components/AppInput';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { clearError, login } from '../store/slices/authSlice';
import { colors } from '../theme/colors';
import { cardSurface } from '../theme/surfaces';
import { type LoginErrors, validateLogin } from '../utils/validation';

export function LoginScreen() {
  const dispatch = useAppDispatch();
  const { operation, error } = useAppSelector(state => state.auth);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<LoginErrors>({});
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const busy = operation === 'loggingIn';

  function submit() {
    if (operation !== 'idle') {
      return;
    }
    const credentials = { username: username.trim(), password };
    const validationErrors = validateLogin(credentials);
    setErrors(validationErrors);
    if (validationErrors.username || validationErrors.password) {
      return;
    }
    Keyboard.dismiss();
    dispatch(login(credentials));
  }

  function clearFieldError(field: keyof LoginErrors) {
    setErrors(current => ({ ...current, [field]: undefined }));
    if (error) {
      dispatch(clearError());
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          style={styles.scroll}
        >
          <View style={styles.card}>
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={styles.title}>
                Order Booking
              </Text>
              <Text style={styles.subtitle}>Sign in to your account.</Text>
            </View>
            <AppInput
              label="Username"
              placeholder="Enter your username"
              autoComplete="username"
              value={username}
              error={errors.username}
              editable={!busy}
              onChangeText={value => {
                setUsername(value);
                clearFieldError('username');
              }}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordInput.current?.focus()}
            />
            <AppInput
              ref={passwordInput}
              label="Password"
              placeholder="Enter your password"
              autoComplete="current-password"
              value={password}
              error={errors.password}
              editable={!busy}
              onChangeText={value => {
                setPassword(value);
                clearFieldError('password');
              }}
              secureTextEntry={!showPassword}
              returnKeyType="done"
              onSubmitEditing={submit}
              accessory={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? 'Hide password' : 'Show password'
                  }
                  onPress={() => setShowPassword(visible => !visible)}
                  style={styles.toggle}
                >
                  <Text style={styles.toggleText}>
                    {showPassword ? 'Hide' : 'Show'}
                  </Text>
                </Pressable>
              }
            />
            {!!error && (
              <Text accessibilityLiveRegion="polite" style={styles.error}>
                {error}
              </Text>
            )}
          </View>
        </ScrollView>
        <View style={styles.footer}>
          <View style={styles.footerContent}>
            <AppButton
              label={busy ? 'Signing in...' : 'Login'}
              busy={busy}
              disabled={operation === 'loggingOut'}
              onPress={submit}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  keyboard: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    ...cardSurface,
    marginVertical: 'auto',
    padding: 24,
    gap: 20,
  },
  footer: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  footerContent: { width: '100%', maxWidth: 460 },
  heading: { gap: 8 },
  title: { fontSize: 32, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 16, color: colors.secondary },
  toggle: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  toggleText: { color: colors.primary, fontWeight: '700' },
  error: {
    color: colors.error,
    backgroundColor: colors.errorSoft,
    padding: 12,
    borderRadius: 10,
    fontSize: 14,
  },
});
