// Probes are made from the main process to avoid CORS/origin restrictions on localhost requests.
const PROBES = {
  ollama: {
    path: '/',
    // The root endpoint replies "Ollama is running"
    check: async (res) => res.ok && (await res.text()).includes('Ollama is running') ? 'running' : 'other'
  },
  'llama.cpp': {
    path: '/health',
    // 200 once ready, 503 while the model is still loading
    check: async (res) => res.status === 200 ? 'running' : res.status === 503 ? 'loading' : 'other'
  }
};

/**
 * Checks whether the given provider's server is responding on a port.
 * @param {string} name - The provider name ('ollama' or 'llama.cpp')
 * @param {number} port - The port to probe on localhost
 * @returns {Promise<'running'|'loading'|'other'|'stopped'>} 'other' means something else
 * is answering on the port; 'stopped' means nothing responded.
 */
async function probeProvider(name, port) {
  const probe = PROBES[name];
  if (!probe) {
    throw new Error(`Unknown provider: ${name}`);
  }
  try {
    const res = await fetch(`http://127.0.0.1:${port}${probe.path}`, { signal: AbortSignal.timeout(1500) });
    return await probe.check(res);
  } catch {
    return 'stopped';
  }
}

export { probeProvider };
