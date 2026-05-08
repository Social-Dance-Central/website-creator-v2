import { Router } from "express";
import { z } from "zod";
import { validate } from "../middleware/validate.js";
import { formLimiter } from "../middleware/rate-limit.js";

const router = Router();

const submitFormSchema = z.object({
  pageId: z.string(),
  formData: z.record(z.string(), z.unknown()),
  notificationEmail: z.string().email(),
});

router.post(
  "/submit-form",
  formLimiter,
  validate(submitFormSchema),
  (req, res) => {
    const { pageId, notificationEmail } = req.body as z.infer<typeof submitFormSchema>;

    // TODO: Validate notificationEmail against page config in Supabase
    console.log(`[forms] Submission for page ${pageId}, notify: ${notificationEmail}`);

    res.json({ success: true, message: "Form submitted successfully" });
  },
);

export { router as formRoutes };
