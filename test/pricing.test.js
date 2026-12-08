'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { calculatePrice } = require('../src/pricing');

const product = { base_price: 55000 };
const tiers = [{ min_qty: 48, price: 49000 }, { min_qty: 12, price: 52000 }];

test('di bawah tier pertama pakai harga eceran', () => {
  const r = calculatePrice(product, tiers, 5);
  assert.equal(r.unit_price, 55000);
  assert.equal(r.subtotal, 275000);
  assert.equal(r.next_tier.min_qty, 12);
  assert.equal(r.next_tier.add_qty, 7);
});

test('batas tier tepat (12) sudah dapat harga tier', () => {
  assert.equal(calculatePrice(product, tiers, 12).unit_price, 52000);
  assert.equal(calculatePrice(product, tiers, 47).unit_price, 52000);
  assert.equal(calculatePrice(product, tiers, 48).unit_price, 49000);
});

test('tier tertinggi tidak punya next_tier', () => {
  assert.equal(calculatePrice(product, tiers, 100).next_tier, null);
});

test('diskon level dihitung dari harga tier', () => {
  const r = calculatePrice(product, tiers, 12, { name: 'Agen', discount_percent: 5 });
  assert.equal(r.unit_price, 49400);
  assert.equal(r.subtotal, 592800);
});

test('hint hemat memperhitungkan level', () => {
  const r = calculatePrice(product, tiers, 40, { name: 'Agen', discount_percent: 5 });
  // sekarang 40 x 49400 = 1.976.000 ; 48 x 46550 = 2.234.400 -> tidak hemat total, saving 0
  assert.equal(r.next_tier.unit_price, 46550);
  assert.equal(r.next_tier.saving_vs_now, 0);
});

test('qty tidak valid ditolak', () => {
  assert.throws(() => calculatePrice(product, tiers, 0));
  assert.throws(() => calculatePrice(product, tiers, 1.5));
});
