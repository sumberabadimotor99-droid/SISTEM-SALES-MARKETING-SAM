'use strict';
// Logika murni perhitungan harga grosir (tanpa akses database) agar mudah diuji.
// Semua harga dalam Rupiah bulat.

/**
 * @param {{base_price:number}} product
 * @param {{min_qty:number, price:number}[]} tiers  tier harga per jumlah
 * @param {number} qty
 * @param {{name:string, discount_percent:number}|null} level  level pelanggan
 */
function calculatePrice(product, tiers, qty, level = null) {
  if (!Number.isInteger(qty) || qty < 1) throw new Error('Jumlah harus bilangan bulat >= 1');

  const sorted = [...tiers].sort((a, b) => a.min_qty - b.min_qty);
  let tierPrice = product.base_price;
  let appliedTier = null;
  for (const t of sorted) {
    if (qty >= t.min_qty) { tierPrice = t.price; appliedTier = t; }
  }

  const discountPercent = level ? level.discount_percent : 0;
  const unitPrice = Math.round(tierPrice * (1 - discountPercent / 100));
  const subtotal = unitPrice * qty;

  const nextTier = sorted.find((t) => t.min_qty > qty) || null;
  let hint = null;
  if (nextTier) {
    const nextUnit = Math.round(nextTier.price * (1 - discountPercent / 100));
    hint = {
      min_qty: nextTier.min_qty,
      add_qty: nextTier.min_qty - qty,
      unit_price: nextUnit,
      saving_vs_now: Math.max(0, subtotal - nextUnit * nextTier.min_qty),
    };
  }

  return {
    qty,
    base_price: product.base_price,
    tier_min_qty: appliedTier ? appliedTier.min_qty : 1,
    tier_price: tierPrice,
    level: level ? level.name : null,
    discount_percent: discountPercent,
    unit_price: unitPrice,
    subtotal,
    next_tier: hint,
  };
}

module.exports = { calculatePrice };
