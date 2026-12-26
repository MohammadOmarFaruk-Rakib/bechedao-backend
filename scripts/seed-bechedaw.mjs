/**
 * Bechedaw.com demo data seeder.
 *
 * Usage (from the backend folder, with the Next.js app + Express API running):
 *   npm run seed
 *
 * What it does:
 *   1. Clears the marketplace collections (keeps Better Auth's `jwks` keys).
 *   2. Creates the demo accounts through Better Auth's sign-up endpoint in the
 *      Next.js app, so password hashing and account records stay real.
 *   3. Patches roles, seller statuses and profiles directly in MongoDB and
 *      inserts categories, listings, orders, payments, reviews, notifications
 *      and wishlists that are fully consistent with the API's state machine.
 *
 * Demo passwords are never stored in this file. Set SEED_ADMIN_PASSWORD,
 * SEED_SELLER_PASSWORD and/or SEED_BUYER_PASSWORD in the backend .env to choose
 * them; otherwise a random password is generated per role and printed once when
 * seeding finishes.
 */
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { MongoClient, ObjectId } from "mongodb";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.MONGODB_DATABASE || process.env.MONGODB_DB || "bechedaw";
const FRONTEND = (process.env.FRONTEND_URL || process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")[0]
  .trim()
  .replace(/\/+$/, "");

if (!MONGODB_URI) {
  console.error("MONGODB_URI is missing. Add it to the backend .env file and retry.");
  process.exit(1);
}

const oid = (value) => new ObjectId(value);
const daysAgo = (days, hours = 0) => new Date(Date.now() - days * 86400000 - hours * 3600000);
const img = (id, w = 1200) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

/* ------------------------------ Demo accounts ----------------------------- */

const randomPassword = () => `Bd-${randomBytes(9).toString("base64url")}`;
const SEED_PASSWORDS = {
  admin: process.env.SEED_ADMIN_PASSWORD || randomPassword(),
  seller: process.env.SEED_SELLER_PASSWORD || randomPassword(),
  buyer: process.env.SEED_BUYER_PASSWORD || randomPassword(),
};

const ACCOUNTS = {
  admin: {
    name: "Nusrat Jahan",
    email: "admin@bechedaw.com",
    password: SEED_PASSWORDS.admin,
    role: "user",
  },
  seller1: {
    name: "Arif Hossain",
    email: "seller@bechedaw.com",
    password: SEED_PASSWORDS.seller,
    role: "seller",
    businessName: "Dhanmondi Gadget Hub",
  },
  seller2: {
    name: "Farhana Akter",
    email: "seller2@bechedaw.com",
    password: SEED_PASSWORDS.seller,
    role: "seller",
    businessName: "Bookworm Corner",
  },
  seller3: {
    name: "Tanvir Ahmed",
    email: "seller3@bechedaw.com",
    password: SEED_PASSWORDS.seller,
    role: "seller",
    businessName: "Uttara Lifestyle",
  },
  buyer1: {
    name: "Mehedi Hasan",
    email: "buyer@bechedaw.com",
    password: SEED_PASSWORDS.buyer,
    role: "user",
  },
  buyer2: {
    name: "Sadia Afrin",
    email: "buyer2@bechedaw.com",
    password: SEED_PASSWORDS.buyer,
    role: "user",
  },
  applicant: {
    name: "Jannatul Ferdous",
    email: "applicant@bechedaw.com",
    password: SEED_PASSWORDS.buyer,
    role: "user",
  },
  pendingSeller: {
    name: "Sabbir Rahman",
    email: "pending@bechedaw.com",
    password: SEED_PASSWORDS.seller,
    role: "seller",
    businessName: "Sabbir Cycle Works",
  },
  newSeller: {
    name: "Mim Chowdhury",
    email: "mim@bechedaw.com",
    password: SEED_PASSWORDS.seller,
    role: "seller",
    businessName: "Mim's Handmade",
  },
  rejectedSeller: {
    name: "Rumana Islam",
    email: "rejected@bechedaw.com",
    password: SEED_PASSWORDS.seller,
    role: "seller",
    businessName: "Rumana Fashion House",
  },
};

/** Extra profile fields applied after sign-up (never sent by the public form). */
const PROFILE_PATCHES = {
  admin: {
    extra: { role: "admin", sellerStatus: null },
    profile: {
      phone: "+8801711000101",
      address: "House 12, Road 5, Dhanmondi, Dhaka 1205",
    },
  },
  seller1: {
    extra: {
      role: "seller",
      sellerStatus: "approved",
      businessName: "Dhanmondi Gadget Hub",
      businessDescription:
        "Gently used phones, laptops, cameras and gaming gear, tested before every handover. Meet-up in Dhanmondi or delivery inside Dhaka.",
    },
    profile: {
      phone: "+8801711000102",
      address: "Shop 14, Jigatola Market, Dhanmondi, Dhaka 1209",
    },
  },
  seller2: {
    extra: {
      role: "seller",
      sellerStatus: "approved",
      businessName: "Bookworm Corner",
      businessDescription:
        "Second-hand academic books, fiction and rare Bangla collections from a smoke-free home library in Mohammadpur.",
    },
    profile: {
      phone: "+8801711000103",
      address: "House 42, Road 3, Mohammadpur, Dhaka 1207",
    },
  },
  seller3: {
    extra: {
      role: "seller",
      sellerStatus: "approved",
      businessName: "Uttara Lifestyle",
      businessDescription:
        "Pre-owned fashion, furniture and sports gear. Every item is cleaned and photographed at home in Uttara before it is listed.",
    },
    profile: {
      phone: "+8801711000104",
      address: "House 27, Road 12, Sector 7, Uttara, Dhaka 1230",
    },
  },
  buyer1: {
    profile: {
      phone: "+8801811000201",
      address: "House 8, Road 11, Banani, Dhaka 1213",
    },
  },
  buyer2: {
    profile: {
      phone: "+8801811000202",
      address: "House 3, Road 2, Shyamoli, Dhaka 1207",
    },
  },
  applicant: {
    profile: {
      phone: "+8801811000203",
      address: "Block C, Mirpur DOHS, Dhaka 1216",
    },
  },
  pendingSeller: {
    extra: {
      sellerStatus: "pending",
      businessName: "Sabbir Cycle Works",
      businessDescription:
        "Refurbished bicycles and spare parts. Each bike is stripped down, serviced and test-ridden before sale.",
    },
    profile: {
      phone: "+8801711000105",
      address: "Road 9, Bashundhara R/A, Dhaka 1229",
    },
  },
  newSeller: {
    extra: {
      sellerStatus: "pending",
      businessName: "Mim's Handmade",
    },
    profile: {
      phone: "+8801711000106",
      address: "Mohakhali DOHS, Dhaka 1206",
    },
  },
  rejectedSeller: {
    extra: {
      sellerStatus: "rejected",
      businessName: "Rumana Fashion House",
      businessDescription:
        "Handpicked pre-owned sarees, kurtis and accessories from Uttara.",
    },
    profile: {
      phone: "+8801711000107",
      address: "House 5, Road 4, Mirpur 10, Dhaka 1216",
    },
  },
};

/* --------------------------------- Helpers -------------------------------- */

async function signUp(account) {
  let res;
  try {
    res = await fetch(`${FRONTEND}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: FRONTEND },
      body: JSON.stringify({
        name: account.name,
        email: account.email,
        password: account.password,
        role: account.role,
        ...(account.businessName ? { businessName: account.businessName } : {}),
      }),
    });
  } catch (error) {
    throw new Error(
      `Could not reach the Next.js auth server at ${FRONTEND}. Start the frontend first (npm run dev in Bechedao-Frontend). (${error.message})`,
    );
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.user?.id) {
    const message = payload?.message || payload?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Sign-up failed for ${account.email}: ${message}`);
  }
  return oid(payload.user.id);
}

/* ---------------------------------- Seed ---------------------------------- */

async function main() {
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const db = client.db(DB_NAME);

  console.log(`Seeding Bechedaw database "${DB_NAME}" using Better Auth at ${FRONTEND} ...`);

  // 1. Clear marketplace collections. `jwks` is kept so signing keys stay stable.
  const WIPE = [
    "user",
    "account",
    "session",
    "verification",
    "sellerApplications",
    "categories",
    "listings",
    "orders",
    "payments",
    "reviews",
    "notifications",
  ];
  for (const name of WIPE) {
    await db.collection(name).deleteMany({});
  }

  // 2. Create accounts through Better Auth (real password hashes + account docs).
  const u = {};
  for (const [key, account] of Object.entries(ACCOUNTS)) {
    u[key] = await signUp(account);
    process.stdout.write(`  ✓ signed up ${account.email}\n`);
  }

  // Better Auth's signup hook creates placeholder sellerApplications for every
  // seller signup. Drop those so the curated applications below can be inserted.
  await db.collection("sellerApplications").deleteMany({ autoCreated: true });

  // 3. Patch roles, seller statuses and profile fields.
  for (const [key, patch] of Object.entries(PROFILE_PATCHES)) {
    await db.collection("user").updateOne(
      { _id: u[key] },
      {
        $set: {
          ...(patch.extra || {}),
          ...(patch.profile || {}),
        },
      },
    );
  }
  // Applicants / placeholders keep safe defaults.
  await db.collection("user").updateOne(
    { _id: u.applicant },
    { $set: { role: "user", sellerStatus: null } },
  );
  await db.collection("user").updateOne(
    { _id: u.newSeller },
    { $set: { role: "seller", sellerStatus: "pending", businessDescription: "" } },
  );

  const userMeta = {};
  for (const [key, account] of Object.entries(ACCOUNTS)) {
    userMeta[key] = {
      id: u[key],
      name: account.name,
      email: account.email,
      businessName: patchValue(PROFILE_PATCHES[key]?.extra?.businessName, account.businessName),
      phone: PROFILE_PATCHES[key]?.profile?.phone || "",
      address: PROFILE_PATCHES[key]?.profile?.address || "",
    };
  }
  for (const key of Object.keys(userMeta)) {
    userMeta[key].businessName =
      PROFILE_PATCHES[key]?.extra?.businessName ?? ACCOUNTS[key].businessName ?? "";
  }

  const buyerSnap = (key) => ({
    name: userMeta[key].name,
    email: userMeta[key].email,
    phone: userMeta[key].phone,
    address: userMeta[key].address,
  });
  const sellerSnap = (key) => ({
    name: userMeta[key].name,
    email: userMeta[key].email,
    businessName: userMeta[key].businessName || "",
  });

  // 4. Seller applications.
  const docImage1 = img("photo-1554224155-6726b3ff858f", 1000);
  const docImage2 = img("photo-1586281380349-632531db7ed4", 1000);
  const sellerApplications = [
    {
      _id: new ObjectId(),
      userId: u.seller1,
      businessName: "Dhanmondi Gadget Hub",
      businessDescription:
        "Gently used phones, laptops, cameras and gaming gear, tested before every handover.",
      nidOrDocument: docImage1,
      status: "approved",
      reviewedBy: u.admin,
      reviewedAt: daysAgo(39),
      rejectionReason: "",
      createdAt: daysAgo(40),
      updatedAt: daysAgo(39),
    },
    {
      _id: new ObjectId(),
      userId: u.seller2,
      businessName: "Bookworm Corner",
      businessDescription:
        "Second-hand academic books, fiction and rare Bangla collections from a smoke-free home library.",
      nidOrDocument: docImage2,
      status: "approved",
      reviewedBy: u.admin,
      reviewedAt: daysAgo(34),
      rejectionReason: "",
      createdAt: daysAgo(35),
      updatedAt: daysAgo(34),
    },
    {
      _id: new ObjectId(),
      userId: u.seller3,
      businessName: "Uttara Lifestyle",
      businessDescription:
        "Pre-owned fashion, furniture and sports gear, cleaned and photographed at home in Uttara.",
      nidOrDocument: docImage1,
      status: "approved",
      reviewedBy: u.admin,
      reviewedAt: daysAgo(29),
      rejectionReason: "",
      createdAt: daysAgo(30),
      updatedAt: daysAgo(29),
    },
    {
      _id: new ObjectId(),
      userId: u.pendingSeller,
      businessName: "Sabbir Cycle Works",
      businessDescription:
        "Refurbished bicycles and spare parts. Each bike is stripped down, serviced and test-ridden before sale.",
      nidOrDocument: docImage2,
      status: "pending",
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: "",
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
    {
      _id: new ObjectId(),
      userId: u.applicant,
      businessName: "Jannatul's Craft Corner",
      businessDescription:
        "Handmade jute bags, crochet toys and personalised gift hampers made at home in Mirpur DOHS.",
      nidOrDocument: docImage1,
      status: "pending",
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: "",
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      // Auto-created at seller signup — still waiting for the seller to submit details.
      _id: new ObjectId(),
      userId: u.newSeller,
      businessName: "Mim's Handmade",
      businessDescription:
        "Seller account created at signup — waiting for the seller to complete the application details.",
      nidOrDocument: "",
      status: "pending",
      autoCreated: true,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: "",
      createdAt: daysAgo(0, 5),
      updatedAt: daysAgo(0, 5),
    },
    {
      _id: new ObjectId(),
      userId: u.rejectedSeller,
      businessName: "Rumana Fashion House",
      businessDescription:
        "Handpicked pre-owned sarees, kurtis and accessories from Uttara.",
      nidOrDocument: docImage2,
      status: "rejected",
      reviewedBy: u.admin,
      reviewedAt: daysAgo(5),
      rejectionReason:
        "The uploaded NID photo is blurred and cannot be verified. Please re-apply with a clear photo of both sides of your NID.",
      createdAt: daysAgo(6),
      updatedAt: daysAgo(5),
    },
  ];
  // The buyer-applicant must not be a seller yet.
  await db.collection("sellerApplications").insertMany(sellerApplications);

  // 5. Categories.
  const c = {
    electronics: new ObjectId(),
    books: new ObjectId(),
    fashion: new ObjectId(),
    home: new ObjectId(),
    sports: new ObjectId(),
    gaming: new ObjectId(),
    toys: new ObjectId(),
  };
  const categoryDocs = [
    {
      _id: c.electronics,
      name: "Electronics",
      description:
        "Phones, laptops, cameras, audio gear and accessories — tested before they change hands.",
      image: img("photo-1498049794561-7780e7231661", 1000),
      isActive: true,
      createdAt: daysAgo(75),
      updatedAt: daysAgo(75),
    },
    {
      _id: c.books,
      name: "Books & Stationery",
      description:
        "Academic guides, fiction, rare Bangla collections and study supplies for every reader.",
      image: img("photo-1481627834876-b7833e8f5570", 1000),
      isActive: true,
      createdAt: daysAgo(75),
      updatedAt: daysAgo(75),
    },
    {
      _id: c.fashion,
      name: "Fashion & Clothing",
      description: "Watches, jackets, sarees and everyday outfits in great pre-loved condition.",
      image: img("photo-1445205170230-053b83016050", 1000),
      isActive: true,
      createdAt: daysAgo(75),
      updatedAt: daysAgo(75),
    },
    {
      _id: c.home,
      name: "Home & Furniture",
      description: "Sofas, study tables, lamps and home decor ready for a new room.",
      image: img("photo-1586023492125-27b2c045efd7", 1000),
      isActive: true,
      createdAt: daysAgo(75),
      updatedAt: daysAgo(75),
    },
    {
      _id: c.sports,
      name: "Sports & Outdoors",
      description: "Cricket and badminton gear, bicycles and fitness equipment for the active crowd.",
      image: img("photo-1517649763962-0c623066013b", 1000),
      isActive: true,
      createdAt: daysAgo(75),
      updatedAt: daysAgo(75),
    },
    {
      _id: c.gaming,
      name: "Gaming & Hobbies",
      description: "Consoles, keyboards, guitars and hobby kits for cosy indoor evenings.",
      image: img("photo-1542751371-adc38448a05e", 1000),
      isActive: true,
      createdAt: daysAgo(75),
      updatedAt: daysAgo(75),
    },
    {
      _id: c.toys,
      name: "Toys & Baby",
      description: "Paused category — kept for existing listings but hidden from new ones.",
      image: img("photo-1558060370-d644479cb6f7", 1000),
      isActive: false,
      createdAt: daysAgo(75),
      updatedAt: daysAgo(20),
    },
  ];
  await db.collection("categories").insertMany(categoryDocs);

  // 6. Listings.
  const l = {
    iphone: new ObjectId(),
    macbook: new ObjectId(),
    sony: new ObjectId(),
    canon: new ObjectId(),
    powerbank: new ObjectId(),
    harrypotter: new ObjectId(),
    hscguides: new ObjectId(),
    himu: new ObjectId(),
    ielts: new ObjectId(),
    watch: new ObjectId(),
    denimjacket: new ObjectId(),
    sofa: new ObjectId(),
    studytable: new ObjectId(),
    lamp: new ObjectId(),
    cricketbat: new ObjectId(),
    yonex: new ObjectId(),
    mtb: new ObjectId(),
    ps4: new ObjectId(),
    keychron: new ObjectId(),
    switch: new ObjectId(),
    guitar: new ObjectId(),
  };

  const listingSpecs = [
    {
      key: "iphone",
      title: "iPhone 13 128GB — Midnight",
      description:
        "Bought in early 2024 and always kept in a case with a tempered glass screen protector. Battery health is 89%, Face ID and both cameras work perfectly, and there are no dents or scratches on the frame. Comes with the original box and a 20W charger. Meet-up at Jamuna Future Park or Gulshan.",
      price: 52000,
      category: "electronics",
      condition: "like-new",
      location: "Gulshan, Dhaka",
      seller: "seller1",
      status: "approved",
      featured: true,
      views: 342,
      createdDaysAgo: 6,
      approvedDaysAgo: 5,
      images: ["photo-1592750475338-74b7b21085ab", "photo-1511707171634-5f897ff02aa9"],
    },
    {
      key: "macbook",
      title: "MacBook Air M1 13-inch (2020) — 8GB / 256GB",
      description:
        "A reliable work-from-home laptop with 143 battery cycles and no repairs. The screen has no dead pixels and the keyboard and trackpad are in excellent shape. Includes the original 30W USB-C charger and a padded sleeve. Sold because I upgraded to a 14-inch model.",
      price: 78500,
      category: "electronics",
      condition: "used",
      location: "Dhanmondi, Dhaka",
      seller: "seller1",
      status: "approved",
      featured: true,
      views: 418,
      createdDaysAgo: 9,
      approvedDaysAgo: 8,
      images: ["photo-1517336714731-489689fd1ca8", "photo-1531297484001-80022131f5a1"],
    },
    {
      key: "sony",
      title: "Sony WH-1000XM4 Wireless Headphones",
      description:
        "Industry-leading noise cancelling headphones bought 14 months ago. Earpads are clean and intact, and the battery still lasts through a full workday. Comes with the original hard case, charging cable and 3.5mm cable. Firmware is up to date.",
      price: 21500,
      category: "electronics",
      condition: "like-new",
      location: "Banani, Dhaka",
      seller: "seller1",
      status: "sold",
      featured: false,
      views: 276,
      createdDaysAgo: 5,
      approvedDaysAgo: 4,
      images: ["photo-1505740420928-5e560c06d30e", "photo-1484704849700-f032a568e944"],
    },
    {
      key: "canon",
      title: "Canon EOS 200D DSLR with 18–55mm Kit Lens",
      description:
        "A great starter DSLR with roughly 9,000 shutter actuations. The sensor was recently cleaned and all buttons and dials work as they should. Includes two batteries, the charger, a 32GB SD card and a shoulder bag. Small cosmetic wear on the mode dial.",
      price: 34000,
      category: "electronics",
      condition: "used",
      location: "Dhanmondi, Dhaka",
      seller: "seller1",
      status: "approved",
      featured: false,
      views: 154,
      createdDaysAgo: 14,
      approvedDaysAgo: 13,
      images: ["photo-1502920917128-1aa500764cbd", "photo-1526170375885-4d8ecf77b99f"],
    },
    {
      key: "powerbank",
      title: "Xiaomi Mi Power Bank 3 20000mAh",
      description:
        "Fast-charging power bank with two USB-A ports and one USB-C port. Holds charge well and charges a phone about four times. A few light scratches on the casing. Selling because I no longer commute.",
      price: 1800,
      category: "electronics",
      condition: "used",
      location: "Dhanmondi, Dhaka",
      seller: "seller1",
      status: "pending",
      featured: false,
      views: 0,
      createdDaysAgo: 1,
      images: ["photo-1609091839311-d5365f9ff1c5", "photo-1583863788434-e58a36330cf0"],
    },
    {
      key: "harrypotter",
      title: "Complete Harry Potter Paperback Box Set (7 Books)",
      description:
        "All seven books in the original Bloomsbury paperback box set. Read once and stored on a shelf since then — no torn pages, water marks or missing books. The box itself has a little corner wear. Perfect gift for a first-time reader.",
      price: 3200,
      category: "books",
      condition: "used",
      location: "Mohammadpur, Dhaka",
      seller: "seller2",
      status: "approved",
      featured: false,
      views: 198,
      createdDaysAgo: 18,
      approvedDaysAgo: 17,
      images: ["photo-1512820790803-83ca734da794", "photo-1524578271613-d550eacf6090"],
    },
    {
      key: "hscguides",
      title: "HSC Physics 1st & 2nd Paper — Panjeree Guides",
      description:
        "Latest edition Panjeree guides for HSC Physics (both papers) with model tests and board questions. There are some pencil notes in the first few chapters and the covers show light shelf wear. Everything is legible and complete.",
      price: 650,
      category: "books",
      condition: "used",
      location: "Mohammadpur, Dhaka",
      seller: "seller2",
      status: "approved",
      featured: false,
      views: 87,
      createdDaysAgo: 21,
      approvedDaysAgo: 20,
      images: ["photo-1544947950-fa07a98d237f"],
    },
    {
      key: "himu",
      title: "Humayun Ahmed — Himu Samagra (Hardcover)",
      description:
        "A hardcover collection of all five Himu novels in one volume. The binding is tight and the pages are clean with no dog-ears. A must-have for any Himu fan — only selling because I was gifted a duplicate copy.",
      price: 1100,
      category: "books",
      condition: "like-new",
      location: "Mohammadpur, Dhaka",
      seller: "seller2",
      status: "sold",
      featured: false,
      views: 132,
      createdDaysAgo: 70,
      approvedDaysAgo: 69,
      images: ["photo-1495446815901-a7297e633e8d"],
    },
    {
      key: "ielts",
      title: "Cambridge IELTS 1–16 Academic Set with Audio",
      description:
        "The full Cambridge IELTS Academic series from 1 to 16. A few pencil answers remain in Tests 1–4 of book 15, otherwise the books are clean. Audio files can be shared as a Google Drive link after purchase.",
      price: 2400,
      category: "books",
      condition: "used",
      location: "Mohammadpur, Dhaka",
      seller: "seller2",
      status: "sold",
      featured: false,
      views: 164,
      createdDaysAgo: 40,
      approvedDaysAgo: 39,
      images: ["photo-1524578271613-d550eacf6090", "photo-1512820790803-83ca734da794"],
    },
    {
      key: "watch",
      title: "Casio MTP Analog Watch — Brown Leather Strap",
      description:
        "Classic Casio analog watch with a mineral glass dial and brown leather strap. New battery fitted last month and it keeps accurate time. The strap shows normal creasing from daily use. Comes with the original tin box.",
      price: 4200,
      category: "fashion",
      condition: "used",
      location: "Uttara, Dhaka",
      seller: "seller3",
      status: "approved",
      featured: false,
      views: 76,
      createdDaysAgo: 12,
      approvedDaysAgo: 11,
      images: ["photo-1523275335684-37898b6baf30", "photo-1546868871-7041f2a55e12"],
    },
    {
      key: "denimjacket",
      title: "Unisex Denim Jacket — Size M (Regular Fit)",
      description:
        "Medium-wash denim jacket in a classic regular fit. Worn a handful of times and freshly laundered; all buttons work and there are no stains or tears. Chest measures 40 inches and length is 26 inches. Great for layering in winter.",
      price: 1950,
      category: "fashion",
      condition: "used",
      location: "Uttara, Dhaka",
      seller: "seller3",
      status: "approved",
      featured: false,
      views: 64,
      createdDaysAgo: 16,
      approvedDaysAgo: 15,
      images: ["photo-1551537482-f2075a1d41f2", "photo-1543076447-215ad9ba6923"],
    },
    {
      key: "sofa",
      title: "L-Shaped Fabric Sofa — Grey (5 Seater)",
      description:
        "Comfortable L-shaped sofa with a removable, washable grey fabric cover. The foam cushions are firm and there is no sagging. One small faded patch on the back of the chaise (shown in photos). Moving abroad, so it must go this month. Buyer arranges pickup from Uttara.",
      price: 18500,
      category: "home",
      condition: "used",
      location: "Uttara, Dhaka",
      seller: "seller3",
      status: "approved",
      featured: true,
      views: 221,
      createdDaysAgo: 11,
      approvedDaysAgo: 10,
      images: ["photo-1555041469-a586c61ea9bc", "photo-1493663284031-b7e3aefcae8e"],
    },
    {
      key: "studytable",
      title: "Study Table with Bookshelf — Oak Finish",
      description:
        "Compact study desk (110cm × 55cm) with a two-tier bookshelf and a cable grommet. Laminate finish is intact with only minor edge wear. Easy to disassemble and reassemble; assembly screws and Allen key included.",
      price: 7200,
      category: "home",
      condition: "used",
      location: "Uttara, Dhaka",
      seller: "seller3",
      status: "sold",
      featured: false,
      views: 143,
      createdDaysAgo: 3,
      approvedDaysAgo: 2,
      images: ["photo-1518455027359-f3f8164ba6bd", "photo-1517705008128-361805f42e86"],
    },
    {
      key: "lamp",
      title: "Nordic Floor Lamp with Linen Shade",
      description:
        "Minimal floor lamp with a wooden tripod base and an off-white linen shade. Warm bulb included and the foot switch works perfectly. A few faint marks on the base. Looks great beside a reading chair.",
      price: 3400,
      category: "home",
      condition: "used",
      location: "Uttara, Dhaka",
      seller: "seller3",
      status: "pending",
      featured: false,
      views: 0,
      createdDaysAgo: 0,
      createdHoursAgo: 10,
      images: ["photo-1507473885765-e6ed057f782c"],
    },
    {
      key: "cricketbat",
      title: "SS Ton English Willow Cricket Bat — 2.10 lbs",
      description:
        "English willow bat used for one season of club cricket. The toe and edges are in good shape and the handle was re-gripped last month. Comes with a full-length bat cover. Pick up from Uttara or meet at a nearby ground.",
      price: 9800,
      category: "sports",
      condition: "used",
      location: "Uttara, Dhaka",
      seller: "seller3",
      status: "approved",
      featured: false,
      views: 187,
      createdDaysAgo: 8,
      approvedDaysAgo: 7,
      images: ["photo-1531415074968-036ba1b575da", "photo-1540747913346-19e32dc3e97e"],
    },
    {
      key: "yonex",
      title: "Yonex Astrox 88D Badminton Racket",
      description:
        "Original Yonex Astrox 88D bought from a authorized dealer, freshly strung with BG65 at 26 lbs. No clashes or paint chips. Comes with a Yonex full-cover bag and original grip.",
      price: 6200,
      category: "sports",
      condition: "like-new",
      location: "Uttara, Dhaka",
      seller: "seller3",
      status: "sold",
      featured: false,
      views: 112,
      createdDaysAgo: 22,
      approvedDaysAgo: 21,
      images: ["photo-1626224583764-f87db24ac4ea", "photo-1613918431703-aa50889e3be9"],
    },
    {
      key: "mtb",
      title: "Hero Sprint Pro 21-Speed Mountain Bike",
      description:
        "21-speed mountain bike with front suspension and disc brakes. Recently serviced with new brake pads and a clean chain. Frame size is 18 inches, suitable for riders around 5'6\" to 5'10\". A few scratches on the frame are visible in the photos.",
      price: 16500,
      category: "sports",
      condition: "used",
      location: "Uttara, Dhaka",
      seller: "seller3",
      status: "approved",
      featured: false,
      views: 156,
      createdDaysAgo: 26,
      approvedDaysAgo: 25,
      images: ["photo-1485965120184-e220f721d03e"],
    },
    {
      key: "ps4",
      title: "Sony PS4 Slim 1TB + 2 Controllers and 3 Games",
      description:
        "Well-maintained PS4 Slim with a 1TB hard drive. Both DualShock 4 controllers hold charge and have no stick drift. Includes FIFA 23, God of War and Spider-Man discs, all cables and the original box. Console was opened once for dust cleaning.",
      price: 29500,
      category: "gaming",
      condition: "used",
      location: "Dhanmondi, Dhaka",
      seller: "seller1",
      status: "approved",
      featured: true,
      views: 365,
      createdDaysAgo: 7,
      approvedDaysAgo: 6,
      images: ["photo-1606144042614-b2417e99c4e3", "photo-1592840496694-26d035b52b48"],
    },
    {
      key: "keychron",
      title: "Keychron K2 Mechanical Keyboard — Brown Switches",
      description:
        "Wireless 75% mechanical keyboard with hot-swappable Gateron brown switches, white backlight and Mac/Windows keycaps. Battery lasts around two weeks with backlight off. All keys work and the original cable and box are included.",
      price: 6800,
      category: "gaming",
      condition: "like-new",
      location: "Dhanmondi, Dhaka",
      seller: "seller1",
      status: "approved",
      featured: false,
      views: 95,
      createdDaysAgo: 2,
      approvedDaysAgo: 1,
      images: ["photo-1587829741301-dc798b83add3"],
    },
    {
      key: "switch",
      title: "Nintendo Switch OLED + Zelda: Tears of the Kingdom",
      description:
        "White Nintendo Switch OLED model with the dock, two Joy-Cons and a copy of Zelda. Screen has a protector fitted since day one.",
      price: 28500,
      category: "gaming",
      condition: "used",
      location: "Dhanmondi, Dhaka",
      seller: "seller1",
      status: "rejected",
      featured: false,
      views: 12,
      createdDaysAgo: 3,
      rejectedDaysAgo: 2,
      rejectionReason:
        "Photos are too dark to see the screen, and the description doesn't say whether the dock or charger is included. Please add clear photos and list what's in the box.",
      images: ["photo-1578303512597-81e6cc155b3e", "photo-1487215078519-e21cc028cb29"],
    },
    {
      key: "guitar",
      title: "Yamaha F310 Acoustic Guitar with Padded Bag",
      description:
        "Genuine Yamaha F310 acoustic guitar with a warm, balanced tone. Action was recently lowered for easier playing and the strings were changed last month. A small cosmetic dent on the lower bout (pictured). Includes a padded gig bag and capo.",
      price: 8900,
      category: "gaming",
      condition: "used",
      location: "Dhanmondi, Dhaka",
      seller: "seller1",
      status: "approved",
      featured: false,
      views: 121,
      createdDaysAgo: 10,
      approvedDaysAgo: 9,
      images: ["photo-1510915361894-db8b60106cb1"],
    },
  ];

  const listingById = {};
  const listingDocs = listingSpecs.map((spec) => {
    const createdAt = daysAgo(spec.createdDaysAgo, spec.createdHoursAgo || 0);
    const isLive = spec.status === "approved" || spec.status === "sold";
    const approvedAt = isLive ? daysAgo(spec.approvedDaysAgo ?? spec.createdDaysAgo) : null;
    const rejectedAt =
      spec.status === "rejected" ? daysAgo(spec.rejectedDaysAgo ?? spec.createdDaysAgo) : null;
    const doc = {
      _id: l[spec.key],
      title: spec.title,
      description: spec.description,
      images: spec.images.map((id) => img(id)),
      price: spec.price,
      categoryId: c[spec.category],
      condition: spec.condition,
      location: spec.location,
      sellerId: u[spec.seller],
      status: spec.status,
      isFeatured: spec.featured === true,
      views: spec.views,
      rejectionReason: spec.rejectionReason || "",
      createdAt,
      updatedAt: rejectedAt || approvedAt || createdAt,
      ...(approvedAt ? { approvedAt, approvedBy: u.admin } : {}),
      ...(rejectedAt ? { rejectedAt, rejectedBy: u.admin } : {}),
    };
    listingById[spec.key] = doc;
    return doc;
  });

  // 7. Orders, payments and reviews (all consistent with the API state machine).
  const orderId = (n) => new ObjectId();
  const payId = (n) => new ObjectId();
  const o = {
    o1: orderId(1),
    o2: orderId(2),
    o3: orderId(3),
    o4: orderId(4),
    o5: orderId(5),
    o6: orderId(6),
    o7: orderId(7),
    o8: orderId(8),
  };
  const p = {
    o1: payId(1),
    o2: payId(2),
    o3: payId(3),
    o4: payId(4),
    o5: payId(5),
    o6: payId(6),
    o7: payId(7),
    o8: payId(8),
  };

  const categoryName = (key) => categoryDocs.find((cat) => cat._id.equals(listingById[key].categoryId)).name;
  const snap = (key) => ({
    title: listingById[key].title,
    price: listingById[key].price,
    image: listingById[key].images[0],
    condition: listingById[key].condition,
    location: listingById[key].location,
    categoryName: categoryName(key),
  });
  const hist = (status, note, at, by) => ({ status, note, at, by });

  const orderDocs = [];
  const paymentDocs = [];
  const reviewDocs = [];

  const addOrder = ({ _id, number, listingKey, buyer, seller, status, paymentStatus, active, createdAt, paidAt = null, shippedAt = null, confirmedAt = null, deliveredAt = null, cancelledAt = null, refundedAt = null, paymentId = null, transactionId = null, cancelReason = "", refundReason = "", history, refundId = null, updatedAt }) => {
    const listing = listingById[listingKey];
    const doc = {
      _id,
      orderNumber: number,
      listingId: l[listingKey],
      listingSnapshot: snap(listingKey),
      buyerId: u[buyer],
      buyerSnapshot: buyerSnap(buyer),
      sellerId: u[seller],
      sellerSnapshot: sellerSnap(seller),
      amount: listing.price,
      currency: "bdt",
      status,
      paymentStatus,
      active,
      paymentId,
      transactionId,
      statusHistory: history,
      cancelReason,
      refundReason,
      createdAt,
      updatedAt,
      paidAt,
      shippedAt,
      deliveredAt,
      cancelledAt,
      refundedAt,
      ...(confirmedAt ? { confirmedAt } : {}),
      ...(refundId ? { refundId } : {}),
    };
    orderDocs.push(doc);
    return doc;
  };

  const addPayment = ({ _id, order, status, createdAt, paidAt = null, refundedAt = null, refundId = null, refundReason = "", refundAmount = null, failureReason = "" }) => {
    const orderDoc = orderDocs.find((item) => item._id.equals(order));
    const poisha = Math.round(orderDoc.amount * 100);
    const transactionId = paidAt
      ? `pi_3SeedDemo${orderDoc.orderNumber.replace(/[^0-9A-Za-z]/g, "").slice(-10)}${poisha}`
      : null;
    const doc = {
      _id,
      orderId: orderDoc._id,
      orderNumber: orderDoc.orderNumber,
      listingId: orderDoc.listingId,
      listingTitle: orderDoc.listingSnapshot.title,
      buyerId: orderDoc.buyerId,
      sellerId: orderDoc.sellerId,
      amount: orderDoc.amount,
      currency: "bdt",
      amountSmallestUnit: poisha,
      provider: "stripe",
      method: "card",
      status,
      sessionId: `cs_test_seed_${orderDoc.orderNumber.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      sessionUrl:
        status === "pending"
          ? `https://checkout.stripe.com/c/pay/cs_test_seed_${orderDoc.orderNumber.toLowerCase().replace(/[^a-z0-9]/g, "")}`
          : "",
      transactionId,
      stripePaymentIntentId: transactionId,
      paidAt,
      refundId,
      refundedAt,
      refundReason,
      refundAmount,
      failureReason,
      createdAt,
      updatedAt: refundedAt || paidAt || createdAt,
    };
    paymentDocs.push(doc);
    return doc;
  };

  /* ---- O1: delivered + paid + 5★ review (Himu Samagra, seller2, buyer2) ---- */
  {
    const createdAt = daysAgo(63);
    const paidAt = daysAgo(62);
    const shippedAt = daysAgo(61, 4);
    const deliveredAt = daysAgo(60, 6);
    addOrder({
      _id: o.o1,
      number: "BCH-DEMO-1001",
      listingKey: "himu",
      buyer: "buyer2",
      seller: "seller2",
      status: "delivered",
      paymentStatus: "paid",
      active: false,
      createdAt,
      paidAt,
      shippedAt,
      deliveredAt,
      paymentId: p.o1,
      transactionId: null,
      updatedAt: deliveredAt,
      history: [
        hist("pending", "Order placed, awaiting payment", createdAt, u.buyer2),
        hist("confirmed", "Payment verified via Stripe", paidAt, u.buyer2),
        hist("shipped", "Order shipped by seller", shippedAt, u.seller2),
        hist("delivered", "Delivery confirmed by buyer", deliveredAt, u.buyer2),
      ],
    });
    const pay = addPayment({ _id: p.o1, order: o.o1, status: "paid", createdAt, paidAt });
    orderDocs.find((d) => d._id.equals(o.o1)).transactionId = pay.transactionId;
    const reviewAt = daysAgo(60, 1);
    reviewDocs.push({
      _id: new ObjectId(),
      orderId: o.o1,
      orderNumber: "BCH-DEMO-1001",
      listingId: l.himu,
      listingTitle: listingById.himu.title,
      sellerId: u.seller2,
      reviewerId: u.buyer2,
      rating: 5,
      comment:
        "The book arrived carefully packed and in better condition than I expected. Farhana apu even added a handwritten thank-you note — highly recommended!",
      createdAt: reviewAt,
      updatedAt: reviewAt,
    });
  }

  /* ---- O2: shipped + paid, active (Sony XM4, seller1, buyer1) ---- */
  {
    const createdAt = daysAgo(3);
    const paidAt = daysAgo(2);
    const shippedAt = daysAgo(1);
    addOrder({
      _id: o.o2,
      number: "BCH-DEMO-1002",
      listingKey: "sony",
      buyer: "buyer1",
      seller: "seller1",
      status: "shipped",
      paymentStatus: "paid",
      active: true,
      createdAt,
      paidAt,
      shippedAt,
      paymentId: p.o2,
      updatedAt: shippedAt,
      history: [
        hist("pending", "Order placed, awaiting payment", createdAt, u.buyer1),
        hist("confirmed", "Payment verified via Stripe", paidAt, u.buyer1),
        hist("shipped", "Order shipped by seller", shippedAt, u.seller1),
      ],
    });
    const pay = addPayment({ _id: p.o2, order: o.o2, status: "paid", createdAt, paidAt });
    orderDocs.find((d) => d._id.equals(o.o2)).transactionId = pay.transactionId;
  }

  /* ---- O3: confirmed + paid, active (Study Table, seller3, buyer1) ---- */
  {
    const createdAt = daysAgo(1, 6);
    const paidAt = daysAgo(1);
    const confirmedAt = daysAgo(0, 20);
    addOrder({
      _id: o.o3,
      number: "BCH-DEMO-1003",
      listingKey: "studytable",
      buyer: "buyer1",
      seller: "seller3",
      status: "confirmed",
      paymentStatus: "paid",
      active: true,
      createdAt,
      paidAt,
      confirmedAt,
      paymentId: p.o3,
      updatedAt: confirmedAt,
      history: [
        hist("pending", "Order placed, awaiting payment", createdAt, u.buyer1),
        hist("confirmed", "Payment verified via Stripe", paidAt, u.buyer1),
        hist("confirmed", "Order confirmed by seller", confirmedAt, u.seller3),
      ],
    });
    const pay = addPayment({ _id: p.o3, order: o.o3, status: "paid", createdAt, paidAt });
    orderDocs.find((d) => d._id.equals(o.o3)).transactionId = pay.transactionId;
  }

  /* ---- O4: pending + unpaid, active, checkout session pending (Keychron, seller1, buyer1) ---- */
  {
    const createdAt = daysAgo(0, 6);
    addOrder({
      _id: o.o4,
      number: "BCH-DEMO-1004",
      listingKey: "keychron",
      buyer: "buyer1",
      seller: "seller1",
      status: "pending",
      paymentStatus: "unpaid",
      active: true,
      createdAt,
      updatedAt: createdAt,
      history: [hist("pending", "Order placed, awaiting payment", createdAt, u.buyer1)],
    });
    addPayment({ _id: p.o4, order: o.o4, status: "pending", createdAt });
  }

  /* ---- O5: cancelled + unpaid, payment session expired (Casio watch, seller3, buyer2) ---- */
  {
    const createdAt = daysAgo(9);
    const cancelledAt = daysAgo(8);
    addOrder({
      _id: o.o5,
      number: "BCH-DEMO-1005",
      listingKey: "watch",
      buyer: "buyer2",
      seller: "seller3",
      status: "cancelled",
      paymentStatus: "unpaid",
      active: false,
      createdAt,
      cancelledAt,
      updatedAt: cancelledAt,
      cancelReason: "Found a similar watch at a lower price.",
      history: [
        hist("pending", "Order placed, awaiting payment", createdAt, u.buyer2),
        hist("cancelled", "Found a similar watch at a lower price.", cancelledAt, u.buyer2),
      ],
    });
    addPayment({
      _id: p.o5,
      order: o.o5,
      status: "failed",
      createdAt,
      failureReason: "Checkout session expired",
    }).updatedAt = cancelledAt;
  }

  /* ---- O6: refunded (MTB, seller3, buyer1) — listing was relisted afterwards ---- */
  {
    const createdAt = daysAgo(24);
    const paidAt = daysAgo(24, -1);
    const refundedAt = daysAgo(22);
    const refundReason = "Seller could not hand over the bike in time — refunded at buyer's request.";
    addOrder({
      _id: o.o6,
      number: "BCH-DEMO-1006",
      listingKey: "mtb",
      buyer: "buyer1",
      seller: "seller3",
      status: "refunded",
      paymentStatus: "refunded",
      active: false,
      createdAt,
      paidAt,
      refundedAt,
      paymentId: p.o6,
      refundId: "re_seed_demo_0006",
      refundReason,
      updatedAt: refundedAt,
      history: [
        hist("pending", "Order placed, awaiting payment", createdAt, u.buyer1),
        hist("confirmed", "Payment verified via Stripe", paidAt, u.buyer1),
        hist("refunded", `Refunded via Stripe: ${refundReason}`, refundedAt, u.admin),
      ],
    });
    const pay = addPayment({
      _id: p.o6,
      order: o.o6,
      status: "refunded",
      createdAt,
      paidAt,
      refundedAt,
      refundId: "re_seed_demo_0006",
      refundReason,
      refundAmount: 1650000,
    });
    orderDocs.find((d) => d._id.equals(o.o6)).transactionId = pay.transactionId;
    // The listing went live again when the undelivered order was refunded.
    listingById.mtb.updatedAt = refundedAt;
  }

  /* ---- O7: delivered + paid + 4★ review (IELTS set, seller2, buyer1) ---- */
  {
    const createdAt = daysAgo(34);
    const paidAt = daysAgo(34, -1);
    const shippedAt = daysAgo(33);
    const deliveredAt = daysAgo(32);
    addOrder({
      _id: o.o7,
      number: "BCH-DEMO-1007",
      listingKey: "ielts",
      buyer: "buyer1",
      seller: "seller2",
      status: "delivered",
      paymentStatus: "paid",
      active: false,
      createdAt,
      paidAt,
      shippedAt,
      deliveredAt,
      paymentId: p.o7,
      updatedAt: deliveredAt,
      history: [
        hist("pending", "Order placed, awaiting payment", createdAt, u.buyer1),
        hist("confirmed", "Payment verified via Stripe", paidAt, u.buyer1),
        hist("shipped", "Order shipped by seller", shippedAt, u.seller2),
        hist("delivered", "Delivery confirmed by buyer", deliveredAt, u.buyer1),
      ],
    });
    const pay = addPayment({ _id: p.o7, order: o.o7, status: "paid", createdAt, paidAt });
    orderDocs.find((d) => d._id.equals(o.o7)).transactionId = pay.transactionId;
    const reviewAt = daysAgo(31, 8);
    reviewDocs.push({
      _id: new ObjectId(),
      orderId: o.o7,
      orderNumber: "BCH-DEMO-1007",
      listingId: l.ielts,
      listingTitle: listingById.ielts.title,
      sellerId: u.seller2,
      reviewerId: u.buyer1,
      rating: 4,
      comment:
        "Genuine Cambridge books with some pencil notes in Tests 1–4, exactly as described. Great value for the price — delivery took a day longer than promised.",
      createdAt: reviewAt,
      updatedAt: reviewAt,
    });
  }

  /* ---- O8: delivered + paid + 5★ review (Yonex racket, seller3, buyer2) ---- */
  {
    const createdAt = daysAgo(16);
    const paidAt = daysAgo(16, -1);
    const shippedAt = daysAgo(15);
    const deliveredAt = daysAgo(14);
    addOrder({
      _id: o.o8,
      number: "BCH-DEMO-1008",
      listingKey: "yonex",
      buyer: "buyer2",
      seller: "seller3",
      status: "delivered",
      paymentStatus: "paid",
      active: false,
      createdAt,
      paidAt,
      shippedAt,
      deliveredAt,
      paymentId: p.o8,
      updatedAt: deliveredAt,
      history: [
        hist("pending", "Order placed, awaiting payment", createdAt, u.buyer2),
        hist("confirmed", "Payment verified via Stripe", paidAt, u.buyer2),
        hist("shipped", "Order shipped by seller", shippedAt, u.seller3),
        hist("delivered", "Delivery confirmed by buyer", deliveredAt, u.buyer2),
      ],
    });
    const pay = addPayment({ _id: p.o8, order: o.o8, status: "paid", createdAt, paidAt });
    orderDocs.find((d) => d._id.equals(o.o8)).transactionId = pay.transactionId;
    const reviewAt = daysAgo(13, 6);
    reviewDocs.push({
      _id: new ObjectId(),
      orderId: o.o8,
      orderNumber: "BCH-DEMO-1008",
      listingId: l.yonex,
      listingTitle: listingById.yonex.title,
      sellerId: u.seller3,
      reviewerId: u.buyer2,
      rating: 5,
      comment:
        "Racket was freshly strung and came with the original cover. Tanvir bhai even met me halfway for pickup. Smooth experience!",
      createdAt: reviewAt,
      updatedAt: reviewAt,
    });
  }

  // Sold listings: mark soldAt / soldTo / updatedAt from their paid orders.
  for (const orderDoc of orderDocs) {
    if (orderDoc.status === "cancelled") continue;
    if (orderDoc.status === "refunded") continue;
    const key = Object.keys(l).find((k) => l[k].equals(orderDoc.listingId));
    if (!key) continue;
    listingById[key].status = "sold";
    listingById[key].soldAt = orderDoc.paidAt;
    listingById[key].soldTo = orderDoc.buyerId;
    listingById[key].updatedAt = orderDoc.deliveredAt || orderDoc.shippedAt || orderDoc.confirmedAt || orderDoc.paidAt;
  }
  // O4 is only reserved (unpaid) — the listing stays live.
  listingById.keychron.status = "approved";
  delete listingById.keychron.soldAt;
  delete listingById.keychron.soldTo;

  await db.collection("orders").insertMany(orderDocs);
  await db.collection("payments").insertMany(paymentDocs);
  await db.collection("reviews").insertMany(reviewDocs);

  // 8. Listings (after sold statuses are finalised).
  await db.collection("listings").insertMany(listingDocs);

  // 9. Wishlists for the demo buyers.
  await db.collection("user").updateOne(
    { _id: u.buyer1 },
    { $set: { wishlist: [String(l.iphone), String(l.harrypotter), String(l.cricketbat)] } },
  );
  await db.collection("user").updateOne(
    { _id: u.buyer2 },
    { $set: { wishlist: [String(l.macbook), String(l.denimjacket)] } },
  );

  // 10. Notifications (a realistic mix of read and unread).
  const notificationDocs = [
    // buyer1
    {
      userId: u.buyer1,
      type: "order_shipped",
      title: "Order shipped",
      message:
        'Your order BCH-DEMO-1002 for "Sony WH-1000XM4 Wireless Headphones" is on its way. Mark it as delivered once you receive it.',
      relatedId: String(o.o2),
      isRead: false,
      createdAt: daysAgo(1),
    },
    {
      userId: u.buyer1,
      type: "payment_verified",
      title: "Payment successful",
      message:
        'Your payment for "Study Table with Bookshelf — Oak Finish" was verified. Order BCH-DEMO-1003 is confirmed and the seller has been notified.',
      relatedId: String(o.o3),
      isRead: false,
      createdAt: daysAgo(1),
    },
    {
      userId: u.buyer1,
      type: "payment_refunded",
      title: "Refund processed",
      message:
        'Your payment of BDT 16,500 for order BCH-DEMO-1006 ("Hero Sprint Pro 21-Speed Mountain Bike") was refunded via Stripe.',
      relatedId: String(o.o6),
      isRead: true,
      createdAt: daysAgo(22),
    },
    {
      userId: u.buyer1,
      type: "payment_verified",
      title: "Payment successful",
      message:
        'Your payment for "Cambridge IELTS 1–16 Academic Set with Audio" was verified. Order BCH-DEMO-1007 is confirmed and the seller has been notified.',
      relatedId: String(o.o7),
      isRead: true,
      createdAt: daysAgo(34),
    },
    // buyer2
    {
      userId: u.buyer2,
      type: "order_delivered",
      title: "Order delivered",
      message:
        'Order BCH-DEMO-1008 was marked as delivered by the buyer. The buyer can now leave a review.',
      relatedId: String(o.o8),
      isRead: true,
      createdAt: daysAgo(14),
    },
    {
      userId: u.buyer2,
      type: "payment_verified",
      title: "Payment successful",
      message:
        'Your payment for "Yonex Astrox 88D Badminton Racket" was verified. Order BCH-DEMO-1008 is confirmed and the seller has been notified.',
      relatedId: String(o.o8),
      isRead: true,
      createdAt: daysAgo(16),
    },
    // seller1
    {
      userId: u.seller1,
      type: "order_placed",
      title: "New order received",
      message:
        'Mehedi Hasan placed order BCH-DEMO-1004 for "Keychron K2 Mechanical Keyboard — Brown Switches". It will be confirmed once payment is verified.',
      relatedId: String(o.o4),
      isRead: false,
      createdAt: daysAgo(0, 6),
    },
    {
      userId: u.seller1,
      type: "payment_received",
      title: "Payment received - order confirmed",
      message:
        'Payment for order BCH-DEMO-1002 ("Sony WH-1000XM4 Wireless Headphones") was verified. Please prepare the item for shipping.',
      relatedId: String(o.o2),
      isRead: true,
      createdAt: daysAgo(2),
    },
    {
      userId: u.seller1,
      type: "listing_rejected",
      title: "Listing needs changes",
      message:
        'Your listing "Nintendo Switch OLED + Zelda: Tears of the Kingdom" was rejected. Reason: Photos are too dark to see the screen, and the description doesn\'t say whether the dock or charger is included.',
      relatedId: String(l.switch),
      isRead: false,
      createdAt: daysAgo(2),
    },
    {
      userId: u.seller1,
      type: "listing_approved",
      title: "Listing approved",
      message: 'Your listing "iPhone 13 128GB — Midnight" is now live on Bechedaw.',
      relatedId: String(l.iphone),
      isRead: true,
      createdAt: daysAgo(5),
    },
    // seller2
    {
      userId: u.seller2,
      type: "review_received",
      title: "New review received",
      message: "Sadia Afrin rated order BCH-DEMO-1001 5 out of 5.",
      relatedId: String(reviewDocs[0]._id),
      isRead: true,
      createdAt: daysAgo(60, 1),
    },
    {
      userId: u.seller2,
      type: "review_received",
      title: "New review received",
      message: "Mehedi Hasan rated order BCH-DEMO-1007 4 out of 5.",
      relatedId: String(reviewDocs[1]._id),
      isRead: true,
      createdAt: daysAgo(31, 8),
    },
    // seller3
    {
      userId: u.seller3,
      type: "order_refunded",
      title: "Order refunded",
      message:
        'Order BCH-DEMO-1006 ("Hero Sprint Pro 21-Speed Mountain Bike") was refunded to the buyer by an administrator. The listing is live again.',
      relatedId: String(o.o6),
      isRead: true,
      createdAt: daysAgo(22),
    },
    {
      userId: u.seller3,
      type: "review_received",
      title: "New review received",
      message: "Sadia Afrin rated order BCH-DEMO-1008 5 out of 5.",
      relatedId: String(reviewDocs[2]._id),
      isRead: false,
      createdAt: daysAgo(13, 6),
    },
    {
      userId: u.seller3,
      type: "listing_approved",
      title: "Listing approved",
      message: 'Your listing "L-Shaped Fabric Sofa — Grey (5 Seater)" is now live on Bechedaw.',
      relatedId: String(l.sofa),
      isRead: true,
      createdAt: daysAgo(10),
    },
    // admin
    {
      userId: u.admin,
      type: "listing_created",
      title: "New listing awaiting review",
      message: 'Arif Hossain submitted "Xiaomi Mi Power Bank 3 20000mAh" for approval.',
      relatedId: String(l.powerbank),
      isRead: false,
      createdAt: daysAgo(1),
    },
    {
      userId: u.admin,
      type: "listing_created",
      title: "New listing awaiting review",
      message: 'Tanvir Ahmed submitted "Nordic Floor Lamp with Linen Shade" for approval.',
      relatedId: String(l.lamp),
      isRead: false,
      createdAt: daysAgo(0, 10),
    },
  ];
  await db.collection("notifications").insertMany(
    notificationDocs.map((doc) => ({ _id: new ObjectId(), ...doc })),
  );

  // Summary
  const counts = {};
  for (const name of ["user", "sellerApplications", "categories", "listings", "orders", "payments", "reviews", "notifications"]) {
    counts[name] = await db.collection(name).countDocuments();
  }
  console.log("\nSeed complete:");
  for (const [name, count] of Object.entries(counts)) {
    console.log(`  ${name.padEnd(20)} ${count}`);
  }
  const listingCounts = {};
  for (const doc of listingDocs) listingCounts[doc.status] = (listingCounts[doc.status] || 0) + 1;
  console.log("  listing statuses    ", JSON.stringify(listingCounts));
  console.log("\nDemo logins (shown once; stored only in your .env or this output):");
  for (const [key, account] of Object.entries(ACCOUNTS)) {
    const note = key === "admin" ? "  (admin)" : "";
    console.log(`  ${account.email.padEnd(26)} / ${account.password}${note}`);
  }

  await client.close();
}

function patchValue(primary, fallback) {
  return primary ?? fallback ?? "";
}

main().catch((error) => {
  console.error("\nSeed failed:", error.message);
  process.exit(1);
});
