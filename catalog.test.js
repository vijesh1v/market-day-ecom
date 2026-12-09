import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hydrateCatalog, categoryAction, productCatalogDetails } from './catalog.js';

const fails = (fn, status, pattern) => assert.throws(fn, error => error.status === status && pattern.test(error.message));

test('loads legacy categories and products without changing products or re-creating deleted categories', () => {
  const legacy = {
    products: [{ id: 'rice', category: 'Pantry', icon: '🍚', price: 78 }, { id: 'tea', category: 'Drinks', price: 120 }],
    orders: [{ id: 'a', items: [{ id: 'rice', price: 70 }] }]
  };
  const prior = structuredClone(legacy);
  hydrateCatalog(legacy);
  assert.deepEqual(legacy.categories.map(c => c.name), ['Produce', 'Dairy & eggs', 'Pantry', 'Bakery', 'Drinks']);
  assert.deepEqual(legacy.products, prior.products.map(p => ({ ...p, attributes: {} })));
  assert.deepEqual(legacy.orders, prior.orders);
  assert.equal(hydrateCatalog(prior).categories[4].id, legacy.categories[4].id);
  const bakery = legacy.categories.find(c => c.name === 'Bakery');
  categoryAction(legacy, { action: 'remove', id: bakery.id });
  hydrateCatalog(legacy);
  assert.equal(legacy.categories.some(c => c.id === bakery.id), false);
});

test('renames categories without orphaning hidden products and requires moving them before deleting', () => {
  const state = hydrateCatalog({ products: [] });
  const added = categoryAction(state, { action: 'create', name: '  Household ' });
  assert.equal(added.name, 'Household');
  fails(() => categoryAction(state, { action: 'create', name: 'household' }), 409, /already exists/);
  fails(() => categoryAction(state, { action: 'create', name: 'All' }), 400, /storefront filter/);
  const product = { hidden: true, ...productCatalogDetails(state, { category: added.name }) };
  state.products.push(product);
  categoryAction(state, { action: 'update', id: added.id, name: 'Cleaning' });
  assert.equal(product.category, 'Cleaning');
  fails(() => categoryAction(state, { action: 'remove', id: added.id }), 409, /hidden ones/);
  Object.assign(product, productCatalogDetails(state, { category: 'Pantry' }, product));
  assert.deepEqual(categoryAction(state, { action: 'remove', id: added.id }), { id: added.id, removed: true });
});

test('manages text and number fields while preserving, validating and removing values', () => {
  const state = hydrateCatalog({ products: [{ category: 'Pantry', icon: '🍚' }] });
  const [product] = state.products, pantry = state.categories.find(c => c.name === 'Pantry');
  categoryAction(state, { action: 'add-field', id: pantry.id, label: 'Brand', type: 'text' });
  categoryAction(state, { action: 'add-field', id: pantry.id, label: 'Net weight', type: 'number' });
  const [brand, weight] = pantry.fields;
  fails(() => categoryAction(state, { action: 'add-field', id: pantry.id, label: 'brand', type: 'text' }), 409, /already exists/);
  const detail = attrs => productCatalogDetails(state, { category: 'Pantry', attributes: attrs }, product);
  fails(() => detail({ [weight.id]: true }), 400, /valid number/);
  fails(() => detail({ 'another-field': 'abc' }), 400, /submitted fields/);
  Object.assign(product, detail({ [brand.id]: '  Farm Co ', [weight.id]: ' 1.50 ' }));
  assert.deepEqual(product.attributes, { [brand.id]: 'Farm Co', [weight.id]: 1.5 });
  assert.equal(product.icon, '🍚');
  assert.deepEqual(detail(undefined).attributes, product.attributes);
  fails(() => categoryAction(state, { action: 'update-field', id: pantry.id, fieldId: weight.id, label: 'Weight', type: 'text' }), 409, /Clear this field/);
  categoryAction(state, { action: 'update-field', id: pantry.id, fieldId: brand.id, label: 'Maker', type: 'text' });
  assert.equal(product.attributes[brand.id], 'Farm Co');
  categoryAction(state, { action: 'remove-field', id: pantry.id, fieldId: weight.id });
  assert.deepEqual(product.attributes, { [brand.id]: 'Farm Co' });
  assert.deepEqual(productCatalogDetails(state, { category: 'Produce' }, product).attributes, {});
});
