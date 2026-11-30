// How PostgreSQL refused a write, as "SQLSTATE name": the name of the
// constraint, or of the column for a missing value. Only these two parts are
// read, because the rest of a database error can quote the whole row.

type DriverError = {
  meta?: {
    driverAdapterError?: {
      cause?: { originalCode?: string; originalMessage?: string };
    };
  };
};

export async function refusalOf(write: () => PromiseLike<unknown>) {
  try {
    await write();
  } catch (error) {
    const cause = (error as DriverError).meta?.driverAdapterError?.cause;
    if (!cause?.originalCode) {
      throw error;
    }
    const message = cause.originalMessage ?? "";
    const name =
      /constraint "([^"]+)"/.exec(message)?.[1] ??
      /column "([^"]+)"/.exec(message)?.[1];
    return name ? `${cause.originalCode} ${name}` : cause.originalCode;
  }
  return "accepted";
}
