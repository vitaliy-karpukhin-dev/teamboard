import { useEffect } from "react";

export function useBoardEvents(boardId: number, token: string, synchronize: () => void) {
  useEffect(() => {
    let socket: WebSocket | undefined;
    let timer: number | undefined;
    let stopped = false;
    let retryDelay = 500;

    function connect() {
      const url = new URL(`/api/boards/${boardId}/events`, window.location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const connection = new WebSocket(url);
      socket = connection;
      connection.onopen = () => connection.send(token);
      connection.onmessage = ({ data }) => {
        if (data !== "sync") return;
        retryDelay = 500;
        synchronize();
      };
      connection.onclose = ({ code }) => {
        if (stopped) return;
        if (code === 1008) {
          synchronize();
          return;
        }
        timer = window.setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 10_000);
      };
    }

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      socket?.close();
    };
  }, [boardId, token, synchronize]);
}
