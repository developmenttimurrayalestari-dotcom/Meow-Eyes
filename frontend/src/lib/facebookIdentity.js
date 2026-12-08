export function navigateToFacebook(url) {
  const target = new URL(url);
  if (target.protocol !== 'https:' || target.host !== 'www.facebook.com' ||
      !/^\/v\d+\.0\/dialog\/oauth$/.test(target.pathname) || target.username || target.password) {
    throw new Error('Alamat login Facebook tidak valid.');
  }
  window.location.assign(target.href);
}

