import type { Role } from '../models/enums.js';

export interface AuthContext {
  userId: string;
  role: Role;
  instituteId: string | null;
  email: string;
  name: string;
}

export interface ValidatedRequestData {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
    validated?: ValidatedRequestData;
  }
}
