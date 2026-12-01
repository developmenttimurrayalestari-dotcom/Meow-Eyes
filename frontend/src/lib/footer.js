export const DEFAULT_FOOTER = {
  brand_name: 'Meow Eyes',
  description: 'Marketplace kacamata online dengan ratusan pilihan frame & lensa. Stylish, premium, dan playful — buat mata kucingmu makin glow.',
  help_heading: 'Bantuan',
  explore_heading: 'Eksplorasi',
  faq_label: 'FAQ',
  contact_label: 'Kontak',
  copyright: '© {year} Meow Eyes — Crafted with 🐾 for cat-eyed humans.',
};

export const footerText = data => Object.fromEntries(Object.entries(DEFAULT_FOOTER)
  .map(([key,fallback])=>[key,typeof data?.[key]==='string'?data[key]:fallback]));
export const footerCopyright = text => text.replace(/\{year\}/g,String(new Date().getFullYear()));
