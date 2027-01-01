/**
 * HTTP layer for Product Management (Module 4).
 */
const listingModel = require('../models/listingModel');
const listingService = require('../services/listingService');
const productModel = require('../models/productModel');
const { specTemplate } = require('../config/specTemplates');

/** GET /api/seller/products/form-options - categories with their specification fields, known brands and features */
async function formOptions(req, res) {
  const [categories, suggestions] = await Promise.all([productModel.categoriesWithCounts(), productModel.listingSuggestions()]);
  res.json({
    success: true,
    data: {
      categories: categories.map((c) => ({ slug: c.slug, name: c.name, specifications: specTemplate(c.slug) })),
      ...suggestions,
    },
  });
}

async function list(req, res) {
  const { status, search, page, pageSize } = req.validated.query;
  const { total, counts, products } = await listingModel.list({
    sellerId: req.user.role === 'admin' ? null : req.user.id,
    status,
    search,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  res.json({
    success: true,
    data: { products, counts, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } },
  });
}

const send = (res, product, message, status = 200) =>
  res.status(status).json({ success: true, ...(message && { message }), data: { product } });

const get = async (req, res) => send(res, await listingService.get(req.user, req.validated.params.id));
const create = async (req, res) =>
  send(res, await listingService.create(req.user, req.validated.body), 'Draft saved.', 201);
const update = async (req, res) =>
  send(res, await listingService.update(req.user, req.validated.params.id, req.validated.body), 'Product saved.');
const updateInventory = async (req, res) =>
  send(res, await listingService.updateInventory(req.user, req.validated.params.id, req.validated.body), 'Product updated.');
const publish = async (req, res) =>
  send(res, await listingService.publish(req.user, req.validated.params.id), 'Product published.');
const unpublish = async (req, res) =>
  send(res, await listingService.unpublish(req.user, req.validated.params.id), 'Product moved back to drafts.');

async function remove(req, res) {
  await listingService.remove(req.user, req.validated.params.id);
  res.json({ success: true, message: 'Product removed.' });
}

const addImage = async (req, res) =>
  send(res, await listingService.addImage(req.user, req.validated.params.id, req.body), 'Image added.', 201);
const removeImage = async (req, res) =>
  send(res, await listingService.removeImage(req.user, req.validated.params.id, req.validated.params.imageId), 'Image removed.');
const makeMainImage = async (req, res) =>
  send(res, await listingService.makeMainImage(req.user, req.validated.params.id, req.validated.params.imageId), 'Main image changed.');

async function createCategory(req, res) {
  res.status(201).json({ success: true, data: { category: await listingService.createCategory(req.validated.body) } });
}
async function updateCategory(req, res) {
  res.json({ success: true, data: { category: await listingService.updateCategory(req.validated.params.id, req.validated.body) } });
}
async function deleteCategory(req, res) {
  await listingService.deleteCategory(req.validated.params.id);
  res.json({ success: true, message: 'Category deleted.' });
}

module.exports = {
  formOptions, list, get, create, update, updateInventory, publish, unpublish, remove,
  addImage, removeImage, makeMainImage, createCategory, updateCategory, deleteCategory,
};
