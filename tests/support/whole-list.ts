// Reads a whole list through a paginated reader, not only its first page.
// The tests' lists are small; one large page keeps whole-list assertions whole.
export const wholeListPageSize = 1000;

export async function readWholeList<T>(
  read: (pageSize: number) => Promise<{ items: T[] }>,
): Promise<T[]> {
  return (await read(wholeListPageSize)).items;
}
