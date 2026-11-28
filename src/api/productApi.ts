import type { ProductResponse } from '../types/product';
import { publicClient } from './axiosClient';

export const productApi = {
  async list() {
    const { data } = await publicClient.get<ProductResponse>('/products', {
      params: { limit: 0, select: 'id,title,price,stock,thumbnail' },
    });
    if (
      !Array.isArray(data?.products) ||
      data.products.some(
        product =>
          !product ||
          !Number.isSafeInteger(product.id) ||
          product.id <= 0 ||
          typeof product.title !== 'string' ||
          typeof product.thumbnail !== 'string' ||
          typeof product.price !== 'number' ||
          !Number.isFinite(product.price) ||
          product.price < 0 ||
          !Number.isSafeInteger(product.stock) ||
          product.stock < 0,
      ) ||
      new Set(data.products.map(product => product.id)).size !==
        data.products.length
    ) {
      throw new Error('Invalid product catalog.');
    }
    return data.products;
  },
};
