import { voucherLimitText } from './vouchers';
jest.mock('./api', () => ({formatIDR: value => `Rp ${value}`}));

test.each([
  [{discount_type:'free_shipping',max_discount:10000}, 'Maksimal potongan: Rp 10000'],
  [{discount_type:'percent',max_discount:25000}, 'Maksimal potongan: Rp 25000'],
  [{discount_type:'nominal',discount_value:50000,max_discount:10000}, 'Maksimal potongan: Rp 10000'],
  [{discount_type:'nominal',discount_value:50000}, 'Maksimal potongan: Rp 50000'],
  [{voucher_type:'cashback',discount_type:'percent',max_discount:30000}, 'Maksimal cashback: Rp 30000'],
  [{discount_type:'free_shipping'}, 'Maksimal potongan: tanpa batas nominal'],
  [{discount_type:'free_shipping',max_discount:0}, 'Maksimal potongan: Rp 0'],
])('explains voucher limit %#', (voucher, expected) => {
  expect(voucherLimitText(voucher)).toBe(expected);
});
