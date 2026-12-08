const express = require('express');
const router = express.Router();
const {
  getPublicModules,
  getAllModulesForSuperAdmin,
  createModule,
  reorderModules,
  updateModule,
  deleteModule,
  resetDefaultModules,
  getCustomModulesQuote,
} = require('../controllers/platformModuleController');
const { protect } = require('../middleware/authMiddleware');

// Public catalog & pricing calculator
router.get('/public', getPublicModules);
router.post('/quote', getCustomModulesQuote);

// Protected Super Admin module builder routes
router.use(protect);

router.post('/reset-defaults', resetDefaultModules);
router.put('/reorder', reorderModules);

router.route('/')
  .get(getAllModulesForSuperAdmin)
  .post(createModule);

router.route('/:key')
  .put(updateModule)
  .delete(deleteModule);

module.exports = router;
