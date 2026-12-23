// Stand-in for Netlify Blobs in tests and local development. Forgets everything when it stops.
export function memoryStore() {
  const data = new Map();
  return {
    get: async (key) => (data.has(key) ? JSON.parse(data.get(key)) : null),
    setJSON: async (key, value) => { data.set(key, JSON.stringify(value)); },
    delete: async (key) => { data.delete(key); },
    list: async ({ prefix }) => ({ blobs: [...data.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })) }),
  };
}
