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

function changeProduct(
  id: number | string,
  body: string | object,
  cookie = adminCookie,
) {
  return request(app)
    .patch(`/products/${id}`)
    .set("Cookie", cookie)
    .type("json")
    .send(body);
}

function deleteProduct(id: number | string, cookie = adminCookie) {
  return request(app).delete(`/products/${id}`).set("Cookie", cookie);
}

function recordMovement(
  id: number,
  kind: "receipts" | "issues",
  body: { quantity: number },
) {
  return request(app)
    .post(`/products/${id}/${kind}`)
    .set("Cookie", adminCookie)
    .send(body);
}

function getHistory(id: number) {
  return request(app)
    .get(`/products/${id}/movements`)
    .set("Cookie", adminCookie);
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

it("changes only the name if only the name is sent", async () => {
  const { product } = (await addProduct(flour)).body;
  const other = (await addProduct({ ...flour, sku: "ab-2" })).body.product;

  const response = await changeProduct(product.id, { name: " Rye flour " });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ product: { ...product, name: "Rye flour" } });
  expect((await listProducts()).body.products).toEqual([
    { ...product, name: "Rye flour" },
    other,
  ]);
});

it("changes the SKU and returns it in uppercase", async () => {
  const { product } = (await addProduct(flour)).body;

  const response = await changeProduct(product.id, { sku: "rye-1" });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ product: { ...product, sku: "RYE-1" } });
  expect((await getProduct(product.id)).body).toEqual(response.body);
});

it.each(["ab-1", "AB-1", "Ab-1"])(
  "accepts the product's own SKU as %s",
  async (sku) => {
    const { product } = (await addProduct(flour)).body;

    const response = await changeProduct(product.id, { sku });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ product });
  },
);

it.each(["ab-1", "AB-1", "Ab-1"])(
  "returns 409 for a change to the SKU %s if another product has ab-1",
  async (sku) => {
    await addProduct(flour);
    const { id } = (await addProduct({ ...flour, sku: "ab-2" })).body.product;
    const before = (await listProducts()).body;

    const response = await changeProduct(id, { sku, name: "Sugar" });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "SKU_TAKEN", message: expect.any(String) },
    });
    expect((await listProducts()).body).toEqual(before);
  },
);

it("changes the unit of a product without movements", async () => {
  const { product } = (await addProduct(flour)).body;

  const response = await changeProduct(product.id, { unit: "l" });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ product: { ...product, unit: "l" } });
  expect((await getProduct(product.id)).body).toEqual(response.body);
});

it("rejects a new unit that the minimum stock does not fit", async () => {
  const { product } = (await addProduct(flour)).body;

  const response = await changeProduct(product.id, { unit: "pcs" });

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe("VALIDATION_ERROR");
  expect((await getProduct(product.id)).body).toEqual({ product });
});

it.each([3, null])(
  "changes the unit together with the minimum stock %j",
  async (minimumStock) => {
    const { product } = (await addProduct(flour)).body;

    const response = await changeProduct(product.id, {
      unit: "pcs",
      minimumStock,
    });

    expect(response.status).toBe(200);
    expect(response.body.product).toMatchObject({ unit: "pcs", minimumStock });
    expect((await getProduct(product.id)).body).toEqual(response.body);
  },
);

it("locks the unit of a product with movements", async () => {
  const { id } = (await addProduct(flour)).body.product;
  // The movements add up to 0, but the history still needs the unit.
  for (const kind of ["receipts", "issues"] as const) {
    expect((await recordMovement(id, kind, { quantity: 2 })).status).toBe(201);
  }
  const before = (await getProduct(id)).body;
  expect(before.product.stock).toBe(0);

  for (const body of [
    { unit: "l" },
    // The minimum stock does not fit the unit either.
    { unit: "pcs" },
    { unit: "pcs", minimumStock: 3, name: "Sugar", sku: "new" },
  ]) {
    const response = await changeProduct(id, body);
    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "UNIT_LOCKED", message: expect.any(String) },
    });
    expect((await getProduct(id)).body).toEqual(before);
  }
});

it("changes the other fields of a product with movements", async () => {
  const { product } = (await addProduct(flour)).body;
  expect(
    (await recordMovement(product.id, "receipts", { quantity: 2 })).status,
  ).toBe(201);
  const history = (await getHistory(product.id)).body;
  expect(history.movements).toHaveLength(1);
  const changes = { sku: "RYE-1", name: "Rye flour", minimumStock: 1.5 };

  // The current unit is not a change.
  const response = await changeProduct(product.id, { ...changes, unit: "kg" });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    product: { ...product, ...changes, stock: 2, needsReorder: false },
  });
  expect((await getProduct(product.id)).body).toEqual(response.body);
  expect((await getHistory(product.id)).body).toEqual(history);
});

// The other fields in these requests are valid, but must not change either.
it.each([
  ["a SKU that is not a string", { name: "Sugar", sku: 1 }],
  ["null as the SKU", { name: "Sugar", sku: null }],
  ["an empty SKU", { name: "Sugar", sku: "" }],
  ["a long SKU", { name: "Sugar", sku: "a".repeat(65) }],
  ["a space in the SKU", { name: "Sugar", sku: "ab 1" }],
  ["a name that is not a string", { sku: "new", name: 1 }],
  ["null as the name", { sku: "new", name: null }],
  ["a blank name", { sku: "new", name: "  " }],
  ["a long name", { sku: "new", name: "a".repeat(201) }],
  ["null as the unit", { name: "Sugar", unit: null }],
  ["an unknown unit", { name: "Sugar", unit: "g" }],
  ["a unit in another letter case", { name: "Sugar", unit: "KG" }],
  ["a minimum stock in a string", { name: "Sugar", minimumStock: "2.5" }],
  ["a minimum stock of 0", { name: "Sugar", minimumStock: 0 }],
  ["a negative minimum stock", { name: "Sugar", minimumStock: -1 }],
  ["a large minimum stock", { name: "Sugar", minimumStock: 1_000_000.001 }],
  ["an infinite minimum stock", '{"name":"Sugar","minimumStock":1e999}'],
  ["a minimum that is too precise", { name: "Sugar", minimumStock: 1.0005 }],
  [
    "a fractional minimum for the new unit",
    { name: "Sugar", unit: "pcs", minimumStock: 1.5 },
  ],
  ["no fields", {}],
  ["only fields that cannot be changed", { id: 7, stock: 5 }],
  ["malformed JSON", '{"name":'],
  ["null as the body", "null"],
  ["an array as the body", "[]"],
  ["no body", ""],
])("returns 400 for changing a product with %s", async (_case, body) => {
  const { product } = (await addProduct(flour)).body;

  const response = await changeProduct(product.id, body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: "VALIDATION_ERROR", message: expect.any(String) },
  });
  expect((await getProduct(product.id)).body).toEqual({ product });
});

it("forbids a storekeeper to change a product", async () => {
  const { product } = (await addProduct(flour)).body;
  const cookie = await logInStorekeeper();

  for (const response of [
    await changeProduct(product.id, { name: "Sugar" }, cookie),
    // The role is checked before the body and the id.
    await changeProduct(product.id, '{"name":', cookie),
    await changeProduct(999999, { name: "Sugar" }, cookie),
  ]) {
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  }
  expect((await getProduct(product.id)).body).toEqual({ product });
});

it("requires a session to change a product", async () => {
  const { product } = (await addProduct(flour)).body;

  const response = await changeProduct(product.id, { name: "Sugar" }, "");

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe("UNAUTHENTICATED");
  expect((await getProduct(product.id)).body).toEqual({ product });
});

it.each(["999999", "abc", "1.0", "-1", "%zz"])(
  "returns 404 for changing a product with the id %j",
  async (id) => {
    const { product } = (await addProduct(flour)).body;
    expect(product.id).toBe(1);

    const response = await changeProduct(id, { name: "Sugar" });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect((await getProduct(product.id)).body).toEqual({ product });
  },
);

it("marks a product for reordering by its new minimum stock", async () => {
  const { product } = (await addProduct({ ...flour, minimumStock: null })).body;
  expect(
    (await recordMovement(product.id, "receipts", { quantity: 2 })).status,
  ).toBe(201);

  for (const [minimumStock, needsReorder] of [
    [2.001, true],
    [2, false],
    [3, true],
    [null, false],
  ]) {
    const response = await changeProduct(product.id, { minimumStock });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      product: { ...product, stock: 2, minimumStock, needsReorder },
    });
    expect((await getProduct(product.id)).body).toEqual(response.body);
  }
});

it("deletes a product without movements", async () => {
  const { id } = (await addProduct(flour)).body.product;
  const other = (await addProduct({ ...flour, sku: "ab-2" })).body.product;
  // Movements of another product do not matter.
  expect(
    (await recordMovement(other.id, "receipts", { quantity: 3 })).status,
  ).toBe(201);

  const response = await deleteProduct(id);

  expect(response.status).toBe(204);
  expect(response.text).toBe("");
  // The second deletion finds nothing.
  for (const later of [await getProduct(id), await deleteProduct(id)]) {
    expect(later.status).toBe(404);
    expect(later.body.error.code).toBe("NOT_FOUND");
  }
  expect((await listProducts()).body).toEqual({
    products: [{ ...other, stock: 3, needsReorder: false }],
  });
});

it("does not delete a product with movements", async () => {
  const { id } = (await addProduct(flour)).body.product;
  // The movements add up to 0, but the history must stay.
  for (const kind of ["receipts", "issues"] as const) {
    expect((await recordMovement(id, kind, { quantity: 2 })).status).toBe(201);
  }
  const product = (await getProduct(id)).body;
  expect(product.product.stock).toBe(0);
  const history = (await getHistory(id)).body;
  expect(history.movements).toHaveLength(2);

  const response = await deleteProduct(id);

  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: { code: "PRODUCT_HAS_MOVEMENTS", message: expect.any(String) },
  });
  expect((await getProduct(id)).body).toEqual(product);
  expect((await getHistory(id)).body).toEqual(history);
});

it("gives a new id to a product with the SKU of a deleted one", async () => {
  const { product } = (await addProduct(flour)).body;
  expect((await deleteProduct(product.id)).status).toBe(204);

  const response = await addProduct(flour);

  expect(response.status).toBe(201);
  expect(response.body.product.sku).toBe(product.sku);
  expect(response.body.product.id).not.toBe(product.id);
  expect((await getProduct(product.id)).status).toBe(404);
  expect((await listProducts()).body.products).toEqual([response.body.product]);
});

it("forbids a storekeeper to delete a product", async () => {
  const { product } = (await addProduct(flour)).body;
  const cookie = await logInStorekeeper();

  // The role is checked before the id.
  for (const id of [product.id, 999999]) {
    const response = await deleteProduct(id, cookie);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  }
  expect((await getProduct(product.id)).body).toEqual({ product });
});

it("requires a session to delete a product", async () => {
  const { product } = (await addProduct(flour)).body;

  const response = await deleteProduct(product.id, "");

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe("UNAUTHENTICATED");
  expect((await getProduct(product.id)).body).toEqual({ product });
});

it.each(["999999", "abc", "1.0", "-1", "%zz"])(
  "returns 404 for deleting a product with the id %j",
  async (id) => {
    const { product } = (await addProduct(flour)).body;
    expect(product.id).toBe(1);

    const response = await deleteProduct(id);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect((await getProduct(product.id)).body).toEqual({ product });
  },
);
