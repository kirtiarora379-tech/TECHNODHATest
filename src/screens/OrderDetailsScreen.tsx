import React, { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  Alert,
  Image,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { LoadingIndicator } from '../components/LoadingIndicator';
import { PaymentStatusBadge } from '../components/PaymentStatusBadge';
import { PaymentHistory } from '../components/PaymentHistory';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import type { RootStackParamList } from '../navigation/types';
import { selectOrderDetails } from '../store/selectors/orderDetailsSelectors';
import { selectNeedsPaymentCheck } from '../store/selectors/paymentSelectors';
import { hydrateOrders } from '../store/slices/orderSlice';
import { colors } from '../theme/colors';
import { cardSurface } from '../theme/surfaces';
import type { OrderItem } from '../types/order';
import { formatUsd } from '../utils/money';
import { orderLink } from '../utils/orderLink';

type Props = NativeStackScreenProps<RootStackParamList, 'OrderDetails'>;

function OrderLine({ item }: { item: OrderItem }) {
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <View style={styles.line}>
      {!!item.thumbnail && !imageFailed && (
        <Image
          source={{ uri: item.thumbnail }}
          onError={() => setImageFailed(true)}
          style={styles.image}
          resizeMode="contain"
        />
      )}
      <View style={styles.lineText}>
        <Text style={styles.itemName}>{item.title}</Text>
        <Text style={styles.message}>
          {formatUsd(item.unitPriceCents)} each · Quantity {item.quantity}
        </Text>
        <Text style={styles.itemName}>
          Subtotal {formatUsd(item.totalCents)}
        </Text>
      </View>
    </View>
  );
}

export function OrderDetailsScreen({ navigation, route }: Props) {
  const { orderId } = route.params;
  const dispatch = useAppDispatch();
  const userId = useAppSelector(state => state.auth.user?.id);
  const details = useAppSelector(state => selectOrderDetails(state, orderId));
  const needsCheck = useAppSelector(state =>
    selectNeedsPaymentCheck(state, orderId),
  );

  if (details.status === 'loading') {
    return (
      <SafeAreaView style={styles.screen}>
        <LoadingIndicator label="Loading order details..." />
      </SafeAreaView>
    );
  }

  if (details.status !== 'ready') {
    return (
      <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.title}>
              {details.status === 'failed'
                ? 'Could not load saved orders'
                : 'Order Not Found'}
            </Text>
            <Text style={styles.message}>
              {details.status === 'failed'
                ? details.error ?? 'Try loading your saved orders again.'
                : 'This order is unavailable for your account.'}
            </Text>
            {details.status === 'failed' && userId !== undefined && (
              <AppButton
                label="Retry saved orders"
                onPress={() => dispatch(hydrateOrders(userId))}
              />
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const { order } = details;
  const link = orderLink(order.id);
  const paymentAction = needsCheck
    ? 'Check Payment Status'
    : order.paymentStatus === 'PENDING'
    ? 'Proceed to Payment'
    : order.paymentStatus === 'FAILED'
    ? 'Retry Payment'
    : undefined;

  async function shareLink() {
    try {
      await Share.share({ title: 'Order Booking link', message: link });
    } catch {
      Alert.alert(
        'Could not share order link',
        'You can select the link and copy it from this screen.',
      );
    }
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            Order summary
          </Text>
          <Text selectable style={styles.reference}>
            {order.id}
          </Text>
          <Text style={styles.message}>
            Created {new Date(order.createdAt).toLocaleString()}
          </Text>
          {order.items.map(item => (
            <OrderLine key={item.productId} item={item} />
          ))}
          <View style={styles.totalPanel}>
            <View style={styles.totalLabel}>
              <Text style={styles.itemName}>Order total</Text>
              <Text style={styles.message}>
                {order.totalQuantity}{' '}
                {order.totalQuantity === 1 ? 'item' : 'items'}
              </Text>
            </View>
            <Text style={styles.total}>
              {formatUsd(order.totalAmountCents)}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            Payment status
          </Text>
          <PaymentStatusBadge status={order.paymentStatus} />
          {order.paymentStatus === 'SUCCESS' && (
            <Text style={styles.message}>Payment successful.</Text>
          )}
          {order.paymentStatus === 'CANCELLED' && (
            <Text style={styles.message}>Payment cancelled.</Text>
          )}
          {paymentAction && (
            <AppButton
              label={paymentAction}
              onPress={() =>
                navigation.navigate('Payment', { orderId: order.id })
              }
            />
          )}
        </View>

        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>
            Order link
          </Text>
          <View style={styles.linkPanel}>
            <Text selectable style={styles.reference}>
              {link}
            </Text>
          </View>
          <Text style={styles.message}>
            Share this order reference as text.
          </Text>
          <AppButton
            label="Share Order Link"
            variant="secondary"
            onPress={shareLink}
          />
        </View>

        <PaymentHistory attempts={order.paymentHistory} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: {
    padding: 16,
    gap: 12,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  card: {
    ...cardSurface,
    padding: 16,
    gap: 12,
  },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  message: { fontSize: 14, lineHeight: 21, color: colors.secondary },
  reference: { fontSize: 13, lineHeight: 19, color: colors.secondary },
  linkPanel: { backgroundColor: colors.subtle, borderRadius: 12, padding: 12 },
  totalPanel: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  totalLabel: { flexShrink: 1, gap: 2 },
  total: { fontSize: 22, fontWeight: '800', color: colors.text },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  lineText: { flex: 1, minWidth: 0, gap: 4 },
  image: {
    width: 60,
    height: 60,
    borderRadius: 12,
    backgroundColor: colors.subtle,
  },
  itemName: { fontWeight: '600', color: colors.text },
});
