# Order Booking & Payment Management

A React Native CLI technical assessment that demonstrates secure sign-in, live product selection, device-local order booking, mock payments, and authenticated in-app order navigation and native order sharing. It uses DummyJSON for the catalog and simulated cart API.

## Stack and architecture

React Native 0.88.1, TypeScript, React Navigation Native Stack, Redux Toolkit, Axios, Keychain, AsyncStorage 2.2.0, and Jest.

| Path                            | Responsibility                                                               |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `src/api`                       | Shared Axios transport and typed authentication, product, and cart requests  |
| `src/store`                     | Auth, products, cart, orders, and selectors                                  |
| `src/services`                  | Secure session storage, serialized order storage, and the local mock gateway |
| `src/navigation`                | Typed native-stack routes and authentication guards                          |
| `src/screens`, `src/components` | Authentication, catalog, order history, Order Details, and Payment UI        |
| `__tests__`                     | Session, booking, payment, persistence, and navigation tests                 |

## Run locally

Install Node.js 22.11 or newer, JDK 17, and Android Studio. Use the Android SDK, build tools, and NDK versions specified in `android/build.gradle`. Set `ANDROID_HOME`, add `platform-tools` to `PATH`, and start an emulator or connect a USB-debugging device.

```sh
npm ci
npm start
```

In another terminal, run `npm run android` when you are ready to build and install the app manually. The Android application ID is `com.technodhatest`.

Sign in with one of the public demo accounts listed in the official [DummyJSON authentication documentation](https://dummyjson.com/docs/auth). Use a second demo account for the ownership test.

## Authentication and API

| Endpoint               | Purpose                                                   |
| ---------------------- | --------------------------------------------------------- |
| `POST /auth/login`     | Exchange demo credentials for access and refresh tokens   |
| `GET /auth/me`         | Confirm the signed-in user and restore the session        |
| `POST /auth/refresh`   | Replace an expired access token                           |
| `GET /products`        | Fetch the full catalog and only the fields the app uses   |
| `GET /carts/user/{id}` | Read the signed-in user's remote demo carts               |
| `POST /carts/add`      | Simulate booking selected products for the signed-in user |

Keychain stores the tokens. Redux keeps the active profile and operation state. The Axios request interceptor attaches a Bearer token to authenticated requests. Eligible concurrent 401s share one refresh, and each original request retries once. A failed refresh that invalidates the session signs the user out. Temporary network failures retain the stored session for another check.

## Products and orders

Search and pull to refresh the live catalog, select quantities within available stock, and select **Book Order**. Booking rechecks prices and stock, sends the selected product IDs and quantities, and saves an immutable item and price snapshot. Totals are calculated in integer USD cents using the displayed unit prices. DummyJSON's discounted cart total does not change the local payable amount. [DummyJSON products](https://dummyjson.com/docs/products)

DummyJSON cart creation is simulated and the server may reuse cart IDs. The app creates a URL-safe ID with the account ID, timestamp, and random suffix. AsyncStorage saves orders and payment history under a versioned key for the authenticated user. Booking and payment writes use a serialized storage queue. **My Orders** shows that account's local orders and lists the remote demo cart count separately. [DummyJSON carts](https://dummyjson.com/docs/carts)

## Mock payments

No real financial transaction occurs and no payment gateway is connected. The mock service uses a 1.6-second response window. In **Payment**, select **Simulate Success**, **Simulate Failure**, or **Simulate Cancellation** before tapping **Pay**. Payment uses the existing order's saved total.

| Current state          | Allowed transition                                                               |
| ---------------------- | -------------------------------------------------------------------------------- |
| `PENDING`              | `PROCESSING` when the first attempt is saved                                     |
| `PROCESSING`           | `SUCCESS`, `FAILED`, or `CANCELLED` when the result is saved                     |
| `FAILED`               | `PROCESSING` when **Retry Payment** starts another attempt on the existing order |
| `SUCCESS`, `CANCELLED` | Terminal                                                                         |

Each transaction has its own ID. A Redux guard and serialized storage validation prevent concurrent attempts on the same order. A retry keeps the order ID, amount, and prior attempts. The initial processing record saves the selected outcome and expected completion time. Reopening an unresolved payment verifies that record locally. **Check Payment Status** repeats the check when necessary. Reconciliation updates the same transaction, and an unresolved attempt blocks another payment.

## Order Details and native sharing

Open **My Orders > Open order** to see the saved items, unit prices, quantities, total, payment status, and transaction history. Payment actions use the same order ID. Return from Payment with **View Order Details**. Orders outside the signed-in account show **Order Not Found**.

**Share Order Link** sends the generated `orderapp://orders/{orderId}` reference to Android's native share sheet. You can share it through available apps such as WhatsApp, Telegram, or email.

## Verification

### Automated checks

```sh
npx tsc --noEmit
npm run lint
npm test -- --runInBand
```

### Manual Android run and APK build

From the project root on Windows, start Metro with `npm start`. In a second terminal, run the Android CLI or build the debug APK manually:

```powershell
npm run android
# Or generate the debug APK manually
cd android
.\gradlew.bat :app:assembleDebug
```

For macOS or Linux, use `./gradlew :app:assembleDebug` from `android`. The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Native share sheet verification is pending a manual Android build and installation.

### Manual Android checklist

After manually installing the updated Android app:

1. Sign in with a demo account. Search the catalog, select an in-stock quantity, and book an order.
2. Open **My Orders > Open order**. Check the order ID, item quantities, prices, total, and payment status.
3. Tap **Share Order Link** and choose an app from the share sheet. Verify the outgoing text contains `orderapp://orders/` followed by that order's actual ID.
4. Simulate a failed payment and retry from Order Details. Confirm the order ID stays the same and both attempts remain in the history.
5. Reopen the app and check the saved order and payment history. Sign out and use another demo account to verify order isolation.

## Completed assessment features

- **Core:** Secure sign-in and session restoration, live product selection, simulated booking, local order history, all five mock payment states, same-order retry, Order Details, and native order reference sharing.
- **Advanced:** Shared Axios token refresh with a bounded retry, asynchronous Redux state, and interrupted payment reconciliation.
- **Automated coverage:** Authentication, booking, persistence, payment, Order Details navigation, ownership checks, and sharing.

## Known Limitations and Future Enhancements

### Deep Linking

The current application supports generating and sharing an order reference through Android's native share sheet. External deep link navigation, including cold-start and warm-start handling, is not included in the current submission.

Although native custom URL schemes can be implemented without a third-party SDK, their clickability across messaging and email applications is inconsistent.

A future enhancement would introduce verified HTTPS Android App Links using a hosted domain and domain association configuration, or a suitable third-party deep linking service, to provide a reliable external sharing and application-opening experience.

This mandatory assessment requirement remains incomplete in the current submission.

### Push Notifications

Remote push notifications and simulated notification navigation are not implemented in the current submission.

A production-ready push notification implementation would require Firebase Cloud Messaging configuration, device registration token management and a trusted notification-sending service or backend integration.

Future implementation can support order-related notifications and navigation to the corresponding Order Details screen when a notification is opened.

### Local Order Persistence

Orders and payment history are stored locally on the device. Sharing an order reference does not synchronize or transfer order data between devices.

Cross-device order access would require backend storage and synchronization.

### Other limitations

Clearing application data or uninstalling removes local history. DummyJSON requires connectivity for authentication and booking. An unsaved booking snapshot can be retried during the current session. Permanently missing or corrupt mock payment records cannot be confirmed externally.
