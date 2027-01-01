/**
 * /api/seller/products  (Module 4: Product Management)
 * Sellers manage their own listings; administrators manage every listing.
 */
const express = require('express');
const controller = require('../controllers/listingController');
const { validate } = require('../middleware/validate');
const { authenticateUser } = require('../middleware/authenticate');
const { requireRole } = require('../middleware/requireRole');
const schemas = require('../validators/listingSchemas');

const router = express.Router();
const productId = validate(schemas.productIdParamSchema, 'params');
const imageId = validate(schemas.imageParamSchema, 'params');

router.use(authenticateUser(), requireRole('seller', 'admin'));

router.get('/form-options', controller.formOptions);
router.get('/', validate(schemas.listListingsQuerySchema, 'query'), controller.list);
router.post('/', validate(schemas.listingSchema), controller.create);
router.get('/:id', productId, controller.get);
router.put('/:id', productId, validate(schemas.listingSchema), controller.update);
router.patch('/:id/inventory', productId, validate(schemas.inventorySchema), controller.updateInventory);
router.post('/:id/publish', productId, controller.publish);
router.post('/:id/unpublish', productId, controller.unpublish);
router.delete('/:id', productId, controller.remove);

// The request body is the image file itself (Content-Type: image/*), one file per request.
router.post('/:id/images', productId, express.raw({ type: 'image/*', limit: '4mb' }), controller.addImage);
router.delete('/:id/images/:imageId', imageId, controller.removeImage);
router.post('/:id/images/:imageId/main', imageId, controller.makeMainImage);

module.exports = router;
