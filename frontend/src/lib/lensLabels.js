// Private catalog names belong in admin. Customers see technical index labels.
export const lensIndexLabel=index=>/^1\.\d{2}$/.test(String(index?.index_value||''))?`Indeks ${index.index_value}`:'Indeks lensa terpilih';
