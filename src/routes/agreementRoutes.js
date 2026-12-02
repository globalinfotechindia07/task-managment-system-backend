const express = require('express');
const router = express.Router();
const {
  getAgreementEmployees,
  uploadAgreementLetterhead,
  getAgreements,
  getMyAgreements,
  getAgreementById,
  createAgreement,
  updateAgreement,
  deleteAgreement,
  signAgreementByEmployee,
  raiseAgreementObjection,
  renderAgreementPrintableView,
} = require('../controllers/agreementController');
const { protect } = require('../middleware/authMiddleware');
const upload = require('../middleware/uploadMiddleware');

// Public printable A4 document view
router.get('/:id/view', renderAgreementPrintableView);

router.use(protect);

// Admin helpers & letterhead upload
router.get('/employees', getAgreementEmployees);
router.post('/upload-letterhead', upload.single('letterhead'), uploadAgreementLetterhead);

// Employee-only agreements list
router.get('/my', getMyAgreements);

// CRUD (Admin creates/edits; Employees strictly blocked from editing)
router.route('/')
  .get(getAgreements)
  .post(createAgreement);

router.route('/:id')
  .get(getAgreementById)
  .put(updateAgreement)
  .delete(deleteAgreement);

// Employee one-time sign & objection submission
router.post('/:id/sign', signAgreementByEmployee);
router.post('/:id/objection', raiseAgreementObjection);

module.exports = router;
