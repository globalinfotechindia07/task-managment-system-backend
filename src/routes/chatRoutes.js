const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const { 
  getMessages, 
  sendMessage, 
  sendMediaMessage,
  editMessage,
  markAsRead,
  createGroup,
  updateGroup,
  getUserGroups,
  getGroupMessages,
  getConversations,
  getUnreadCount
} = require('../controllers/chatController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');

// Configure Multer for file uploads
const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, 'uploads/');
  },
  filename(req, file, cb) {
    cb(null, `chat-${Date.now()}${path.extname(file.originalname)}`);
  }
});
const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

router.use(protect); // All chat routes require authentication

// Get all conversations (WhatsApp like sidebar) & unread count
router.get('/conversations', getConversations);
router.get('/unread-count', getUnreadCount);

// Chat group routes
router.post('/groups', upload.single('groupIcon'), createGroup); 
router.put('/groups/:groupId', upload.single('groupIcon'), updateGroup);
router.get('/groups', getUserGroups);
router.get('/group/:groupId', getGroupMessages);

// Direct & edited message routes
router.put('/message/:messageId', editMessage);
router.get('/:userId', getMessages);
router.post('/send', sendMessage);
router.post('/send-media', upload.single('media'), sendMediaMessage);
router.put('/read/:userId', markAsRead);

module.exports = router;
