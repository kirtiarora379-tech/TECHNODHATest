import React, { useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItem,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '../components/AppButton';
import { AppInput } from '../components/AppInput';
import { LoadingIndicator } from '../components/LoadingIndicator';
import { ProductRow } from '../components/ProductRow';
import { useAppDispatch } from '../hooks/useAppDispatch';
import { useAppSelector } from '../hooks/useAppSelector';
import type { RootStackParamList } from '../navigation/types';
import { getSession } from '../services/session';
import { store } from '../store';
import {
  selectCanBook,
  selectCartSummary,
} from '../store/selectors/cartSelectors';
import { logout } from '../store/slices/authSlice';
import { clearCart } from '../store/slices/cartSlice';
import { bookOrder, hydrateOrders } from '../store/slices/orderSlice';
import { fetchProducts } from '../store/slices/productSlice';
import { colors } from '../theme/colors';
import type { Product } from '../types/product';
import { formatUsd } from '../utils/money';

type Props = NativeStackScreenProps<RootStackParamList, 'Products'>;
const renderProduct: ListRenderItem<Product> = ({ item }) => (
  <ProductRow product={item} />
);
const productKey = (item: Product) => String(item.id);
const productSeparator = () => <View style={styles.separator} />;

export function ProductsScreen({ navigation }: Props) {
  const dispatch = useAppDispatch();
  const user = useAppSelector(state => state.auth.user);
  const catalog = useAppSelector(state => state.products);
  const summary = useAppSelector(selectCartSummary);
  const canBook = useAppSelector(selectCanBook);
  const { bookingRequestId, bookingError, pendingSave, hydrationError } =
    useAppSelector(state => state.orders);
  const [search, setSearch] = useState('');
  const busy = Boolean(bookingRequestId);
  const visibleProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query
      ? catalog.items.filter(product =>
          product.title.toLowerCase().includes(query),
        )
      : catalog.items;
  }, [catalog.items, search]);

  useEffect(() => {
    dispatch(fetchProducts());
  }, [dispatch]);

  async function submit() {
    Keyboard.dismiss();
    const { generation } = getSession();
    const result = await dispatch(bookOrder());
    if (
      bookOrder.fulfilled.match(result) &&
      getSession().generation === generation &&
      store.getState().auth.user?.id === result.payload.userId &&
      navigation.isFocused()
    ) {
      navigation.navigate('Payment', { orderId: result.payload.id });
    }
  }

  const orderSummary = pendingSave ?? summary;

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={styles.screen}
    >
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.title}>
            Order Booking
          </Text>
          {!!user && (
            <Text style={styles.welcome} numberOfLines={2}>
              Welcome, {user.firstName}{' '}
              <Text style={styles.username}>@{user.username}</Text>
            </Text>
          )}
        </View>
        <View style={styles.links}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => navigation.navigate('MyOrders')}
            style={[
              styles.link,
              styles.ordersLink,
              busy && styles.linkDisabled,
            ]}
          >
            <Text style={styles.linkText}>My Orders</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => dispatch(logout())}
            style={styles.link}
          >
            <Text style={styles.linkText}>Logout</Text>
          </Pressable>
        </View>
      </View>

      {catalog.loaded && (
        <View style={styles.search}>
          <AppInput
            label="Search products"
            placeholder="Search products..."
            hideLabel
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
          />
        </View>
      )}
      {!!catalog.error && (
        <View style={styles.notice}>
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {catalog.error}
          </Text>
          <AppButton
            label="Retry products"
            onPress={() => dispatch(fetchProducts())}
            disabled={busy}
          />
        </View>
      )}

      {!catalog.loaded && !catalog.error ? (
        <LoadingIndicator label="Loading products…" />
      ) : (
        <FlatList
          style={styles.catalog}
          data={visibleProducts}
          keyExtractor={productKey}
          renderItem={renderProduct}
          ItemSeparatorComponent={productSeparator}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshing={catalog.loaded && catalog.loading}
          onRefresh={busy ? undefined : () => dispatch(fetchProducts())}
          ListEmptyComponent={
            catalog.loaded && !catalog.error ? (
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>
                  {search.trim() ? 'No matches' : 'No products'}
                </Text>
                <Text style={styles.message}>
                  {search.trim()
                    ? 'Try a different search.'
                    : 'Pull down to refresh the catalog.'}
                </Text>
              </View>
            ) : undefined
          }
        />
      )}

      <View style={styles.summary}>
        <View style={styles.summaryLine}>
          <View style={styles.summaryText}>
            <Text style={styles.summaryLabel}>Order total</Text>
            <Text style={styles.message}>
              {orderSummary.totalQuantity}{' '}
              {orderSummary.totalQuantity === 1 ? 'item' : 'items'} selected
            </Text>
            {summary.totalQuantity > 0 && !busy && !pendingSave && (
              <Pressable
                accessibilityRole="button"
                onPress={() => dispatch(clearCart())}
                style={styles.clear}
              >
                <Text style={styles.linkText}>Clear selection</Text>
              </Pressable>
            )}
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.total}>
            {!catalog.loaded && !pendingSave && orderSummary.totalQuantity > 0
              ? catalog.error
                ? 'Total unavailable'
                : 'Loading total...'
              : formatUsd(orderSummary.totalAmountCents)}
          </Text>
        </View>
        {catalog.loaded && !summary.valid && !pendingSave && (
          <Text style={styles.error}>
            Some selected quantities exceed current availability. Adjust
            quantities or clear the selection.
          </Text>
        )}
        {!!bookingError && (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {bookingError}
          </Text>
        )}
        {!!hydrationError && user && (
          <View style={styles.noticeInline}>
            <Text style={styles.error}>{hydrationError}</Text>
            <AppButton
              label="Retry saved orders"
              onPress={() => dispatch(hydrateOrders(user.id))}
            />
          </View>
        )}
        <AppButton
          label={
            busy
              ? 'Booking…'
              : pendingSave
              ? 'Retry saving order'
              : 'Book Order'
          }
          busy={busy}
          disabled={!canBook && !busy}
          onPress={submit}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heading: { flexGrow: 1, flexShrink: 1, flexBasis: 124, minWidth: 0, gap: 2 },
  title: { fontSize: 21, fontWeight: '800', color: colors.text },
  welcome: { fontSize: 14, fontWeight: '600', color: colors.text },
  username: { fontSize: 13, color: colors.secondary },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  link: {
    paddingHorizontal: 9,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 12,
  },
  ordersLink: { backgroundColor: colors.primarySoft },
  linkDisabled: { opacity: 0.55 },
  linkText: { color: colors.pressed, fontWeight: '700', fontSize: 14 },
  search: { marginHorizontal: 16, marginTop: 12 },
  catalog: { flex: 1 },
  list: { padding: 16, flexGrow: 1 },
  separator: { height: 10 },
  message: { fontSize: 14, lineHeight: 20, color: colors.secondary },
  empty: {
    padding: 20,
    gap: 6,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  error: { fontSize: 14, lineHeight: 20, color: colors.error },
  notice: {
    marginHorizontal: 16,
    marginTop: 10,
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.errorSoft,
  },
  noticeInline: { gap: 8 },
  summary: {
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 8,
  },
  summaryLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  summaryText: { flexShrink: 1 },
  summaryLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  total: { color: colors.text, fontSize: 22, fontWeight: '800' },
  clear: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
});
