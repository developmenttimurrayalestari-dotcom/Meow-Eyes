"""Shipping voucher limits must affect the payable checkout total."""
import asyncio
from datetime import timedelta
from decimal import Decimal as D
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock

import pytest

from mysql import commerce, vouchers
from mysql.base import utcnow


@pytest.mark.parametrize('cap,expected', [(10000, 10000), (30000, 20000), (0, 0), (None, 20000)])
def test_checkout_shipping_voucher_limit(monkeypatch, cap, expected):
    monkeypatch.setenv('APP_ENV', 'test')
    monkeypatch.setenv('ENABLE_MOCK_PAYMENTS', '1')
    monkeypatch.setenv('SHIPPING_PROVIDER', 'mock')
    monkeypatch.setenv('PAYMENT_PROVIDER', 'mock')
    address = NS(province='DKI Jakarta')
    item = NS(subtotal=D('100000'), has_flash=False)
    voucher = NS(discount_type='free_shipping', max_discount=None if cap is None else D(cap))
    monkeypatch.setattr(commerce, 'priced_cart', AsyncMock(return_value=([item], 100)))
    monkeypatch.setattr(commerce, 'checkout_benefits', AsyncMock(return_value=(
        [voucher], D(0), True, None, D(0), 0, D(0), [])))
    monkeypatch.setattr(vouchers, 'cashback_snapshot', AsyncMock(return_value=[]))
    import services_mock
    monkeypatch.setattr(services_mock, 'everpro_cost', lambda *args: [
        {'cost': 20000, 'courier_code': 'JNE', 'service_code': 'REG'}])
    req = NS(address_id='address', selected_item_ids=['item'], courier_code='JNE', service_code='REG')
    quote = asyncio.run(commerce.checkout_quote(NS(scalar=AsyncMock(return_value=address)), NS(user_id='user'), req))
    assert quote.shipping_discount == D(expected)
    assert quote.shipping_cost == D(20000 - expected)
    assert quote.total == D(120000 - expected)


def test_roulette_free_shipping_still_covers_full_fare():
    voucher = NS(discount_type='free_shipping', max_discount=D(10000))
    assert commerce.shipping_benefit_discount(D(20000), [voucher], NS(reward_type='free_shipping')) == D(20000)
    assert commerce.shipping_benefit_discount(D(20000), []) == 0


@pytest.mark.parametrize('kind,value,cap,expected', [('nominal', 30000, 10000, 10000), ('percent', 50, 10000, 10000)])
def test_other_discount_types_also_respect_maximum(kind, value, cap, expected):
    now = utcnow()
    voucher = NS(is_active=True, start_at=now-timedelta(days=1), end_at=now+timedelta(days=1),
                 min_purchase=D(0), used_count=0, quota=100, discount_type=kind,
                 discount_value=D(value), max_discount=D(cap))
    assert commerce.voucher_amount(voucher, D(100000)) == (D(expected), False)
