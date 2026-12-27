// Stand-in for Netlify Blobs in tests and local development. Forgets everything when it stops.
export function memoryStore() {
  const data = new Map();
  return {
    get: async (key, { type } = {}) => (!data.has(key) ? null : type === 'json' ? JSON.parse(data.get(key)) : data.get(key)),
    set: async (key, value) => { data.set(key, value); },
    setJSON: async (key, value) => { data.set(key, JSON.stringify(value)); },
    delete: async (key) => { data.delete(key); },
    list: async ({ prefix }) => ({ blobs: [...data.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })) }),
  };
}
