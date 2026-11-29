import { API_BASE } from "./api";

export interface RealtimeEvent {
  type: string;
  event?: string;
  data?: unknown;
}

export function connectRealtime(
  onEvent: (event: RealtimeEvent) => void,
  onConnectionChange?: (connected: boolean) => void
): () => void {
  let stopped = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let socket: WebSocket | undefined;

  const connect = () => {
    const token = localStorage.getItem("token");
    if (stopped || !token) {
      onConnectionChange?.(false);
      return;
    }

    const url = new URL(API_BASE);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = "/ws";
    url.search = "";
    socket = new WebSocket(import.meta.env.VITE_WS_URL || url.toString());

    socket.onopen = () => socket?.send(JSON.stringify({ type: "auth", token }));
    socket.onmessage = (message) => {
      try {
        const event = JSON.parse(String(message.data)) as RealtimeEvent;
        if (event.type === "connected") {
          onConnectionChange?.(true);
          return;
        }
        onEvent(event);
      } catch (error) {
        console.error("Unable to process realtime update:", error);
      }
    };
    socket.onerror = () => onConnectionChange?.(false);
    socket.onclose = (event) => {
      onConnectionChange?.(false);
      if (!stopped && event.code !== 4401 && localStorage.getItem("token")) {
        retryTimer = setTimeout(connect, 3000);
      }
    };
  };

  connect();
  return () => {
    stopped = true;
    if (retryTimer) clearTimeout(retryTimer);
    socket?.close();
  };
}
