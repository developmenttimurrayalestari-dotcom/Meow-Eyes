import { backendBaseUrl } from './backendUrl';

test.each([
  ['', 'https://www.meoweyes.com', ''],
  ['https://meoweyes.com', 'https://www.meoweyes.com', ''],
  ['https://www.meoweyes.com/', 'https://meoweyes.com', ''],
  ['https://meoweyes.com/', 'https://meoweyes.com', ''],
  ['https://www.meoweyes.com', 'https://www.meoweyes.com', ''],
  ['https://api.meoweyes.com/', 'https://www.meoweyes.com', 'https://api.meoweyes.com'],
  ['https://other.example.com', 'https://www.meoweyes.com', 'https://other.example.com'],
  ['http://localhost:8001/', 'http://localhost:3000', 'http://localhost:8001'],
  ['https://meoweyes.com:4001', 'https://meoweyes.com', 'https://meoweyes.com:4001'],
  ['https://meoweyes.com/backend', 'https://www.meoweyes.com', 'https://meoweyes.com/backend'],
  ['/backend/', 'https://www.meoweyes.com', '/backend'],
  ['http://meoweyes.com', 'https://www.meoweyes.com', 'http://meoweyes.com'],
  ['https://meoweyes.com', 'null', 'https://meoweyes.com'],
])('resolves configured backend %s on %s', (configured, origin, expected) => {
  expect(backendBaseUrl(configured, origin)).toBe(expected);
});

test.each(['https://meoweyes.com', 'https://www.meoweyes.com'])('API requests follow current browser host %s', origin => {
  const apiBase = backendBaseUrl('https://meoweyes.com', origin) + '/api';
  expect(new URL(apiBase+'/products', origin).href).toBe(origin+'/api/products');
});
