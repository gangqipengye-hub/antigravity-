import { isLoopbackDebuggerUrl } from './security.mjs';

export function parseDevToolsActivePort(text) {
  const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 1) return null;
  const port = Number(lines[0]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const browserPath = lines[1] && lines[1].startsWith('/') ? lines[1] : null;
  return { port, browserPath };
}

export class CdpClient {
  constructor(wsUrl) {
    if (!isLoopbackDebuggerUrl(wsUrl)) {
      throw new Error('CDP endpoint must be loopback');
    }
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ws = null;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const onError = (event) => {
        reject(event?.error || new Error('CDP websocket failed'));
      };
      ws.addEventListener('open', () => {
        ws.removeEventListener('error', onError);
        resolve();
      });
      ws.addEventListener('error', onError);
      ws.addEventListener('message', (event) => this.#onMessage(event.data));
      ws.addEventListener('close', () => {
        for (const waiter of this.pending.values()) waiter.reject(new Error('CDP closed'));
        this.pending.clear();
      });
    });
  }

  on(method, handler) {
    const list = this.listeners.get(method) || [];
    list.push(handler);
    this.listeners.set(method, list);
  }

  send(method, params = {}, sessionId) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('CDP is not connected'));
    }
    const id = this.nextId++;
    const message = { id, method, params };
    if (sessionId) message.sessionId = sessionId;
    this.ws.send(JSON.stringify(message));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 15000);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
    });
  }

  close() {
    try { this.ws?.close(); } catch { /* ignore */ }
  }

  #onMessage(raw) {
    let message;
    try {
      message = JSON.parse(typeof raw === 'string' ? raw : Buffer.from(raw).toString('utf8'));
    } catch {
      return;
    }
    if (message.id && this.pending.has(message.id)) {
      const waiter = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message || 'CDP error'));
      else waiter.resolve(message.result);
      return;
    }
    if (message.method) {
      const list = this.listeners.get(message.method) || [];
      for (const handler of list) {
        try { handler(message.params || {}, message.sessionId); } catch (error) {
          console.error('[miya] CDP handler failed', error.message);
        }
      }
    }
  }
}

export async function discoverBrowserSocket(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/version`);
  if (!response.ok) throw new Error(`DevTools version HTTP ${response.status}`);
  const body = await response.json();
  const wsUrl = body.webSocketDebuggerUrl;
  if (!isLoopbackDebuggerUrl(wsUrl)) throw new Error('Refusing non-loopback DevTools URL');
  return wsUrl;
}

export function buildLaunchArgs() {
  return [
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
  ];
}

export function bootstrapSource({ base, token }) {
  const config = JSON.stringify({ base, token });
  return `(() => {
    if (window.__MIYA_THEME_2__) return;
    window.__MIYA_THEME_2__ = true;
    const config = ${config};
    import(config.base + '/miya-loop/host.js')
      .then((mod) => mod.mount(config))
      .catch((error) => {
        window.__MIYA_THEME_2__ = false;
        console.warn('[miya] mount failed', error);
      });
  })();`;
}
