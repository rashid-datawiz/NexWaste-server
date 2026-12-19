import type { UserRole } from '../constants/enums.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  phone: string;
  image: string | null;
  role: UserRole;
  isActive: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export {};
