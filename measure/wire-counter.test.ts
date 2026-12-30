import { connect, createServer, type Server } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCounter, startCountingProxy } from "./wire-counter.ts";

function message(type: string, body: Buffer | string = "") {
  const content = Buffer.from(body);
  const header = Buffer.alloc(5);
  header.write(type);
  header.writeInt32BE(content.length + 4, 1);
  return Buffer.concat([header, content]);
}

function untyped(code: number) {
  const startup = Buffer.alloc(8);
  startup.writeInt32BE(8, 0);
  startup.writeInt32BE(code, 4);
  return startup;
}

const protocolVersion = 196608;
const ready = message("Z", "I");
const parse = message("P", "statement\0SELECT 2\0\0\0");
const execute = message("E", "\0\0\0\0\0");

describe("createCounter", () => {
  it("counts simple queries and executions, with their text", () => {
    const counter = createCounter();
    const { fromClient } = counter.connection();

    fromClient(untyped(protocolVersion));
    fromClient(message("p", "secret\0"));
    fromClient(message("Q", "BEGIN\0"));
    fromClient(Buffer.concat([parse, execute, execute, message("S")]));

    expect(counter.take()).toEqual({
      queries: 3,
      bytes: 0,
      sql: ["BEGIN", "SELECT 2"],
    });
  });

  it("counts the answers' bytes once the connection is ready, however they are cut", () => {
    const counter = createCounter();
    const { fromServer } = counter.connection();
    const row = message("D", "a row of data");
    const stream = Buffer.concat([message("R", "\0\0\0\0"), ready, row, ready]);

    for (const byte of stream) {
      fromServer(Buffer.from([byte]));
    }

    expect(counter.take().bytes).toBe(row.length + ready.length);
  });

  it("starts again after each take", () => {
    const counter = createCounter();
    const { fromClient } = counter.connection();
    fromClient(untyped(protocolVersion));
    fromClient(message("Q", "SELECT 1\0"));

    counter.take();

    expect(counter.take()).toEqual({ queries: 0, bytes: 0, sql: [] });
  });

  it("stays idle when a client only closes its connection", () => {
    vi.useFakeTimers();
    const counter = createCounter();
    const { fromClient } = counter.connection();
    fromClient(untyped(protocolVersion));
    fromClient(message("Q", "SELECT 1\0"));
    vi.advanceTimersByTime(2_000);

    fromClient(message("X"));

    expect(counter.idleMs()).toBe(2_000);
    vi.useRealTimers();
  });

  it("refuses a connection that asks for TLS, whose bytes it cannot read", () => {
    const { fromClient } = createCounter().connection();

    expect(() => fromClient(untyped(80877103))).toThrow("without TLS");
  });
});

describe("startCountingProxy", () => {
  let database: Server | undefined;
  let stop: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await stop?.();
    await new Promise((resolve) => database?.close(resolve));
  });

  it("passes both directions through and counts them", async () => {
    const row = message("D", "a row");
    database = createServer((socket) => {
      socket.write(ready);
      socket.on("data", (chunk) => {
        if (chunk.includes("SELECT 1")) {
          socket.write(row);
        }
      });
    });
    await new Promise<void>((resolve) =>
      database?.listen(0, "127.0.0.1", resolve),
    );
    const { port } = database.address() as { port: number };
    const proxy = await startCountingProxy({
      listenPort: 0,
      databaseUrl: `postgresql://127.0.0.1:${port}/invented`,
    });
    stop = proxy.stop;

    const client = connect(proxy.port, "127.0.0.1");
    const received: Buffer[] = [];
    await new Promise<void>((resolve) => {
      client.on("data", (chunk: Buffer) => {
        received.push(chunk);
        if (Buffer.concat(received).length === ready.length + row.length) {
          resolve();
        }
      });
      client.write(untyped(protocolVersion));
      client.write(message("Q", "SELECT 1\0"));
    });
    client.destroy();

    expect(Buffer.concat(received)).toEqual(Buffer.concat([ready, row]));
    expect(proxy.take()).toEqual({
      queries: 1,
      bytes: row.length,
      sql: ["SELECT 1"],
    });
  });
});
