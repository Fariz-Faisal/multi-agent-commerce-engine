/**
 * Product Management rules (Module 4).
 *   - sellers manage only their own listings, administrators manage all
 *   - new listings start as drafts and are validated before publishing
 *   - a published listing must stay valid when it is edited
 *   - a product without stock is never shown as available
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const listingModel = require('../models/listingModel');
const productModel = require('../models/productModel');
const { parseSpecifications } = require('../config/specTemplates');
const { publishIssues } = require('../validators/listingSchemas');
const { slugify } = require('../db/seeder');

const MAX_IMAGES = 6;
const IMAGE_DIR = path.join(env.UPLOAD_DIR, 'products');

/** The listing, if this user may manage it. Others get 404, so drafts are not revealed. */
async function getOwned(user, id) {
  const listing = await listingModel.findById(id);
  if (!listing || (user.role !== 'admin' && listing.sellerId !== user.id)) {
    throw AppError.notFound('Product not found.');
  }
  return listing;
}

async function withDetails(listing) {
  const images = await listingModel.images(listing.id);
  return { ...listing, images: images.map(({ id, url }) => ({ id, url })), publishIssues: publishIssues(listing) };
}

async function prepare(input) {
  if (!(await productModel.categoryExists(input.category))) {
    throw AppError.validation([{ field: 'category', message: 'This category does not exist.' }]);
  }
  const { specifications, issues } = parseSpecifications(input.category, input.specifications);
  if (issues.length) throw AppError.validation(issues);
  return { ...input, specifications, isAvailable: input.isAvailable && input.stockQuantity > 0 };
}

async function get(user, id) {
  return withDetails(await getOwned(user, id));
}

async function create(user, input) {
  const data = await prepare(input);
  // The random suffix lets two sellers list a product with the same name.
  const slug = `${slugify(data.name) || 'product'}-${crypto.randomBytes(4).toString('hex')}`;
  return withDetails(await listingModel.create(user.id, { ...data, slug }));
}

async function update(user, id, input) {
  const current = await getOwned(user, id);
  const data = await prepare(input);
  if (current.status === 'published') {
    const issues = publishIssues(data);
    if (issues.length) throw AppError.validation(issues);
  }
  return withDetails(await listingModel.update(id, data));
}

async function updateInventory(user, id, changes) {
  const current = await getOwned(user, id);
  const stockQuantity = changes.stockQuantity ?? current.stockQuantity;
  // Restocking a sold-out product makes it available again unless stated otherwise.
  const restocked = current.stockQuantity === 0 && stockQuantity > 0;
  const wanted = changes.isAvailable ?? (restocked || current.isAvailable);
  if (changes.isAvailable && stockQuantity === 0) {
    throw AppError.validation([{ field: 'isAvailable', message: 'Add stock before marking the product as available.' }]);
  }
  return withDetails(
    await listingModel.updateInventory(id, {
      price: changes.price ?? current.price,
      stockQuantity,
      isAvailable: wanted && stockQuantity > 0,
    })
  );
}

async function publish(user, id) {
  const listing = await getOwned(user, id);
  const issues = publishIssues(listing);
  if (issues.length) throw AppError.validation(issues);
  return withDetails(await listingModel.setStatus(id, 'published'));
}

async function unpublish(user, id) {
  await getOwned(user, id);
  return withDetails(await listingModel.setStatus(id, 'draft'));
}

async function remove(user, id) {
  await getOwned(user, id);
  await listingModel.setStatus(id, 'archived');
}

/** Image type from the file's first bytes; the Content-Type header is not trusted. */
function imageExtension(buffer) {
  if (buffer.length < 12) return null;
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

async function addImage(user, id, buffer) {
  await getOwned(user, id);
  const extension = Buffer.isBuffer(buffer) ? imageExtension(buffer) : null;
  if (!extension) throw AppError.validation([{ field: 'image', message: 'Upload a JPG, PNG or WebP image.' }]);

  const fileName = `${crypto.randomUUID()}.${extension}`;
  const filePath = path.join(IMAGE_DIR, fileName);
  await fs.mkdir(IMAGE_DIR, { recursive: true });
  await fs.writeFile(filePath, buffer);
  let added = false;
  try {
    added = await listingModel.addImage(id, fileName, MAX_IMAGES);
  } finally {
    if (!added) await fs.rm(filePath, { force: true });
  }
  if (!added) throw AppError.validation([{ field: 'image', message: `A product can have at most ${MAX_IMAGES} images.` }]);
  return get(user, id);
}

async function removeImage(user, id, imageId) {
  await getOwned(user, id);
  const fileName = await listingModel.removeImage(id, imageId);
  if (!fileName) throw AppError.notFound('Image not found.');
  await fs.rm(path.join(IMAGE_DIR, fileName), { force: true });
  return get(user, id);
}

async function makeMainImage(user, id, imageId) {
  await getOwned(user, id);
  if (!(await listingModel.makeMainImage(id, imageId))) throw AppError.notFound('Image not found.');
  return get(user, id);
}

// ---------------------------------------------------------------- categories
function duplicateCategory(error) {
  if (error.code === '23505') return AppError.conflict('A category with this name already exists.', 'CATEGORY_EXISTS');
  return error;
}

async function createCategory(input) {
  try {
    return await listingModel.createCategory({ ...input, slug: slugify(input.name) });
  } catch (error) {
    throw duplicateCategory(error);
  }
}

async function updateCategory(id, input) {
  let category;
  try {
    category = await listingModel.updateCategory(id, input);
  } catch (error) {
    throw duplicateCategory(error);
  }
  if (!category) throw AppError.notFound('Category not found.');
  return category;
}

async function deleteCategory(id) {
  try {
    if (!(await listingModel.deleteCategory(id))) throw AppError.notFound('Category not found.');
  } catch (error) {
    if (error.code === '23503') {
      throw AppError.conflict('This category still has products (removed listings are kept for records), so it cannot be deleted.', 'CATEGORY_IN_USE');
    }
    throw error;
  }
}

module.exports = {
  get, create, update, updateInventory, publish, unpublish, remove,
  addImage, removeImage, makeMainImage, createCategory, updateCategory, deleteCategory,
};
