import type { z } from "zod";
import type { Request, Response, NextFunction, RequestHandler } from "express";

/** The 400 body every validation failure returns. */
function rejectInvalid(res: Response, error: z.ZodError): void {
  res.status(400).json({
    error: "Validation failed",
    details: error.flatten().fieldErrors,
  });
}

/**
 * A request whose `body` is the parsed output of `S` rather than `any`.
 *
 * Express types `req.body` as `any`, so the previous standalone `validate()`
 * middleware could only be paired with a hand-written
 * `req.body as z.infer<typeof schema>` cast in every handler — 11 of them, each
 * free to name the wrong schema without the compiler noticing.
 */
export type ValidatedRequest<S extends z.ZodType> = Request<
  Record<string, string>,
  unknown,
  z.infer<S>
>;

export type ValidatedHandler<S extends z.ZodType> = (
  req: ValidatedRequest<S>,
  res: Response,
  next: NextFunction,
) => void | Promise<void>;

/**
 * Parse `req.body` with `schema` and hand the handler a typed request.
 *
 * Pairing the schema with the handler is the point: a detached
 * `validate(schema)` middleware could not narrow `req.body` for whatever ran
 * after it, so every handler re-asserted the type by hand.
 *
 * Also the async-safety net: these handlers are wrapped, so a rejected promise
 * is routed to `next(err)` here rather than escaping as an unhandled rejection
 * and hanging the request instead of reaching the JSON error handler.
 */
export function validated<S extends z.ZodType>(
  schema: S,
  handler: ValidatedHandler<S>,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      rejectInvalid(res, result.error);
      return;
    }

    const typedReq = req as unknown as ValidatedRequest<S>;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    typedReq.body = result.data;

    try {
      void Promise.resolve(handler(typedReq, res, next)).catch(next);
    } catch (err) {
      next(err);
    }
  };
}
