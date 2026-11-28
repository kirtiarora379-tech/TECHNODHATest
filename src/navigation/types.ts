export type RootStackParamList = {
  Login: undefined;
  Products: undefined;
  MyOrders: undefined;
  OrderDetails: { orderId: string };
  Payment: { orderId: string };
};
