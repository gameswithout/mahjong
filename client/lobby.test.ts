import { afterEach, describe, expect, it, vi } from "vitest";

import type { AccelByteSDK } from "@accelbyte/sdk";

import {
  createLobbyConnection,
  type LobbyMessage,
  type LobbySocket,
} from "./lobby";

function fakeSocket() {
  let openCallback: (() => unknown) | undefined;
  let closeCallback: ((event: CloseEvent) => unknown) | undefined;
  let messageCallback: ((message: LobbyMessage) => unknown) | undefined;
  let errorCallback: ((error: unknown) => unknown) | undefined;
  let disconnected = false;

  const publish = vi.fn();
  const socket: LobbySocket = {
    sendSetUserStatus: publish,
    connect() {},
    disconnect() {
      disconnected = true;
    },
    onOpen(callback) {
      openCallback = callback;
      return { removeEventListener: () => (openCallback = undefined) };
    },
    onClose(callback) {
      closeCallback = callback;
      return { removeEventListener: () => (closeCallback = undefined) };
    },
    onMessage(callback) {
      messageCallback = callback;
      return { removeEventListener: () => (messageCallback = undefined) };
    },
    onError(callback) {
      errorCallback = callback;
      return { removeEventListener: () => (errorCallback = undefined) };
    },
  };

  return {
    socket,
    publish,
    emitOpen() {
      openCallback?.();
    },
    emitClose() {
      closeCallback?.(new CloseEvent("close"));
    },
    emitMessage(message: LobbyMessage) {
      messageCallback?.(message);
    },
    emitError(error: unknown) {
      errorCallback?.(error);
    },
    isDisconnected() {
      return disconnected;
    },
  };
}

describe("createLobbyConnection", () => {
  afterEach(() => vi.useRealTimers());
  it("publishes online presence on connect and refreshes it until disconnect", () => {
    vi.useFakeTimers();
    const fake = fakeSocket();
    const connection = createLobbyConnection({} as AccelByteSDK, {
      onOpen() {}, onMessage() {}, onClose() {}, onError() {},
    }, () => fake.socket);
    expect(fake.publish).not.toHaveBeenCalled();
    fake.emitOpen();
    expect(fake.publish).toHaveBeenLastCalledWith({ id: "presence-1", availability: 1, activity: "" });
    vi.advanceTimersByTime(30_000);
    expect(fake.publish).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("online"));
    expect(fake.publish).toHaveBeenCalledTimes(3);
    fake.emitClose();
    vi.advanceTimersByTime(60_000);
    expect(fake.publish).toHaveBeenCalledTimes(3);
    fake.emitOpen();
    expect(fake.publish).toHaveBeenCalledTimes(4);
    connection.disconnect();
    window.dispatchEvent(new Event("online"));
    vi.advanceTimersByTime(60_000);
    expect(fake.publish).toHaveBeenCalledTimes(4);
  });
  it("reports open, messages, close, and cleans up listeners", () => {
    const fake = fakeSocket();
    const events: string[] = [];
    const connection = createLobbyConnection(
      {} as AccelByteSDK,
      {
        onOpen: () => events.push("open"),
        onMessage: (message) =>
          events.push(typeof message === "string" ? message : message.type ?? "message"),
        onClose: () => events.push("close"),
        onError: () => events.push("error"),
      },
      () => fake.socket,
    );

    fake.emitOpen();
    fake.emitMessage({ type: "connectNotif" });
    fake.emitClose();
    expect(events).toEqual(["open", "connectNotif", "close"]);

    connection.disconnect();
    expect(fake.isDisconnected()).toBe(true);
    fake.emitOpen();
    fake.emitMessage({ type: "unexpected-after-cleanup" });
    expect(events).toEqual(["open", "connectNotif", "close"]);
  });

  it("maps raw socket failures to a safe error", () => {
    const fake = fakeSocket();
    let observed: { code: string; message: string } | undefined;
    createLobbyConnection(
      {} as AccelByteSDK,
      {
        onOpen: () => undefined,
        onMessage: () => undefined,
        onClose: () => undefined,
        onError: (error) => {
          observed = { code: error.code, message: error.message };
        },
      },
      () => fake.socket,
    );

    fake.emitError(new Error("access-token-must-not-render"));
    expect(observed).toEqual({
      code: "network",
      message: "Lobby could not be reached. Please retry.",
    });
  });
});
