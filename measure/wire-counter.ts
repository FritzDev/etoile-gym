// Counts what a PostgreSQL client asks and receives, from the bytes of the
// wire protocol, so the app is measured as it is: no query logging to turn on
// and no change to its database client. Local databases without TLS only.
import { connect, createServer, type Socket } from "node:net";

export type Counts = {
  // Statements run: each simple query and each extended "Execute".
  queries: number;
  // Bytes the database sent back, after the connection was set up.
  bytes: number;
  // The text of each statement sent or prepared, in order.
  sql: string[];
};

// Frontend messages with no type byte, sent before the protocol starts.
const sslRequest = 80877103;
const gssRequest = 80877104;
// "Terminate": a client closing a connection, as a pool does with an idle one.
const terminate = "X".charCodeAt(0);

// Splits a stream into its messages: a type byte (none for the first message of
// a client), then a length that counts itself and the body.
function messageReader(
  untypedFirst: boolean,
  onMessage: (type: string, message: Buffer) => void,
) {
  let buffer = Buffer.alloc(0);
  let untyped = untypedFirst;
  return (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const header = untyped ? 0 : 1;
      if (buffer.length < header + 4) {
        return;
      }
      const size = header + buffer.readInt32BE(header);
      if (buffer.length < size) {
        return;
      }
      const message = buffer.subarray(0, size);
      buffer = buffer.subarray(size);
      if (untyped) {
        untyped = false;
        const code = message.readInt32BE(4);
        if (code === sslRequest || code === gssRequest) {
          throw new Error("Measure a local database without TLS.");
        }
      } else {
        onMessage(String.fromCharCode(message[0] as number), message);
      }
    }
  };
}

// The text from `start` to its closing zero byte.
function readText(message: Buffer, start: number) {
  return message.toString("utf8", start, message.indexOf(0, start));
}

export function createCounter() {
  let counts: Counts = { queries: 0, bytes: 0, sql: [] };
  let lastActivity = Date.now();

  // One per connection: what each side of it says.
  function connection() {
    let ready = false;
    const client = messageReader(true, (type, message) => {
      if (type === "Q") {
        counts.queries += 1;
        counts.sql.push(readText(message, 5));
      } else if (type === "P") {
        // Parse: the statement's name, then its text.
        counts.sql.push(readText(message, message.indexOf(0, 5) + 1));
      } else if (type === "E") {
        counts.queries += 1;
      }
    });
    const server = messageReader(false, (type, message) => {
      // Authentication and settings come before the first "ReadyForQuery": a
      // new connection's cost, not a query's.
      if (ready) {
        counts.bytes += message.length;
      } else if (type === "Z") {
        ready = true;
      }
    });
    return {
      fromClient(chunk: Buffer) {
        // A close on its own asks the database for nothing: it is not activity.
        if (chunk[0] !== terminate || chunk.length !== 5) {
          lastActivity = Date.now();
        }
        client(chunk);
      },
      fromServer(chunk: Buffer) {
        lastActivity = Date.now();
        server(chunk);
      },
    };
  }

  return {
    connection,
    // What was counted since the last call.
    take(): Counts {
      const taken = counts;
      counts = { queries: 0, bytes: 0, sql: [] };
      return taken;
    },
    idleMs: () => Date.now() - lastActivity,
  };
}

export type Counter = ReturnType<typeof createCounter>;

// A pass-through to the database that counts what goes by.
export async function startCountingProxy({
  listenPort,
  databaseUrl,
}: {
  listenPort: number;
  databaseUrl: string;
}) {
  const target = new URL(databaseUrl);
  const counter = createCounter();
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    const database = connect(Number(target.port || 5432), target.hostname);
    const count = counter.connection();
    for (const [from, to, record] of [
      [client, database, count.fromClient],
      [database, client, count.fromServer],
    ] as const) {
      sockets.add(from);
      from.on("data", (chunk: Buffer) => {
        record(chunk);
        to.write(chunk);
      });
      from.on("error", () => to.destroy());
      from.on("close", () => {
        sockets.delete(from);
        to.end();
      });
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(listenPort, "127.0.0.1", resolve);
  });
  return {
    ...counter,
    port: (server.address() as { port: number }).port,
    async stop() {
      for (const socket of sockets) {
        socket.destroy();
      }
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
