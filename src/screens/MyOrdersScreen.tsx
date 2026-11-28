import React, { useEffect } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { PaymentStatusBadge } from '../components/PaymentStatusBadge';
import { LoadingIndicator } from '../components/LoadingIndicator';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import type { RootStackParamList } from '../navigation/types';
import { fetchDemoCarts, hydrateOrders } from '../store/slices/orderSlice';
import { colors } from '../theme/colors';
import { cardSurface } from '../theme/surfaces';
import { formatUsd } from '../utils/money';

type Props = NativeStackScreenProps<RootStackParamList, 'MyOrders'>;

export function MyOrdersScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const userId = useAppSelector(state => state.auth.user?.id);
  const { items, hydration, hydrationError, demoCarts, demoStatus } =
    useAppSelector(state => state.orders);

  useEffect(() => {
    if (userId !== undefined) {
      dispatch(fetchDemoCarts(userId));
    }
  }, [dispatch, userId]);

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
      {hydration === 'idle' || hydration === 'loading' ? (
        <LoadingIndicator label="Loading saved orders…" />
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.amount}>
                  {formatUsd(item.totalAmountCents)}
                </Text>
                <PaymentStatusBadge status={item.paymentStatus} />
              </View>
              <Text style={styles.message}>
                {item.totalQuantity}{' '}
                {item.totalQuantity === 1 ? 'item' : 'items'} ·{' '}
                {new Date(item.createdAt).toLocaleString()}
              </Text>
              <Text selectable style={styles.id}>
                {item.id}
              </Text>
              <AppButton
                label="Open order"
                variant="secondary"
                onPress={() =>
                  navigation.navigate('OrderDetails', { orderId: item.id })
                }
              />
            </View>
          )}
          ListEmptyComponent={
            hydration === 'failed' ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Could not load orders</Text>
                <Text style={styles.error}>{hydrationError}</Text>
                {userId !== undefined && (
                  <AppButton
                    label="Retry saved orders"
                    onPress={() => dispatch(hydrateOrders(userId))}
                  />
                )}
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>No orders yet</Text>
                <Text style={styles.message}>
                  Orders you book on this device will appear here.
                </Text>
              </View>
            )
          }
          ListFooterComponent={
            <View style={styles.demo}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                Remote demo carts
              </Text>
              {demoStatus === 'loading' && (
                <Text style={styles.message}>Loading demo carts…</Text>
              )}
              {demoStatus === 'ready' && (
                <Text style={styles.message}>
                  {demoCarts.length} read-only carts from DummyJSON.
                </Text>
              )}
              {demoStatus === 'failed' && userId !== undefined && (
                <>
                  <Text style={styles.error}>Could not load demo carts.</Text>
                  <AppButton
                    label="Retry demo carts"
                    onPress={() => dispatch(fetchDemoCarts(userId))}
                  />
                </>
              )}
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { padding: 16, gap: 12 },
  card: {
    ...cardSurface,
    padding: 16,
    gap: 12,
    marginBottom: 12,
  },
  cardTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  amount: { color: colors.text, fontSize: 22, fontWeight: '800' },
  id: { color: colors.secondary, fontSize: 13, lineHeight: 19 },
  message: { color: colors.secondary, fontSize: 15 },
  sectionTitle: { color: colors.text, fontWeight: '700', fontSize: 17 },
  demo: {
    gap: 8,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.subtle,
  },
  error: { color: colors.error },
});
