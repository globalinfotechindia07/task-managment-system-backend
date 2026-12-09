const express = require('express');
const router = express.Router();
const {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  getUserPermissionsHandler,
  updateUserPermissionsHandler,
  getUserDetails,
  assignStaffAsset,
  updateStaffAsset,
  deleteStaffAsset,
  deactivateUserWithClearance,
} = require('../controllers/userController');
const { protect, authorizePermission } = require('../middleware/authMiddleware');
const upload = require('../middleware/uploadMiddleware');

router.use(protect);

router.route('/')
  .get(authorizePermission('users', 'view'), getUsers)
  .post(authorizePermission('users', 'create'), upload.single('profilePicture'), createUser);

router.get('/:id/details', authorizePermission('users', 'view'), getUserDetails);
router.post('/:id/deactivate', authorizePermission('users', 'edit'), deactivateUserWithClearance);

router.post('/:id/assets', authorizePermission('users', 'edit'), assignStaffAsset);
router.put('/:id/assets/:assetId', authorizePermission('users', 'edit'), updateStaffAsset);
router.delete('/:id/assets/:assetId', authorizePermission('users', 'edit'), deleteStaffAsset);

router.route('/:id/permissions')
  .get(authorizePermission('users', 'view'), getUserPermissionsHandler)
  .put(authorizePermission('users', 'edit'), updateUserPermissionsHandler);

router.route('/:id')
  .put(authorizePermission('users', 'edit'), upload.single('profilePicture'), updateUser)
  .delete(authorizePermission('users', 'delete'), deleteUser);

module.exports = router;
