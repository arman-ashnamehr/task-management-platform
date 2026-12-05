import { z } from "zod";

export const addWorkspaceMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Please enter a valid email address.")),

  role: z.enum(["ADMIN", "MEMBER"], {
    error: "Please select a valid workspace role.",
  }),
});

export type AddWorkspaceMemberInput = z.infer<typeof addWorkspaceMemberSchema>;
