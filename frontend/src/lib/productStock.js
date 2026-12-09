const units = value => Math.max(0, Math.floor(Number(value) || 0));

export const variantAvailableStock = variant => Math.max(0,
  units(variant?.stock) - units(variant?.reserved));

export const productAvailableStock = product => product.available_stock != null
  ? units(product.available_stock)
  : (product.variants || []).filter(variant => variant.is_active !== false)
    .reduce((total, variant) => total + variantAvailableStock(variant), 0);

export const showProductStock = (product, location) => product.stock_display?.[location] !== false;
