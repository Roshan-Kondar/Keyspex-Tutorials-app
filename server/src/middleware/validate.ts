import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';

interface ValidationSchemas<TBody = unknown, TQuery = unknown, TParams = unknown> {
  body?: ZodType<TBody>;
  query?: ZodType<TQuery>;
  params?: ZodType<TParams>;
}

/**
 * Validates request body, query, and path parameters using Zod schemas and stores
 * typed parsed outputs on req.validated (avoiding mutating Express 5 read-only req.query).
 */
export function validateRequest<TBody = unknown, TQuery = unknown, TParams = unknown>(
  schemas: ValidationSchemas<TBody, TQuery, TParams>
) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const validated = req.validated ?? {};

    if (schemas.params) {
      validated.params = schemas.params.parse(req.params);
    }
    if (schemas.query) {
      validated.query = schemas.query.parse(req.query);
    }
    if (schemas.body) {
      validated.body = schemas.body.parse(req.body);
    }

    req.validated = validated;
    next();
  };
}

export function getValidatedBody<T>(req: Request): T {
  return (req.validated?.body ?? req.body) as T;
}

export function getValidatedQuery<T>(req: Request): T {
  return (req.validated?.query ?? req.query) as T;
}

export function getValidatedParams<T>(req: Request): T {
  return (req.validated?.params ?? req.params) as T;
}
