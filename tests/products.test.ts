import type { Express } from "express";
import request from "supertest";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { createFirstAdmin } from "../src/employees/first-admin.ts";
import { createTestDatabase } from "./test-database.ts";

const olena = { username: "olena", password: "correct horse battery" };
const flour = { sku: "ab-1", name: " Flour ", unit: "kg", minimumStock: 2.5 };

let database: ReturnType<typeof createTestDatabase>;
let app: Express;
let adminCookie: string;

beforeEach(async () => {
  database = createTestDatabase();
  app = createApp(database.db);
  await createFirstAdmin(database.db, olena);
  adminCookie = await logIn(olena);
});

afterEach(() => {
  database.cleanup();
});

/** Returns the session cookie as a browser would send it back. */
async function logIn(credentials: { username: string; password: string }) {
  const response = await request(app).post("/auth/login").send(credentials);
  expect(response.status).toBe(200);
  return response.headers["set-cookie"]?.[0]?.split(";")[0] ?? "";
}

function addProduct(body: string | object, cookie = adminCookie) {
  return request(app)
    .post("/products")
    .set("Cookie", cookie)
    .type("json")
    .send(body);
}

function listProducts(cookie = adminCookie) {
  return request(app).get("/products").set("Cookie", cookie);
}

function getProduct(id: number | string, cookie = adminCookie) {
  return request(app).get(`/products/${id}`).set("Cookie", cookie);
}

/** Adds a storekeeper and returns their session cookie. */
async function logInStorekeeper() {
  const taras = { username: "taras", password: "another long password" };
  const response = await request(app)
    .post("/employees")
    .set("Cookie", adminCookie)
    .send({ ...taras, role: "storekeeper" });
  expect(response.status).toBe(201);
  return logIn(taras);
}

it("returns an empty list if there are no products", async () => {
  const response = await listProducts();

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ products: [] });
});

it("shows products to a storekeeper and to an admin", async () => {
  // The order of SKUs and names differs from the order of ids.
  const added = [
    (await addProduct({ ...flour, sku: "z", name: "Yeast" })).body.product,
    (await addProduct({ sku: "a", name: "Apron", unit: "pcs" })).body.product,
    (await addProduct({ ...flour, sku: "m", name: "Milk" })).body.product,
  ];
  expect(added.map(({ sku }) => sku)).toEqual(["Z", "A", "M"]);

  for (const cookie of [adminCookie, await logInStorekeeper()]) {
    const list = await listProducts(cookie);
    expect(list.status).toBe(200);
    expect(list.body).toEqual({ products: added });

    const one = await getProduct(added[1].id, cookie);
    expect(one.status).toBe(200);
    expect(one.body).toEqual({ product: added[1] });
  }
});

it.each([
  "999999",
  "9".repeat(30),
  "abc",
  "1.0",
  "-1",
  "0x1",
  "1e0",
  "%20",
  // Not valid URL encoding.
  "%zz",
])("returns 404 for a product with the id %j", async (id) => {
  // Has the id 1, which "1.0", "0x1" and "1e0" must not match.
  expect((await addProduct(flour)).body.product.id).toBe(1);

  const response = await getProduct(id);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: "NOT_FOUND", message: expect.any(String) },
  });
});

it("forbids a storekeeper to add a product", async () => {
  const cookie = await logInStorekeeper();

  for (const response of [
    await addProduct(flour, cookie),
    // The role is checked before the body.
    await addProduct('{"sku":', cookie),
  ]) {
    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: { code: "FORBIDDEN", message: expect.any(String) },
    });
  }
  expect((await listProducts()).body.products).toEqual([]);
});

it("requires a session for products", async () => {
  const { id } = (await addProduct(flour)).body.product;

  for (const response of [
    await listProducts(""),
    await getProduct(id, ""),
    await addProduct({ ...flour, sku: "other" }, ""),
  ]) {
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  }
  expect((await listProducts()).body.products).toHaveLength(1);
});

it.each([
  ["without a minimum stock", undefined],
  ["with null as the minimum stock", null],
])("never marks a product %s for reordering", async (_case, minimumStock) => {
  const response = await addProduct({ ...flour, minimumStock });

  expect(response.status).toBe(201);
  expect(response.body.product).toMatchObject({
    minimumStock: null,
    needsReorder: false,
  });
});

it.each(["ab-1", "AB-1", "Ab-1"])(
  "returns 409 for the SKU %s if ab-1 exists",
  async (sku) => {
    await addProduct(flour);
    const before = (await listProducts()).body;

    const response = await addProduct({ ...flour, sku, name: "Sugar" });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "SKU_TAKEN", message: expect.any(String) },
    });
    expect((await listProducts()).body).toEqual(before);
  },
);

it("adds two products with the same name", async () => {
  await addProduct(flour);

  expect((await addProduct({ ...flour, sku: "ab-2" })).status).toBe(201);
  expect((await listProducts()).body.products).toHaveLength(2);
});

it.each([
  ["a missing SKU", { ...flour, sku: undefined }],
  ["a SKU that is not a string", { ...flour, sku: 1 }],
  ["an empty SKU", { ...flour, sku: "" }],
  ["a long SKU", { ...flour, sku: "a".repeat(65) }],
  ["a space in the SKU", { ...flour, sku: "ab 1" }],
  ["a line break after the SKU", { ...flour, sku: "ab-1\n" }],
  ["other letters in the SKU", { ...flour, sku: "аб-1" }],
  ["a missing name", { ...flour, name: undefined }],
  ["a blank name", { ...flour, name: "  " }],
  ["a long name", { ...flour, name: "a".repeat(201) }],
  ["a missing unit", { ...flour, unit: undefined }],
  ["an unknown unit", { ...flour, unit: "g" }],
  ["a unit in another letter case", { ...flour, unit: "KG" }],
  ["a minimum stock in a string", { ...flour, minimumStock: "2.5" }],
  ["a minimum stock of 0", { ...flour, minimumStock: 0 }],
  ["a negative minimum stock", { ...flour, minimumStock: -1 }],
  ["a large minimum stock", { ...flour, minimumStock: 1_000_000.001 }],
  [
    "an infinite minimum stock",
    '{"sku":"a","name":"A","unit":"kg","minimumStock":1e999}',
  ],
  ["a fractional minimum in pcs", { ...flour, unit: "pcs" }],
  ["a minimum in kg that is too precise", { ...flour, minimumStock: 1.0005 }],
  [
    "a minimum in l that is too precise",
    { ...flour, unit: "l", minimumStock: 0.0001 },
  ],
  [
    "a minimum in m that is too precise",
    { ...flour, unit: "m", minimumStock: 999_999.9999 },
  ],
  ["malformed JSON", '{"sku":'],
  ["null as the body", "null"],
  ["no body", ""],
])("returns 400 for adding a product with %s", async (_case, body) => {
  const response = await addProduct(body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
  expect((await listProducts()).body.products).toEqual([]);
});

it.each([
  ["the longest SKU", { sku: "A0._-/BC".repeat(8) }],
  ["the shortest SKU", { sku: "7" }],
  ["the longest name", { name: "a".repeat(200) }],
  ["the longest name after trimming", { name: "a".repeat(200) }, "  "],
  ["the largest minimum stock", { minimumStock: 1_000_000 }],
  ["the largest minimum in pcs", { unit: "pcs", minimumStock: 1_000_000 }],
  ["the smallest minimum in kg", { minimumStock: 0.001 }],
  ["three decimal places in l", { unit: "l", minimumStock: 1.005 }],
  ["three decimal places in m", { unit: "m", minimumStock: 999_999.999 }],
])("adds a product with %s", async (_case, fields, padding = "") => {
  const product = { ...flour, name: "Flour", ...fields };

  const response = await addProduct({
    ...product,
    name: padding + product.name + padding,
  });

  expect(response.status).toBe(201);
  expect(response.body.product).toMatchObject({ sku: "AB-1", ...fields });
});

it("adds a product with a stock of 0", async () => {
  const response = await addProduct(flour);

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    product: {
      id: expect.any(Number),
      sku: "AB-1",
      name: "Flour",
      unit: "kg",
      stock: 0,
      minimumStock: 2.5,
      needsReorder: true,
    },
  });
});
