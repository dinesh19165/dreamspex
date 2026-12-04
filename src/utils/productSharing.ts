import type { Product } from '../types';
import { formatINR } from './currency';

type ShareableProduct = Pick<Product, 'id' | 'backendId' | 'variantId' | 'name' | 'price'>;

export function getProductShareUrl(product: ShareableProduct, origin = window.location.origin): string {
  const productId = product.backendId ?? String(product.id);
  const url = new URL(`/products/${encodeURIComponent(productId)}`, origin);
  if (product.variantId) url.searchParams.set('variantId', product.variantId);
  return url.toString();
}

export function getProductShareText(product: Pick<ShareableProduct, 'name' | 'price'>): string {
  return `Check out this product on DreamSpex!\n${product.name}\nPrice: ${formatINR(product.price)}`;
}

export function getProductShareMessage(product: Pick<ShareableProduct, 'name' | 'price'>, url: string): string {
  return `${getProductShareText(product)}\nView Product: ${url}`;
}

export function getWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function getFacebookShareUrl(url: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}
