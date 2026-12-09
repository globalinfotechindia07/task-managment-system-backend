const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Ensure uploads directory exists
const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Ensure project-logos directory exists
const projectLogosDir = path.join(uploadDir, 'project-logos');
if (!fs.existsSync(projectLogosDir)) {
  fs.mkdirSync(projectLogosDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    if (file.fieldname === 'logo') {
      cb(null, projectLogosDir);
    } else {
      cb(null, uploadDir);
    }
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  // Allow PDF or image files for company/offer letterheads
  if (file.fieldname === 'letterheadImage' || file.fieldname === 'letterhead') {
    if (!file.originalname.match(/\.(jpg|jpeg|png|gif|webp|pdf)$/i)) {
      return cb(new Error('Only image (JPG, PNG, WEBP) or PDF files are allowed for letterhead!'), false);
    }
    return cb(null, true);
  }

  // Accept images only for other upload fields
  if (!file.originalname.match(/\.(jpg|jpeg|png|gif|webp)$/i)) {
    return cb(new Error('Only image files are allowed!'), false);
  }
  cb(null, true);
};

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: fileFilter
});

module.exports = upload;
