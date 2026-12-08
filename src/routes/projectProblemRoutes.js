const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const {
  getProjectProblems,
  createProjectProblem,
  updateProjectProblem,
  updateProjectProblemStatus,
  addProjectProblemComment,
  deleteProjectProblem,
} = require('../controllers/projectProblemController');
const { protect } = require('../middleware/authMiddleware');

const uploadDir = path.join(__dirname, '../../uploads/project-problems');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, uploadDir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
    cb(null, `problem-${base}-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  const allowedExt = /\.(jpg|jpeg|png|gif|webp|bmp|svg|pdf|doc|docx|xls|xlsx|ppt|pptx|txt|md|csv|zip)$/i;
  if (!allowedExt.test(file.originalname || '')) {
    return cb(new Error('Only images and documentation files (PDF, DOC, XLS, PPT, TXT, MD, CSV, ZIP) are allowed'), false);
  }
  cb(null, true);
};

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter,
});

const router = express.Router();
router.use(protect);

router.get('/', getProjectProblems);
router.post('/', upload.array('attachments', 10), createProjectProblem);
router.put('/:id', upload.array('attachments', 10), updateProjectProblem);
router.patch('/:id/status', updateProjectProblemStatus);
router.post('/:id/comments', addProjectProblemComment);
router.delete('/:id', deleteProjectProblem);

module.exports = router;
