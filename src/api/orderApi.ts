import type {
  CartRequest,
  RemoteCart,
  RemoteCartResponse,
} from '../types/order';
import { authorizedClient } from './axiosClient';

export const orderApi = {
  async getUserCarts(userId: number) {
    const { data } = await authorizedClient.get<RemoteCartResponse>(
      `/carts/user/${userId}`,
    );
    if (
      !Array.isArray(data?.carts) ||
      data.carts.some(cart => cart.userId !== userId)
    ) {
      throw new Error('Invalid demo carts response.');
    }
    return data.carts;
  },

  async create(request: CartRequest): Promise<number> {
    const { data } = await authorizedClient.post<RemoteCart>(
      '/carts/add',
      request,
    );
    const quantities = new Map(
      request.products.map(item => [item.id, item.quantity]),
    );
    if (
      !Number.isSafeInteger(data?.id) ||
      data.id <= 0 ||
      data.userId !== request.userId ||
      data.totalProducts !== quantities.size ||
      data.totalQuantity !==
        request.products.reduce((sum, item) => sum + item.quantity, 0) ||
      !Array.isArray(data.products) ||
      data.products.length !== quantities.size ||
      new Set(data.products.map(item => item?.id)).size !== quantities.size ||
      !data.products.every(
        item => item && quantities.get(item.id) === item.quantity,
      )
    ) {
      throw new Error('Invalid booking confirmation.');
    }
    return data.id;
  },
};
