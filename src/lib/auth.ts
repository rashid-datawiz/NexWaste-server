import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { jwt } from 'better-auth/plugins';
import { env } from '../config/env.js';
import { getMongoDb } from '../config/db.js';
import { USER_ROLES, type UserRole } from '../constants/enums.js';
import { UserModel } from '../models/User.model.js';

type MongoDb = Parameters<typeof mongodbAdapter>[0];

function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}

export function createAuth(db: MongoDb) {
  const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.CLIENT_URL, env.BETTER_AUTH_URL],
    database: mongodbAdapter(db),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 6,
      autoSignIn: true,
    },
    ...(googleEnabled
      ? {
          socialProviders: {
            google: {
              clientId: env.GOOGLE_CLIENT_ID!,
              clientSecret: env.GOOGLE_CLIENT_SECRET!,
            },
          },
        }
      : {}),
    user: {
      additionalFields: {
        phone: {
          type: 'string',
          required: false,
          defaultValue: '',
          input: true,
        },
        role: {
          type: 'string',
          required: false,
          defaultValue: 'CUSTOMER',
          // Public registration & Better Auth profile update must NEVER accept role
          input: false,
        },
        isActive: {
          type: 'boolean',
          required: false,
          defaultValue: true,
          input: false,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            // Defense-in-depth: ALL public signups (email/password & Google OAuth)
            // are strictly forced to CUSTOMER and active.
            // Admin/Operator roles are assigned server-side only (seed / Admin API).
            return {
              data: {
                ...user,
                role: 'CUSTOMER' as UserRole,
                isActive: true,
                phone: typeof user.phone === 'string' ? user.phone.trim() : '',
              },
            };
          },
        },
        update: {
          before: async (user) => {
            // Prevent users from ever changing their own role or active state via Better Auth
            const sanitized = { ...user };
            delete sanitized.role;
            delete sanitized.isActive;
            return { data: sanitized };
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            // Block deactivated accounts from creating new sessions
            const existingUser = await UserModel.findById(session.userId)
              .select('isActive')
              .lean();
            if (existingUser && existingUser.isActive === false) {
              return false;
            }
            return { data: session };
          },
        },
      },
    },
    plugins: [
      jwt({
        jwt: {
          issuer: env.BETTER_AUTH_URL,
          audience: env.BETTER_AUTH_URL,
          expirationTime: '1d',
          definePayload: ({ user }) => {
            const role: UserRole = isValidRole(user.role) ? user.role : 'CUSTOMER';
            return {
              id: user.id,
              email: user.email,
              name: user.name,
              role,
              isActive: typeof user.isActive === 'boolean' ? user.isActive : true,
            };
          },
        },
      }),
    ],
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;

let authInstance: AuthInstance | null = null;

export function initAuth(db?: MongoDb): AuthInstance {
  if (!authInstance) {
    authInstance = createAuth(db ?? getMongoDb());
  }
  return authInstance;
}

export function getAuth(): AuthInstance {
  if (!authInstance) {
    authInstance = createAuth(getMongoDb());
  }
  return authInstance;
}

export function resetAuthInstance(): void {
  authInstance = null;
}
