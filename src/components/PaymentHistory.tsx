import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';
import { cardSurface } from '../theme/surfaces';
import type { PaymentAttempt } from '../types/order';
import { formatUsd } from '../utils/money';
import { PaymentStatusBadge } from './PaymentStatusBadge';

export function PaymentHistory({
  attempts,
  failureShownFor,
}: {
  attempts: readonly PaymentAttempt[];
  failureShownFor?: string;
}) {
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        Payment history
      </Text>
      {attempts.length === 0 ? (
        <Text style={styles.message}>No payment attempts yet.</Text>
      ) : (
        [...attempts].reverse().map(attempt => (
          <View key={attempt.id} style={styles.entry}>
            <View style={styles.entryTop}>
              <PaymentStatusBadge status={attempt.status} />
              <Text style={styles.amount}>
                {formatUsd(attempt.amountCents)}
              </Text>
            </View>
            <Text selectable style={styles.reference}>
              {attempt.id}
            </Text>
            <Text style={styles.message}>
              Started {new Date(attempt.createdAt).toLocaleString()}
            </Text>
            {attempt.completedAt && (
              <Text style={styles.message}>
                Completed {new Date(attempt.completedAt).toLocaleString()}
              </Text>
            )}
            {attempt.failureReason && attempt.id !== failureShownFor && (
              <Text style={styles.error}>
                We couldn’t complete this payment.
              </Text>
            )}
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...cardSurface,
    padding: 16,
    gap: 12,
  },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  message: { fontSize: 15, color: colors.secondary },
  reference: { fontSize: 13, lineHeight: 19, color: colors.secondary },
  error: { fontSize: 14, color: colors.error },
  amount: { fontSize: 16, fontWeight: '700', color: colors.text },
  entryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 6,
  },
  entry: {
    gap: 5,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
});
