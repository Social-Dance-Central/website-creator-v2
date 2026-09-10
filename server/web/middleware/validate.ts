import type { z } from "zod";
import type { Request, Response, NextFunction, RequestHandler } from "express";

/**
 * A request whose `body` is the parsed output of `S` rather than `any`.
 *
 * Express types `req.body` as `any`, so a standalone `validate(schema)`
 * middleware could only be paired with a hand-written
 * `req.body as z.infer<typeof schema>` cast in every handler — one per route,
 * each free to name the wrong schema without the compiler noticing.
 */
export type ValidatedRequest<S extends z.ZodType> = Request<
  Record<string, string>,
  unknown,
  z.infer<S>
>;

/**
 * Deliberately NOT given a `next: NextFunction` parameter. `validated(...)`
 * is a terminal request handler, not ordinary chainable middleware: it owns
 * the response for the rest of the request's life, and error forwarding is
 * already handled automatically below (sync throw and rejected promise both
 * route to the real `next(err)`). A handler has no legitimate reason to call
 * `next()` itself, so the type doesn't offer it — this is what keeps a
 * future handler from reaching for `next()` to "continue the chain" and
 * discovering only at runtime that nothing is listening.
 */
export type ValidatedHandler<S extends z.ZodType> = (
  req: ValidatedRequest<S>,
  res: Response,
) => void | Promise<void>;

/**
 * Parse `req.body` with `schema` and hand the handler a typed request.
 *
 * Pairing the schema with the handler is the point: a detached
 * `validate(schema)` middleware cannot narrow `req.body` for whatever runs
 * after it, so every handler had to re-assert the type by hand.
 *
 * Also the async-safety net: the handler is wrapped, so a rejected promise is
 * routed to `next(err)` here instead of escaping as an unhandled rejection and
 * hanging the request instead of reaching the JSON error handler.
 *
 * FOOTGUN — `validated(...)` MUST be the last argument passed to
 * `router.METHOD(...)`. It is a terminal handler, not ordinary Express
 * middleware: on both the validation-failure and success paths it ends the
 * response itself and never calls `next()`, so anything registered after it
 * in the same route is silently unreachable — including auth/ownership
 * gates, which is how this class of mistake turns into a security hole, not
 * just dead code.
 *
 *   // WRONG — authorizeOwnership never runs; validated() already responded.
 *   router.post(path, validated(schema, handler), authorizeOwnership);
 *
 *   // RIGHT — every gate goes BEFORE validated(...).
 *   router.post(path, requireAuth, authorizeOwnership, validated(schema, handler));
 */
export function validated<S extends z.ZodType>(
  schema: S,
  handler: ValidatedHandler<S>,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({
        error: "Validation failed",
        details: result.error.flatten().fieldErrors,
      });
      return;
    }

    const typedReq = req as unknown as ValidatedRequest<S>;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    typedReq.body = result.data;

    try {
      void Promise.resolve(handler(typedReq, res)).catch(next);
    } catch (err) {
      next(err);
    }
  };
}
