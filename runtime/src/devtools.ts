/** A message of the DevTools protocol, either way. */
export interface Message {
  id?: number;
  method?: string;
  params?: Record<string, any>;
  sessionId?: string;
  result?: Record<string, any>;
  error?: { message: string };
}

/** How long one DevTools command may take. A window that isn't drawing never answers a screenshot. */
const COMMAND_MS = 20_000;

/** A DevTools connection: to a whole browser, or straight to one page of a desktop app's window. */
export class DevTools {
  private next = 0;
  private pending = new Map<number, { resolve: (r: Record<string, any>) => void; reject: (e: Error) => void }>();
  private listeners = new Set<(m: Message) => void>();

  private constructor(private socket: WebSocket) {
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as Message;
      if (message.id !== undefined) {
        const waiting = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) waiting?.reject(new Error(message.error.message));
        else waiting?.resolve(message.result ?? {});
      } else for (const listen of this.listeners) listen(message);
    });
    socket.addEventListener("close", () => {
      for (const waiting of this.pending.values()) waiting.reject(new Error("The browser closed."));
      this.pending.clear();
    });
  }

  static async connect(address: string): Promise<DevTools> {
    const socket = new WebSocket(address);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", () => reject(new Error("Couldn't reach the browser.")), { once: true });
    });
    return new DevTools(socket);
  }

  send(method: string, params: object = {}, sessionId?: string): Promise<Record<string, any>> {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`The browser didn't answer (${method}).`));
      }, COMMAND_MS);
      const done =
        <T>(settle: (value: T) => void) =>
        (value: T) => (clearTimeout(timer), settle(value));
      this.pending.set(id, { resolve: done(resolve), reject: done(reject) });
      if (this.socket.readyState !== WebSocket.OPEN) return void this.pending.get(id)!.reject(new Error("The browser closed."));
      this.socket.send(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }));
    });
  }

  listen(listener: (m: Message) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  close() {
    this.socket.close();
  }
}
