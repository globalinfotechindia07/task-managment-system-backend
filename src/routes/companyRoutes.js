const express = require('express');
const router = express.Router();
const {
  getCompanies,
  getCompany,
  registerOffice,
  publicOnboardOffice,
  getMyTransactions,
  getTransactionInvoice,
  updateCompany,
  updateSubscription,
  deleteCompany,
  getPlatformStats,
  purchaseExtraUsers,
  upgradeCompanyPlan,
  activateCustomPlan,
  createCheckoutOrder,
  getAllPlatformTransactions,
  getCompanyLetterhead,
  updateCompanyLetterhead,
  removeLetterheadFile,
  uploadCompanyLogo,
  removeCompanyLogo,
} = require('../controllers/companyController');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const upload = require('../middleware/uploadMiddleware');

// Public self-service company onboarding & subscription
router.post('/public-onboard', publicOnboardOffice);

router.use(protect);

// Company Logo Upload & Removal (Must be before /:id routes)
router.post(
  '/logo',
  authorizeRoles('Admin', 'CTO', 'Super Admin'),
  upload.single('companyLogo'),
  uploadCompanyLogo
);
router.delete(
  '/logo',
  authorizeRoles('Admin', 'CTO', 'Super Admin'),
  removeCompanyLogo
);

// Company Letterhead & Document Branding (Must be before /:id routes)
router.get('/letterhead', getCompanyLetterhead);
router.put(
  '/letterhead',
  authorizeRoles('Admin', 'CTO', 'Super Admin'),
  upload.fields([
    { name: 'letterhead', maxCount: 1 },
    { name: 'signature', maxCount: 1 },
    { name: 'seal', maxCount: 1 },
  ]),
  updateCompanyLetterhead
);
router.delete(
  '/letterhead/file/:type',
  authorizeRoles('Admin', 'CTO', 'Super Admin'),
  removeLetterheadFile
);

// Company Admin billing & transaction history
router.get('/my-transactions', authorizeRoles('Admin', 'CTO'), getMyTransactions);
router.get('/transactions/:id/invoice', authorizeRoles('Admin', 'CTO', 'Super Admin'), getTransactionInvoice);
router.post('/create-checkout-order', authorizeRoles('Admin', 'CTO'), createCheckoutOrder);
router.post('/purchase-extra-users', authorizeRoles('Admin', 'CTO'), purchaseExtraUsers);
router.post('/upgrade-plan', authorizeRoles('Admin', 'CTO'), upgradeCompanyPlan);
router.post('/activate-custom-plan', authorizeRoles('Admin', 'CTO'), activateCustomPlan);

// Super Admin platform statistics & global billing
router.get('/platform/stats', authorizeRoles('Super Admin'), getPlatformStats);
router.get('/platform/transactions', authorizeRoles('Super Admin'), getAllPlatformTransactions);

// Register a new office + admin
router.post('/register-office', authorizeRoles('Super Admin'), registerOffice);

// Company routes
router.route('/')
  .get(authorizeRoles('Super Admin'), getCompanies);

router.route('/:id')
  .get(authorizeRoles('Super Admin', 'Admin'), getCompany)
  .put(authorizeRoles('Super Admin', 'Admin'), updateCompany)
  .delete(authorizeRoles('Super Admin'), deleteCompany);

// Subscription management
router.put('/:id/subscription', authorizeRoles('Super Admin'), updateSubscription);

module.exports = router;
