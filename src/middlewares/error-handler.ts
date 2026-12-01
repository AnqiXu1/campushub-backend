/**
 * Global error handler: the final fallback for the whole application.
 * It is the only place that maps an error onto an HTTP status code and body.
 * Internal details (stack traces, driver errors) are never sent to the client.
 */
import type { NextFunction, Request, Response } from "express";

import type { ErrorResponse } from "../types/api.ts";
import { HttpError } from "../errors/http-error.ts";

export const errorHandler = (
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (error instanceof HttpError) {
    const body: ErrorResponse = {
      success: false,
      error: { code: error.code, message: error.message },
    };
    res.status(error.statusCode).json(body);
    return;
  }

  // body-parser failures (malformed JSON, oversized payload) are client errors.
  if (error instanceof Error) {
    const status: unknown = Reflect.get(error, "status");
    const type: unknown = Reflect.get(error, "type");
    if (typeof type === "string" && type.startsWith("entity.") && status === 413) {
      const body: ErrorResponse = {
        success: false,
        error: { code: "PAYLOAD_TOO_LARGE", message: "The request body is too large." },
      };
      res.status(413).json(body);
      return;
    }
    if (typeof type === "string" && type.startsWith("entity.") && status === 400) {
      const body: ErrorResponse = {
        success: false,
        error: { code: "VALIDATION_ERROR", message: "The request body is not valid JSON." },
      };
      res.status(400).json(body);
      return;
    }
  }

  console.error("Unhandled error:", error);

  const body: ErrorResponse = {
    success: false,
    error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred." },
  };
  res.status(500).json(body);
};
