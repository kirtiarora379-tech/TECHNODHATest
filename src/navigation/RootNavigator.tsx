import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { LoadingIndicator } from '../components/LoadingIndicator';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { LoginScreen } from '../screens/LoginScreen';
import { MyOrdersScreen } from '../screens/MyOrdersScreen';
import { OrderDetailsScreen } from '../screens/OrderDetailsScreen';
import { PaymentScreen } from '../screens/PaymentScreen';
import { ProductsScreen } from '../screens/ProductsScreen';
import { logout, restoreSession } from '../store/slices/authSlice';
import { hydrateOrders } from '../store/slices/orderSlice';
import { colors } from '../theme/colors';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const dispatch = useAppDispatch();
  const { user, initialization, operation, error } = useAppSelector(
    state => state.auth,
  );

  useEffect(() => {
    dispatch(restoreSession());
  }, [dispatch]);

  const userId = user?.id;
  useEffect(() => {
    if (userId !== undefined) {
      dispatch(hydrateOrders(userId));
    }
  }, [dispatch, userId]);

  if (initialization !== 'ready') {
    return (
      <SafeAreaView style={styles.screen}>
        {(initialization === 'failed' || initialization === 'cleanupFailed') &&
        operation === 'idle' ? (
          <View style={styles.errorPanel}>
            <Text accessibilityRole="header" style={styles.title}>
              {initialization === 'failed'
                ? 'Could not restore your session'
                : 'Could not remove your saved session'}
            </Text>
            <Text accessibilityLiveRegion="polite" style={styles.message}>
              {error}
            </Text>
            {initialization === 'failed' && (
              <AppButton
                label="Retry"
                onPress={() => dispatch(restoreSession())}
              />
            )}
            <AppButton
              label={
                initialization === 'failed' ? 'Sign out' : 'Retry sign-out'
              }
              onPress={() => dispatch(logout())}
            />
          </View>
        ) : (
          <LoadingIndicator
            label={
              operation === 'loggingOut'
                ? 'Signing out…'
                : 'Checking your session…'
            }
          />
        )}
      </SafeAreaView>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.pressed,
          headerTitleStyle: { color: colors.text, fontWeight: '700' },
          headerShadowVisible: false,
        }}
      >
        {user ? (
          <Stack.Group navigationKey={String(user.id)}>
            <Stack.Screen
              name="Products"
              component={ProductsScreen}
              options={{ title: 'Order Booking', headerShown: false }}
            />
            <Stack.Screen
              name="MyOrders"
              component={MyOrdersScreen}
              options={{ title: 'My Orders' }}
            />
            <Stack.Screen
              name="OrderDetails"
              component={OrderDetailsScreen}
              options={{ title: 'Order Details' }}
              getId={({ params }) => params.orderId}
            />
            <Stack.Screen
              name="Payment"
              component={PaymentScreen}
              getId={({ params }) => params.orderId}
            />
          </Stack.Group>
        ) : (
          <Stack.Screen
            name="Login"
            component={LoginScreen}
            options={{ headerShown: false }}
          />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
  },
  errorPanel: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: 24,
    gap: 16,
  },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  message: { fontSize: 16, color: colors.secondary },
});
