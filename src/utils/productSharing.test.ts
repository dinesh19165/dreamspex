import { describe, expect, it } from 'vitest';
import {
  getFacebookShareUrl,
  getProductShareMessage,
  getProductShareText,
  getProductShareUrl,
  getWhatsAppShareUrl,
} from './productSharing';

const product = {
  id: 17,
  backendId: 'frame/17',
  variantId: 'variant blue',
  name: 'Premium Black Aviator Sunglasses',
  price: 949,
};

describe('product sharing', () => {
  it('creates a direct product URL and preserves the selected variant', () => {
    expect(getProductShareUrl(product, 'https://shop.example'))
      .toBe('https://shop.example/products/frame%2F17?variantId=variant+blue');
  });

  it('creates product share text with its current price and direct URL', () => {
    const url = getProductShareUrl(product, 'https://shop.example');
    expect(getProductShareText(product)).toContain('Premium Black Aviator Sunglasses');
    expect(getProductShareText(product)).toContain('Price: ₹949');
    expect(getProductShareMessage(product, url)).toContain(`View Product: ${url}`);
  });

  it('builds the official WhatsApp and Facebook share URLs', () => {
    const url = getProductShareUrl(product, 'https://shop.example');
    const message = getProductShareMessage(product, url);
    expect(getWhatsAppShareUrl(message)).toBe(`https://wa.me/?text=${encodeURIComponent(message)}`);
    expect(getFacebookShareUrl(url)).toBe(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`);
  });

  it('uses the public numeric product identifier when no backend identifier exists', () => {
    expect(getProductShareUrl({ ...product, backendId: undefined, variantId: undefined }, 'https://shop.example'))
      .toBe('https://shop.example/products/17');
  });
});
