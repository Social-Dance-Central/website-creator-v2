import type { Request, Response, NextFunction } from "express";

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  void next; // required signature for Express error handler
  const message = err instanceof Error ? err.message : "Internal server error";
  const statusCode = (err as { statusCode?: number }).statusCode ?? 500;

  console.error(`[error] ${req.method} ${req.path}:`, message);

  res.status(statusCode).json({
    error: statusCode >= 500 ? "Internal server error" : message,
    requestId: req.requestId,
  });
}
