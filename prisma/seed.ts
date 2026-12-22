import { PrismaClient } from "@prisma/client";
import { hash } from "argon2";
const db = new PrismaClient();
const categories = [
  "Fruit 🍎 Apple Banana Orange Mango Pear",
  "Dairy 🥛 Milk Paneer Curd Butter Lassi",
  "Bakery 🍞 Bread Bun Pav Rusk Croissant",
  "Vegetables 🥕 Carrot Potato Tomato Cucumber Onion",
  "Rice 🍚 Basmati Sona-Masoori Indrayani Brown Kolam",
  "Snacks 🍿 Popcorn Chips Chivda Sev Makhana",
  "Drinks 🧃 Guava Apple Orange Lemon Kokum",
  "Pulses 🫘 Moong Masoor Chana Toor Urad",
  "Nuts 🥜 Almonds Cashews Raisins Pistachios Walnuts",
  "Spices 🌶️ Turmeric Chilli Coriander Cumin Pepper",
  "Tea 🍵 Assam Green Ginger Masala Darjeeling",
  "Coffee ☕ Filter Instant Arabica Robusta Espresso",
  "Cookies 🍪 Oat Chocolate Jeera Coconut Butter",
  "Flour 🌾 Atta Besan Maida Jowar Ragi",
  "Oil 🌻 Sunflower Groundnut Mustard Coconut Sesame",
  "Sweets 🍫 Barfi Peda Ladoo Chocolate Chikki",
  "Soap 🧼 Neem Aloe Rose Sandal Lemon",
  "Pasta 🍝 Penne Fusilli Spaghetti Macaroni Farfalle",
  "Cereal 🥣 Oats Muesli Cornflakes Granola Poha",
  "Frozen 🍦 Vanilla Chocolate Mango Strawberry Kulfi",
];
async function seed() {
  if (process.env.DEMO !== "true" || (await db.store.count())) return;
  const password = await hash("Kirana@2026");
  const accounts = [
    "owner",
    "cashier",
    "manager",
    "customer",
    "rider",
    "admin",
    ...Array.from({ length: 200 }, (_, i) => "buyer" + i),
    ...Array.from({ length: 15 }, (_, i) => "driver" + i),
    "other",
  ];
  await db.$transaction(
    async (t) => {
      await t.user.createMany({
        data: accounts.map((id, i) => ({
          id,
          password,
          role:
            i < 6
              ? id
              : id === "other"
                ? "owner"
                : i < 206
                  ? "customer"
                  : "rider",
          org: id === "other" ? 2 : 1,
          branch: id === "other" ? 4 : 1,
        })),
      });
      for (let branch = 1; branch <= 5; branch++) {
        await t.store.create({
          data: {
            id: branch,
            org: [0, 1, 1, 1, 2, 3][branch],
            name: [
              "",
              "Akurdi Market",
              "Nigdi Central",
              "Ravet Fresh",
              "Pimpri Pantry",
              "Wakad Daily",
            ][branch],
          },
        });
        const stock = Array.from({ length: 500 }, (_, i) => {
          const [category, icon, ...names] = categories[i % 20].split(" ");
          const price = (15 + ((i * 17 + branch) % 190)) * 100;
          return {
            branch,
            category,
            icon,
            sku: String(8900000000000 + i),
            name:
              names[Math.floor(i / 20) % 5] +
              " · " +
              category +
              " / " +
              [1, 2, 3, 4, 6][Math.floor(i / 100)] +
              " pack",
            price,
            cost: Math.floor(price * 0.78),
            tax: i % 4 === 0 ? 0 : 5,
            qty: (i * 31 + branch * 23) % 90,
            expiry: new Date(Date.now() + 86400000 * (1 + (i % 180))),
          };
        });
        await t.stock.createMany({ data: stock });
        await t.event.createMany({
          data: Array.from({ length: 5 }, (_, i) => ({
            branch,
            actor: "seed",
            kind: "Supplier",
            label: "Pune Wholesale " + (branch * 5 + i),
            amount: 0,
          })),
        });
        await t.sale.createMany({
          data: Array.from({ length: 730 }, (_, i) => {
            const lines = [stock[(i * 7) % 500], stock[(i * 7 + 1) % 500]].map(
              ({ sku, name, price, cost, tax }) => ({
                sku,
                name,
                price,
                cost,
                tax,
                qty: (i % 3) + 1,
              }),
            );
            return {
              id: "DEMO-" + branch + "-" + i,
              branch,
              actor: "buyer" + (i % 200),
              lines,
              status: "Delivered",
              created: new Date(Date.now() - Math.floor(i / 2) * 86400000),
              payment: i % 2 ? "COD" : "Cash",
              address: "",
              total: lines.reduce((a, l) => a + l.price * l.qty, 0),
              tax: lines.reduce(
                (a, l) =>
                  a + Math.round((l.price * l.qty * l.tax) / (100 + l.tax)),
                0,
              ),
              discount: 0,
            };
          }),
        });
      }
    },
    { timeout: 60000 },
  );
}
seed().finally(() => db.$disconnect());
