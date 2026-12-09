const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const router = express.Router();
const {
  getProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
} = require('../controllers/projectController');
const { protect, authorizePermission } = require('../middleware/authMiddleware');

const uploadBaseDir = path.join(__dirname, '../../uploads');
const projectLogosDir = path.join(uploadBaseDir, 'project-logos');
const projectDocsDir = path.join(uploadBaseDir, 'project-docs');

[projectLogosDir, projectDocsDir].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

const storage = multer.diskStorage({
  destination(req, file, cb) {
    if (file.fieldname === 'logo') {
      cb(null, projectLogosDir);
    } else {
      cb(null, projectDocsDir);
    }
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
    cb(null, `${file.fieldname}-${base}-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (file.fieldname === 'logo') {
    if (!/\.(jpg|jpeg|png|gif|webp|svg)$/i.test(file.originalname || '')) {
      return cb(new Error('Project logo must be an image file'), false);
    }
    return cb(null, true);
  }
  const allowedExt = /\.(jpg|jpeg|png|gif|webp|svg|pdf|doc|docx|xls|xlsx|ppt|pptx|txt|md|csv|zip)$/i;
  if (!allowedExt.test(file.originalname || '')) {
    return cb(
      new Error('Allowed files: images, PDF, DOC, XLS, PPT, TXT, MD, CSV, or ZIP'),
      false
    );
  }
  return cb(null, true);
};

const projectUpload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter,
});

const projectFileFields = projectUpload.fields([
  { name: 'logo', maxCount: 1 },
  { name: 'flowchartImage', maxCount: 1 },
  { name: 'documents', maxCount: 15 },
]);

router.use(protect);

router
  .route('/')
  .get(getProjects)
  .post(authorizePermission('projects', 'create'), projectFileFields, createProject);

router
  .route('/:id')
  .get(getProjectById)
  .put(authorizePermission('projects', 'edit'), projectFileFields, updateProject)
  .delete(authorizePermission('projects', 'delete'), deleteProject);

module.exports = router;
