import { formatIDR } from './api';

export function voucherLimitText(voucher) {
  const nominal = voucher.discount_type === 'nominal' ? Number(voucher.discount_value) : null;
  const configured = voucher.max_discount == null ? null : Number(voucher.max_discount);
  const limit = nominal == null ? configured : configured == null ? nominal : Math.min(nominal, configured);
  const cashback = voucher.voucher_type === 'cashback';
  return `Maksimal ${cashback ? 'cashback' : 'potongan'}: ${limit == null ? 'tanpa batas nominal' : formatIDR(limit)}`;
}
