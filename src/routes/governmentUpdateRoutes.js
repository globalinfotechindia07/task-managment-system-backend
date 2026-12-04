const express = require('express');
const router = express.Router();
const {
  getGovernmentModules,
  createGovernmentUpdate,
  getSuperAdminGovernmentUpdates,
  updateGovernmentUpdate,
  deleteGovernmentUpdate,
  getCompanyGovernmentUpdates,
  acknowledgeGovernmentUpdate,
} = require('../controllers/governmentUpdateController');
const { protect } = require('../middleware/authMiddleware');

router.use(protect);

router.get('/modules', getGovernmentModules);
router.get('/admin', getSuperAdminGovernmentUpdates);

router.route('/')
  .get(getCompanyGovernmentUpdates)
  .post(createGovernmentUpdate);

router.route('/:id')
  .put(updateGovernmentUpdate)
  .delete(deleteGovernmentUpdate);

router.post('/:id/acknowledge', acknowledgeGovernmentUpdate);

module.exports = router;

