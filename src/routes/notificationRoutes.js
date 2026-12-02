const express = require('express');
const router = express.Router();
const { getNotifications, markAsRead, markAllAsRead, markModuleAsRead } = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');

router.route('/')
  .get(protect, getNotifications);

router.route('/read-all')
  .put(protect, markAllAsRead);

router.route('/mark-module-read')
  .put(protect, markModuleAsRead);

router.route('/:id/read')
  .put(protect, markAsRead);

module.exports = router;
