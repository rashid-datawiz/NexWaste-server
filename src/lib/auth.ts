import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { jwt } from 'better-auth/plugins';
import { getMongoDb } from '../config/db.js';
import { env } from '../config/env.js';
import { isUserRole, type UserRole } from '../constants/enums.js';
import { UserModel } from '../models/User.model.js';

type MongoDb = Parameters<typeof mongodbAdapter>[0];

export function createAuth(db: MongoDb) {
  const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

  return betterAuth({
    appName: 'NexWaste',
    baseURL: env.BETTER_AUTH_URL,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: env.TRUSTED_ORIGINS,
    database: mongodbAdapter(db),
    ...(env.NODE_ENV === 'production'
      ? {
          advanced: {
            defaultCookieAttributes: {
              sameSite: 'none',
              secure: true,
              httpOnly: true,
            },
          },
        }
      : {}),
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
          type: ['CUSTOMER', 'OPERATOR', 'ADMIN'],
          required: false,
          defaultValue: 'CUSTOMER',
          // Roles are server-owned: clients cannot submit or change this field.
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
            // Defense-in-depth: ALL public signups (Email/Password & Google OAuth)
            // are strictly forced to CUSTOMER and active.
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
            // Prevent users from changing their own role or active state via Better Auth.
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
            // Block deactivated accounts from creating new sessions.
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
            const role: UserRole = isUserRole(user.role) ? user.role : 'CUSTOMER';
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
