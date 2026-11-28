import { configureStore } from '@reduxjs/toolkit';
import React from 'react';
import { Provider } from 'react-redux';
import { Alert, Share, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { orderApi } from '../src/api/orderApi';
import { AppButton } from '../src/components/AppButton';
import { LoadingIndicator } from '../src/components/LoadingIndicator';
import { MyOrdersScreen } from '../src/screens/MyOrdersScreen';
import { OrderDetailsScreen } from '../src/screens/OrderDetailsScreen';
import { orderStorage } from '../src/services/orderStorage';
import { rootReducer, type RootState } from '../src/store';
import { orderLink } from '../src/utils/orderLink';
import { createOrder, summarizeCart } from '../src/utils/order';

jest.mock('react-native-keychain', () => ({}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

const user = {
  id: 42,
  username: 'demo',
  firstName: 'Demo',
  lastName: 'User',
  email: 'demo@example.com',
};
const snapshot = summarizeCart(
  [{ id: 1, title: 'Sample product', price: 9.99, stock: 1, thumbnail: '' }],
  { 1: 1 },
);
const order = createOrder(user.id, 51, snapshot);
const secondOrder = createOrder(user.id, 51, snapshot);
const otherOrder = createOrder(43, 51, snapshot);
const unknownOrder = createOrder(user.id, 51, snapshot);

function makeStore(
  hydration: RootState['orders']['hydration'] = 'ready',
  items = [order],
) {
  const initial = rootReducer(undefined, { type: 'test/init' });
  const preloadedState: RootState = {
    ...initial,
    auth: { ...initial.auth, user, initialization: 'ready' },
    orders: {
      ...initial.orders,
      hydration,
      items: hydration === 'ready' ? items : [],
      hydrationError: hydration === 'failed' ? 'Could not read orders.' : null,
    },
  };
  return configureStore({ reducer: rootReducer, preloadedState });
}

let renderer: ReactTestRenderer.ReactTestRenderer;

async function mount(screen: React.ReactElement, store = makeStore()) {
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <Provider store={store}>{screen}</Provider>,
    );
  });
}

function details(id = order.id, navigate = jest.fn()) {
  return (
    <OrderDetailsScreen
      navigation={
        { navigate } as unknown as React.ComponentProps<
          typeof OrderDetailsScreen
        >['navigation']
      }
      route={{ key: 'details', name: 'OrderDetails', params: { orderId: id } }}
    />
  );
}

async function press(label: string, index = 0) {
  const button = renderer.root
    .findAllByType(AppButton)
    .filter(node => node.props.label === label)[index];
  if (!button) {
    throw new Error(`Missing button: ${label}`);
  }
  await ReactTestRenderer.act(async () => {
    await button.props.onPress();
  });
}

function hasText(value: string) {
  return renderer.root
    .findAllByType(Text)
    .some(node => node.props.children === value);
}

afterEach(async () => {
  if (renderer) {
    await ReactTestRenderer.act(() => renderer.unmount());
  }
  jest.restoreAllMocks();
});

test('generates different order references from actual local order IDs', () => {
  expect(orderLink(order.id)).toBe(`orderapp://orders/${order.id}`);
  expect(orderLink(otherOrder.id)).toBe(`orderapp://orders/${otherOrder.id}`);
  expect(orderLink(order.id)).not.toBe(orderLink(otherOrder.id));
});

test('Order Details shares the displayed order reference with the native Share API', async () => {
  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  await mount(details());
  expect(hasText(order.id)).toBe(true);
  expect(hasText(orderLink(order.id))).toBe(true);

  await press('Share Order Link');
  expect(share).toHaveBeenCalledTimes(1);
  expect(share).toHaveBeenCalledWith({
    title: 'Order Booking link',
    message: orderLink(order.id),
  });
}, 20000);

test('a failed share tells the user how to copy the displayed reference', async () => {
  jest
    .spyOn(Share, 'share')
    .mockRejectedValue(new Error('Share sheet unavailable'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await mount(details());

  await press('Share Order Link');
  expect(alert).toHaveBeenCalledWith(
    'Could not share order link',
    'You can select the link and copy it from this screen.',
  );
  expect(hasText(orderLink(order.id))).toBe(true);
});

test('My Orders opens the selected order through normal navigation', async () => {
  jest.spyOn(orderApi, 'getUserCarts').mockResolvedValue([]);
  const navigate = jest.fn();
  await mount(
    <MyOrdersScreen
      navigation={
        { navigate } as unknown as React.ComponentProps<
          typeof MyOrdersScreen
        >['navigation']
      }
      route={{ key: 'my-orders', name: 'MyOrders' }}
    />,
    makeStore('ready', [order, secondOrder]),
  );

  await press('Open order', 1);
  expect(navigate).toHaveBeenCalledWith('OrderDetails', {
    orderId: secondOrder.id,
  });
  expect(navigate).toHaveBeenCalledTimes(1);
});

test('Order Details opens Payment for the same order', async () => {
  const navigate = jest.fn();
  await mount(details(order.id, navigate));
  await press('Proceed to Payment');
  expect(navigate).toHaveBeenCalledWith('Payment', { orderId: order.id });
});

test.each([otherOrder.id, unknownOrder.id])(
  'unknown and foreign orders use the same generic screen',
  async id => {
    await mount(details(id), makeStore('ready', [order, otherOrder]));
    expect(hasText('Order Not Found')).toBe(true);
    expect(hasText(id)).toBe(false);
    expect(renderer.root.findAllByType(AppButton)).toHaveLength(0);
  },
);

test('Order Details shows loading until hydration completes', async () => {
  await mount(details(), makeStore('loading'));
  expect(renderer.root.findByType(LoadingIndicator)).toBeDefined();
  expect(hasText('Order Not Found')).toBe(false);
});

test('Order Details retries a hydration error and displays the saved order', async () => {
  const load = jest.spyOn(orderStorage, 'load').mockResolvedValue([order]);
  await mount(details(), makeStore('failed'));
  expect(hasText('Could not load saved orders')).toBe(true);
  expect(hasText('Order Not Found')).toBe(false);

  await press('Retry saved orders');
  expect(load).toHaveBeenCalledWith(user.id);
  expect(hasText(order.id)).toBe(true);
});
