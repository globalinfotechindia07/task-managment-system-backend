const express = require('express');
const router = express.Router();
const {
  getAvailableAccessCatalog,
  createPermissionRequest,
  getMyPermissionRequests,
  getAllPermissionRequests,
  reviewPermissionRequest,
} = require('../controllers/permissionRequestController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);

router.get('/catalog', getAvailableAccessCatalog);
router.get('/my', getMyPermissionRequests);

router.route('/')
  .get(getAllPermissionRequests)
  .post(createPermissionRequest);

router.put('/:id/review', reviewPermissionRequest);

module.exports = router;

