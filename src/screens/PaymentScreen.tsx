import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { PaymentStatusBadge } from '../components/PaymentStatusBadge';
import { PaymentHistory } from '../components/PaymentHistory';
import { LoadingIndicator } from '../components/LoadingIndicator';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import type { RootStackParamList } from '../navigation/types';
import {
  selectCanSubmitPayment,
  selectNeedsPaymentCheck,
  selectPaymentOperation,
  selectPaymentOrder,
} from '../store/selectors/paymentSelectors';
import { hydrateOrders, runPayment } from '../store/slices/orderSlice';
import { colors } from '../theme/colors';
import { cardSurface } from '../theme/surfaces';
import { mockOutcomes, type MockOutcome } from '../types/order';
import { formatUsd } from '../utils/money';

type Props = NativeStackScreenProps<RootStackParamList, 'Payment'>;

const outcomeLabels: Record<MockOutcome, string> = {
  SUCCESS: 'Simulate Success',
  FAILED: 'Simulate Failure',
  CANCELLED: 'Simulate Cancellation',
};

export function PaymentScreen({ navigation, route }: Props) {
  const { orderId } = route.params;
  const dispatch = useAppDispatch();
  const userId = useAppSelector(state => state.auth.user?.id);
  const hydration = useAppSelector(state => state.orders.hydration);
  const order = useAppSelector(state => selectPaymentOrder(state, orderId));
  const operation = useAppSelector(state =>
    selectPaymentOperation(state, orderId),
  );
  const verification = useAppSelector(state =>
    selectNeedsPaymentCheck(state, orderId),
  );
  const canPay = useAppSelector(state =>
    selectCanSubmitPayment(state, orderId, 'pay'),
  );
  const canRetry = useAppSelector(state =>
    selectCanSubmitPayment(state, orderId, 'retry'),
  );
  const [outcome, setOutcome] = useState<MockOutcome>('SUCCESS');

  useFocusEffect(
    useCallback(() => {
      if (hydration === 'ready') {
        dispatch(runPayment({ mode: 'reconcile', orderId }));
      }
    }, [dispatch, hydration, orderId]),
  );

  const attempt = order?.paymentHistory[order.paymentHistory.length - 1];
  const paying = Boolean(
    operation?.requestId && operation.mode !== 'reconcile',
  );
  const checking = Boolean(
    operation?.requestId && operation.mode === 'reconcile',
  );

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
      {hydration === 'idle' || hydration === 'loading' ? (
        <LoadingIndicator label="Loading order..." />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {order ? (
            <>
              <View style={styles.hero}>
                <Text accessibilityRole="header" style={styles.heroLabel}>
                  {order.paymentStatus === 'SUCCESS'
                    ? 'Amount paid'
                    : 'Order total'}
                </Text>
                <Text style={styles.heroAmount}>
                  {formatUsd(
                    order.paymentStatus === 'SUCCESS'
                      ? attempt?.amountCents ?? order.totalAmountCents
                      : order.totalAmountCents,
                  )}
                </Text>
                <PaymentStatusBadge status={order.paymentStatus} />
              </View>

              <View style={styles.card}>
                {order.paymentStatus === 'SUCCESS' && (
                  <>
                    <View style={[styles.feedback, styles.success]}>
                      <Text
                        accessibilityLiveRegion="polite"
                        style={styles.successText}
                      >
                        Payment successful! Your order has been confirmed.
                      </Text>
                    </View>
                    {!!attempt && (
                      <Text selectable style={styles.reference}>
                        Transaction {attempt.id}
                      </Text>
                    )}
                    {!!attempt?.completedAt && (
                      <Text style={styles.message}>
                        Completed{' '}
                        {new Date(attempt.completedAt).toLocaleString()}
                      </Text>
                    )}
                  </>
                )}
                {order.paymentStatus === 'CANCELLED' && (
                  <View style={[styles.feedback, styles.cancelled]}>
                    <Text
                      accessibilityLiveRegion="polite"
                      style={styles.message}
                    >
                      Your payment has been cancelled.
                    </Text>
                  </View>
                )}
                {order.paymentStatus === 'FAILED' && !paying && (
                  <View style={[styles.feedback, styles.failure]}>
                    <Text accessibilityLiveRegion="polite" style={styles.error}>
                      We couldn’t complete your payment. Please try again.
                    </Text>
                  </View>
                )}
                {paying && (
                  <View style={[styles.feedback, styles.processing]}>
                    <Text
                      accessibilityLiveRegion="polite"
                      style={styles.processingText}
                    >
                      Your payment is being processed. Please wait a moment.
                    </Text>
                  </View>
                )}

                {(canPay || canRetry || paying) && (
                  <>
                    <Text accessibilityRole="header" style={styles.title}>
                      Demo payment controls
                    </Text>
                    <Text style={styles.message}>
                      Choose an outcome to try. No real payment will be made.
                    </Text>
                    <View
                      accessibilityRole="radiogroup"
                      style={styles.outcomes}
                    >
                      {mockOutcomes.map(value => (
                        <Pressable
                          key={value}
                          accessibilityRole="radio"
                          accessibilityLabel={outcomeLabels[value]}
                          accessibilityState={{
                            checked: outcome === value,
                            disabled: paying,
                          }}
                          disabled={paying}
                          onPress={() => setOutcome(value)}
                          style={[
                            styles.outcome,
                            outcome === value && styles.selected,
                            paying && styles.disabled,
                          ]}
                        >
                          <View
                            style={[
                              styles.radio,
                              outcome === value && styles.radioSelected,
                            ]}
                          >
                            {outcome === value && (
                              <View style={styles.radioDot} />
                            )}
                          </View>
                          <Text style={styles.outcomeText}>
                            {outcomeLabels[value]}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <AppButton
                      label={
                        paying
                          ? 'Processing payment...'
                          : canRetry
                          ? 'Retry Payment'
                          : 'Pay'
                      }
                      busy={paying}
                      onPress={() =>
                        dispatch(
                          runPayment({
                            mode: canRetry ? 'retry' : 'pay',
                            orderId,
                            outcome,
                          }),
                        )
                      }
                    />
                  </>
                )}

                {verification && !paying && (
                  <>
                    <View style={[styles.feedback, styles.unconfirmed]}>
                      <Text
                        accessibilityLiveRegion="polite"
                        style={styles.unconfirmedText}
                      >
                        {checking
                          ? 'We’re checking your payment status.'
                          : 'We’re unable to confirm your payment status right now. Please check the status before trying again.'}
                      </Text>
                    </View>
                    <AppButton
                      label={
                        checking
                          ? 'Checking payment status...'
                          : 'Check Payment Status'
                      }
                      busy={checking}
                      onPress={() =>
                        dispatch(runPayment({ mode: 'reconcile', orderId }))
                      }
                    />
                  </>
                )}
                {!verification &&
                  !paying &&
                  !canPay &&
                  !canRetry &&
                  (order.paymentStatus === 'PENDING' ||
                    order.paymentStatus === 'FAILED') && (
                    <Text style={styles.message}>
                      This order does not have a payable amount.
                    </Text>
                  )}
                {(order.paymentStatus === 'SUCCESS' ||
                  order.paymentStatus === 'CANCELLED' ||
                  (order.paymentStatus === 'FAILED' && !paying)) && (
                  <AppButton
                    label="View Order Details"
                    variant="secondary"
                    onPress={() =>
                      navigation.popTo('OrderDetails', { orderId })
                    }
                  />
                )}
              </View>

              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.title}>
                  Order summary
                </Text>
                <Text selectable style={styles.reference}>
                  {order.id}
                </Text>
                {order.items.map(item => (
                  <View key={item.productId} style={styles.item}>
                    <Text style={styles.itemName}>
                      {item.title} × {item.quantity}
                    </Text>
                    <Text style={styles.message}>
                      {formatUsd(item.totalCents)}
                    </Text>
                  </View>
                ))}
              </View>

              <PaymentHistory
                attempts={order.paymentHistory}
                failureShownFor={
                  order.paymentStatus === 'FAILED' && !paying
                    ? attempt?.id
                    : undefined
                }
              />
            </>
          ) : (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.title}>
                {hydration === 'failed'
                  ? 'Could not load saved orders'
                  : 'Order not found'}
              </Text>
              <Text style={styles.message}>
                {hydration === 'failed'
                  ? 'We couldn’t load your saved orders. Please try again.'
                  : 'This order is unavailable for your account.'}
              </Text>
              {hydration === 'failed' && userId !== undefined && (
                <AppButton
                  label="Retry saved orders"
                  onPress={() => dispatch(hydrateOrders(userId))}
                />
              )}
            </View>
          )}
        </ScrollView>
      )}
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
  card: { ...cardSurface, padding: 16, gap: 12 },
  hero: {
    ...cardSurface,
    padding: 18,
    gap: 8,
    backgroundColor: colors.primarySoft,
  },
  heroLabel: { color: colors.pressed, fontSize: 15, fontWeight: '700' },
  heroAmount: { color: colors.text, fontSize: 32, fontWeight: '800' },
  title: { color: colors.text, fontWeight: '700', fontSize: 18 },
  message: { color: colors.secondary, fontSize: 15, lineHeight: 22 },
  reference: { color: colors.secondary, fontSize: 13, lineHeight: 19 },
  feedback: { padding: 12, borderRadius: 12 },
  success: { backgroundColor: colors.successSoft },
  successText: {
    color: colors.success,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 22,
  },
  failure: { backgroundColor: colors.errorSoft },
  error: { color: colors.error, fontSize: 15, lineHeight: 22 },
  cancelled: { backgroundColor: colors.subtle },
  processing: { backgroundColor: colors.primarySoft },
  processingText: { color: colors.pressed, fontSize: 15, lineHeight: 22 },
  unconfirmed: { backgroundColor: colors.pendingSoft },
  unconfirmedText: { color: colors.pending, fontSize: 15, lineHeight: 22 },
  outcomes: { gap: 8 },
  outcome: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  selected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  disabled: { opacity: 0.65 },
  radio: {
    width: 18,
    height: 18,
    borderWidth: 1,
    borderColor: colors.secondary,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: colors.primary },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  outcomeText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  item: {
    gap: 4,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingTop: 10,
  },
  itemName: { color: colors.text, fontSize: 15, fontWeight: '600' },
});
