import React, { useEffect, useState } from 'react';
import { api, apiError } from '../lib/api';
import { productLensChoices } from './ProductLensTypeChoices';
import { TintingPicker } from './CheckoutTinting';

export default function ProductTintingOptions({ product, quantity, value, onChange, disabled }) {
  const selected = productLensChoices(product).find(row => row.lens_type_id === value.lens_type_id);
  const enabled = Boolean(selected?.enable_tinting && !selected.frame_only && selected.is_active !== false);
  const [colors, setColors] = useState(null), [loading, setLoading] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (!enabled && value.tinting) onChange({ ...value, tinting: null }); }, [enabled, value, onChange]);
  const load = async () => {
    if (loading) return;
    setLoading(true); setError('');
    try { const { data } = await api.get('/tinting'); setColors(data.items || []); }
    catch (err) { setError(apiError(err, 'Warna tinting belum dapat dimuat.')); }
    finally { setLoading(false); }
  };
  if (!enabled) return null;
  return <TintingPicker compact item={{ id: product.id, product, quantity, tinting: value.tinting }}
    colors={colors} loading={loading} load={load} loadError={error} disabled={disabled}
    onSelect={tinting => onChange({ ...value, tinting })} />;
}
