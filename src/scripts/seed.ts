import { connectDatabase, disconnectDatabase } from '../config/db.js';
import type { UserRole } from '../constants/enums.js';
import { initAuth } from '../lib/auth.js';
import {
  RecyclingCenterModel,
  ServiceAreaModel,
  UserModel,
  WasteCategoryModel,
} from '../models/index.js';

interface SeedUserInput {
  name: string;
  email: string;
  password: string;
  phone: string;
  role: UserRole;
}

const SEED_USERS: readonly SeedUserInput[] = [
  {
    name: 'NexWaste Platform Admin',
    email: 'admin@nexwaste.com',
    password: 'Admin@1234',
    phone: '+1-555-0100',
    role: 'ADMIN',
  },
  {
    name: 'Marcus Vance',
    email: 'operator1@nexwaste.com',
    password: 'Operator@1234',
    phone: '+1-555-0101',
    role: 'OPERATOR',
  },
  {
    name: 'Elena Rostova',
    email: 'operator2@nexwaste.com',
    password: 'Operator@1234',
    phone: '+1-555-0102',
    role: 'OPERATOR',
  },
  {
    name: 'Amina Rahman',
    email: 'customer@nexwaste.com',
    password: 'Customer@1234',
    phone: '+1-555-0103',
    role: 'CUSTOMER',
  },
];

const SEED_WASTE_CATEGORIES = [
  {
    name: 'Plastic Waste',
    slug: 'plastic-waste',
    description:
      'Clean household and commercial plastics sorted for pelletizing and closed-loop recycling.',
    image:
      'https://images.unsplash.com/photo-1611284446314-60a58ac0deb9?auto=format&fit=crop&w=800&q=80',
    acceptedExamples: [
      'PET water & beverage bottles',
      'HDPE milk & detergent jugs',
      'Clean food containers',
      'Rigid plastic packaging',
    ],
    pricePerKg: 2.5,
    isActive: true,
  },
  {
    name: 'Paper & Cardboard',
    slug: 'paper-cardboard',
    description:
      'Dry paper fibers and flattened cardboard boxes processed into recycled pulp and packaging.',
    image:
      'https://images.unsplash.com/photo-1604187351574-c75ca79f5807?auto=format&fit=crop&w=800&q=80',
    acceptedExamples: [
      'Flattened corrugated shipping boxes',
      'Newspapers & magazines',
      'Office printer paper',
      'Clean paperboard cartons',
    ],
    pricePerKg: 1.5,
    isActive: true,
  },
  {
    name: 'Glass Waste',
    slug: 'glass-waste',
    description:
      'Infinitely recyclable glass bottles and jars sorted by color for furnace remelting.',
    image:
      'https://images.unsplash.com/photo-1595278069441-2cf29f8005a4?auto=format&fit=crop&w=800&q=80',
    acceptedExamples: [
      'Clear glass bottles',
      'Green & amber beverage glass',
      'Rinsed food & sauce jars',
      'Cosmetic glass containers',
    ],
    pricePerKg: 2.0,
    isActive: true,
  },
  {
    name: 'Metal & Aluminum',
    slug: 'metal-aluminum',
    description:
      'Ferrous and non-ferrous household metals recovered with minimal energy loss.',
    image:
      'https://images.unsplash.com/photo-1532996122724-e3c354a0b15b?auto=format&fit=crop&w=800&q=80',
    acceptedExamples: [
      'Aluminum beverage cans',
      'Tin & steel food cans',
      'Clean aluminum foil trays',
      'Small household metal scrap',
    ],
    pricePerKg: 3.5,
    isActive: true,
  },
  {
    name: 'E-Waste & Electronics',
    slug: 'e-waste-electronics',
    description:
      'Certified dismantling and precious-metal recovery for retired electronics and cables.',
    image:
      'https://images.unsplash.com/photo-1550009158-9ebf69173e03?auto=format&fit=crop&w=800&q=80',
    acceptedExamples: [
      'Laptops, tablets & smartphones',
      'Chargers, adapters & copper cables',
      'Keyboards, mice & routers',
      'Small kitchen electronics',
    ],
    pricePerKg: 5.0,
    isActive: true,
  },
];

const SEED_SERVICE_AREAS = [
  {
    name: 'Downtown Core',
    city: 'Metro City',
    description:
      'Central business district and high-density residential towers with daily pickup slots.',
    isActive: true,
  },
  {
    name: 'Greenwood Heights',
    city: 'Metro City',
    description:
      'Suburban residential neighborhoods and community centers across east Metro City.',
    isActive: true,
  },
  {
    name: 'Riverside Industrial Park',
    city: 'Metro City',
    description:
      'Commercial warehouses, offices, and light manufacturing facilities along the riverfront.',
    isActive: true,
  },
  {
    name: 'Oakridge Suburbs',
    city: 'North Metro',
    description:
      'Family homes, schools, and local retail corridors in North Metro.',
    isActive: true,
  },
];

const SEED_RECYCLING_CENTERS = [
  {
    name: 'NexWaste Central Sorting Hub',
    address: '420 Eco Parkway, Downtown Core, Metro City',
    isActive: true,
  },
  {
    name: 'Riverside Material Recovery Facility',
    address: '88 Riverfront Industrial Rd, Riverside, Metro City',
    isActive: true,
  },
  {
    name: 'Northside Green Tech Recycling Plant',
    address: '1500 Oakridge Blvd, Oakridge, North Metro',
    isActive: true,
  },
];

async function seedUsers(): Promise<{ created: number; existing: number }> {
  const auth = initAuth();
  let created = 0;
  let existing = 0;

  for (const seedUser of SEED_USERS) {
    const normalizedEmail = seedUser.email.toLowerCase();
    const found = await UserModel.findOne({ email: normalizedEmail }).lean();

    if (found) {
      await UserModel.updateOne(
        { _id: found._id },
        {
          $set: {
            name: seedUser.name,
            phone: seedUser.phone,
            role: seedUser.role,
            isActive: true,
            emailVerified: true,
          },
        }
      );
      existing += 1;
      continue;
    }

    await auth.api.signUpEmail({
      body: {
        name: seedUser.name,
        email: normalizedEmail,
        password: seedUser.password,
        phone: seedUser.phone,
      },
    });

    // Public signup hook forces CUSTOMER; elevate seeded ADMIN/OPERATOR accounts server-side.
    await UserModel.updateOne(
      { email: normalizedEmail },
      {
        $set: {
          role: seedUser.role,
          phone: seedUser.phone,
          isActive: true,
          emailVerified: true,
        },
      }
    );
    created += 1;
  }

  return { created, existing };
}

async function seedWasteCategories(): Promise<number> {
  for (const category of SEED_WASTE_CATEGORIES) {
    await WasteCategoryModel.findOneAndUpdate(
      { slug: category.slug },
      { $set: category },
      { upsert: true, new: true, runValidators: true }
    );
  }
  return SEED_WASTE_CATEGORIES.length;
}

async function seedServiceAreas(): Promise<number> {
  for (const area of SEED_SERVICE_AREAS) {
    await ServiceAreaModel.findOneAndUpdate(
      { name: area.name, city: area.city },
      { $set: area },
      { upsert: true, new: true, runValidators: true }
    );
  }
  return SEED_SERVICE_AREAS.length;
}

async function seedRecyclingCenters(): Promise<number> {
  for (const center of SEED_RECYCLING_CENTERS) {
    await RecyclingCenterModel.findOneAndUpdate(
      { name: center.name },
      { $set: center },
      { upsert: true, new: true, runValidators: true }
    );
  }
  return SEED_RECYCLING_CENTERS.length;
}

function printDemoCredentials(): void {
  console.log('\n==============================================================');
  console.log('                 NexWaste Demo Credentials                    ');
  console.log('==============================================================');
  for (const user of SEED_USERS) {
    console.log(
      `  [${user.role.padEnd(8)}] ${user.email.padEnd(25)} | Password: ${user.password} | Phone: ${user.phone}`
    );
  }
  console.log('==============================================================\n');
}

async function runSeed(): Promise<void> {
  console.log('[Seed] Connecting to MongoDB...');
  await connectDatabase();

  try {
    const userStats = await seedUsers();
    const categoryCount = await seedWasteCategories();
    const areaCount = await seedServiceAreas();
    const centerCount = await seedRecyclingCenters();

    console.log('[Seed] Completed successfully:');
    console.log(
      `  - Users: ${SEED_USERS.length} total (${userStats.created} created, ${userStats.existing} synced)`
    );
    console.log(`  - Waste Categories: ${categoryCount} upserted`);
    console.log(`  - Service Areas: ${areaCount} upserted`);
    console.log(`  - Recycling Centers: ${centerCount} upserted`);

    printDemoCredentials();
  } finally {
    await disconnectDatabase();
  }
}

runSeed().catch((error) => {
  console.error('[Seed] Failed:', error);
  process.exit(1);
});
