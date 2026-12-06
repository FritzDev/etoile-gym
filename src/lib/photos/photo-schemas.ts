// The target a photo action changes. The photo itself is validated by the
// image decoder, never by its declared type or name.
import { z } from "zod";
import { costumeModelIdSchema } from "@/lib/catalogue/catalogue-schemas";

export const photoTargetSchema = z.object({
  costumeModelId: costumeModelIdSchema,
});
