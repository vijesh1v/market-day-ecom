import { icons, defaultIcon } from './public/category-icons.js';
import { createHash, randomUUID } from 'node:crypto';

const defaults = new Map([
  ['Produce', '🥕'],
  ['Dairy & eggs', '🥛'],
  ['Pantry', '🛒'],
  ['Bakery', '🥯']
]);
const fieldTypes = new Set(['text', 'number']);

function invalid(status, message) {
  throw Object.assign(new Error(message), { status });
}
function label(value, max, noun) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\u0000-\u001f\u007f]/u.test(value.trim())) {
    invalid(400, `Enter a ${noun} of 1 to ${max} characters.`);
  }
  return value.trim();
}
const normalize = value => value.normalize('NFC').toLowerCase();
const legacyId = name => 'legacy-' + createHash('sha256').update(name).digest('hex').slice(0, 24);
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);

export function hydrateCatalog(state) {
  // Build defaults only for legacy data; otherwise deleted categories would return after a restart.
  if (!Array.isArray(state.categories)) {
    const names = new Set([...defaults.keys(), ...state.products.map(p => p.category)]);
    state.categories = [...names].filter(name => typeof name === 'string' && name.trim())
      .map(name => ({ id: legacyId(name), name, fields: [] }));
  }
  for (const c of state.categories) c.icon ??= defaultIcon(c.name);
  for (const product of state.products) {
    if (!isRecord(product.attributes)) product.attributes = {};
  }
  return state;
}

export function categoryAction(state, body) {
  if (!isRecord(body)) invalid(400, 'Enter a category action.');
  const { action } = body;
  if (!['create', 'update', 'remove', 'add-field', 'update-field', 'remove-field', 'set-icon'].includes(action)) {
    invalid(400, 'Invalid category action.');
  }
  const category = state.categories.find(c => c.id === body.id);
  if (action !== 'create' && !category) invalid(404, 'Category not found.');
  if (action === 'set-icon') {
    if (!icons.some(([value]) => value === body.icon)) invalid(400, 'Choose a category icon from the list.');
    category.icon = body.icon;
    return category;
  }
  if (action === 'create' || action === 'update') {
    const name = label(body.name, 60, 'category name');
    if (normalize(name) === 'all') invalid(400, 'Choose a name other than All, which is used by the storefront filter.');
    if (state.categories.some(c => (action === 'create' || c !== category) && normalize(c.name) === normalize(name))) {
      invalid(409, 'A category with that name already exists.');
    }
    if (action === 'create') {
      const added = { id: randomUUID(), name, fields: [], icon: defaultIcon(name) };
      state.categories.push(added);
      return added;
    }
    for (const product of state.products) {
      if (product.category === category.name) product.category = name;
    }
    category.name = name;
    return category;
  }
  const products = state.products.filter(p => p.category === category.name);
  if (action === 'remove') {
    if (products.length) invalid(409, 'Move all products, including hidden ones, to another category before removing this category.');
    state.categories = state.categories.filter(c => c.id !== category.id);
    return { id: category.id, removed: true };
  }
  const field = category.fields.find(f => f.id === body.fieldId);
  if (action !== 'add-field' && !field) invalid(404, 'Category field not found.');
  if (action === 'remove-field') {
    category.fields = category.fields.filter(f => f !== field);
    for (const product of products) delete product.attributes[field.id];
    return category;
  }
  const fieldLabel = label(body.label, 50, 'field label');
  if (!fieldTypes.has(body.type)) invalid(400, 'Choose Text or Number for the field type.');
  if (category.fields.some(f => (action === 'add-field' || f !== field) && normalize(f.label) === normalize(fieldLabel))) {
    invalid(409, 'A field with that label already exists in this category.');
  }
  if (action === 'add-field') {
    if (category.fields.length >= 20) invalid(400, 'A category can have up to 20 custom fields.');
    category.fields.push({ id: randomUUID(), label: fieldLabel, type: body.type });
  } else {
    if (body.type !== field.type && products.some(p => Object.hasOwn(p.attributes, field.id))) {
      invalid(409, 'Clear this field from products before changing its type, or add a new field.');
    }
    Object.assign(field, { label: fieldLabel, type: body.type });
  }
  return category;
}

export function productCatalogDetails(state, body, existing) {
  const category = state.categories.find(c => c.name === body.category);
  if (!category) invalid(400, 'Select an existing category.');
  const sameCategory = existing?.category === category.name;
  const icon = (sameCategory && existing?.icon) || defaults.get(category.name) || '🛍️';
  if (body.attributes === undefined) {
    return { category: category.name, icon, attributes: sameCategory ? structuredClone(existing.attributes ?? {}) : {} };
  }
  if (!isRecord(body.attributes)) invalid(400, 'Enter valid product field values.');
  const attributes = {};
  for (const [id, value] of Object.entries(body.attributes)) {
    const field = category.fields.find(f => f.id === id);
    if (!field) invalid(400, 'This category does not have one of the submitted fields. Reload the product and try again.');
    if (value === null || (typeof value === 'string' && !value.trim())) continue;
    if (field.type === 'text') {
      attributes[id] = label(value, 200, field.label + ' value');
    } else {
      const number = typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()) ? Number(value) : value;
      if (!Number.isFinite(number)) invalid(400, `Enter a valid number for ${field.label}.`);
      attributes[id] = number;
    }
  }
  return { category: category.name, icon, attributes };
}
