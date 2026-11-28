import React, { memo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import { changeQuantity } from '../store/slices/cartSlice';
import { colors } from '../theme/colors';
import { cardSurface } from '../theme/surfaces';
import type { Product } from '../types/product';
import { dollarsToCents, formatUsd } from '../utils/money';

export const ProductRow = memo(function CatalogProductRow({
  product,
}: {
  product: Product;
}) {
  const dispatch = useAppDispatch();
  const quantity = useAppSelector(state => state.cart[product.id] ?? 0);
  const locked = useAppSelector(state =>
    Boolean(state.orders.bookingRequestId || state.orders.pendingSave),
  );
  const [failedImage, setFailedImage] = useState<string>();
  const canAdd = !locked && quantity < product.stock;
  const canRemove = !locked && quantity > 0;

  return (
    <View style={styles.row}>
      <View style={styles.thumbnail}>
        {product.thumbnail && failedImage !== product.thumbnail ? (
          <Image
            accessibilityLabel={product.title}
            source={{ uri: product.thumbnail }}
            resizeMode="contain"
            onError={() => setFailedImage(product.thumbnail)}
            style={styles.image}
          />
        ) : (
          <Text style={styles.fallback}>No image</Text>
        )}
      </View>
      <View style={styles.content}>
        <Text style={styles.title}>{product.title}</Text>
        <Text style={styles.price}>
          {formatUsd(dollarsToCents(product.price))}
        </Text>
        <Text
          style={
            quantity > product.stock || product.stock === 0
              ? styles.error
              : styles.stock
          }
        >
          {product.stock > 0 ? `${product.stock} in stock` : 'Out of stock'}
        </Text>
        <View style={styles.stepper}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Decrease ${product.title} quantity`}
            accessibilityState={{ disabled: !canRemove }}
            disabled={!canRemove}
            onPress={() => dispatch(changeQuantity(product.id, -1))}
            style={[styles.step, !canRemove && styles.disabled]}
          >
            <Text style={styles.symbol}>−</Text>
          </Pressable>
          <Text
            accessibilityLabel={`${product.title} selected quantity ${quantity}`}
            style={styles.quantity}
          >
            {quantity}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Increase ${product.title} quantity`}
            accessibilityState={{ disabled: !canAdd }}
            disabled={!canAdd}
            onPress={() => dispatch(changeQuantity(product.id, 1))}
            style={[styles.step, styles.add, !canAdd && styles.disabled]}
          >
            <Text style={styles.symbol}>+</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    ...cardSurface,
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    gap: 14,
  },
  thumbnail: {
    width: 76,
    height: 76,
    borderRadius: 12,
    backgroundColor: colors.subtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: { width: '100%', height: '100%' },
  fallback: { color: colors.secondary, fontSize: 12 },
  content: { flex: 1, minWidth: 0, gap: 4 },
  title: { color: colors.text, fontWeight: '700', fontSize: 16 },
  price: { color: colors.text, fontWeight: '800', fontSize: 17 },
  stock: { color: colors.success, fontSize: 13, fontWeight: '600' },
  error: { color: colors.error, fontSize: 14 },
  stepper: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  step: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: colors.subtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: { backgroundColor: colors.primarySoft },
  disabled: { opacity: 0.45 },
  symbol: { color: colors.primary, fontSize: 22, fontWeight: '700' },
  quantity: {
    color: colors.text,
    minWidth: 30,
    textAlign: 'center',
    fontWeight: '600',
  },
});
