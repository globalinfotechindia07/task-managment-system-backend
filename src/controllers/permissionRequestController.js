const PermissionRequest = require('../models/PermissionRequest');
const User = require('../models/User');
const Company = require('../models/Company');
const { ALL_SUBMENUS, getUserPermissions } = require('../utils/roleDefaults');
const { logAudit } = require('../utils/auditLogger');
const { sendRealTimeNotification } = require('../utils/socketService');

// Maps submenus to corresponding backend module CRUD grants when Super Admin approves access
const SUBMENU_MODULE_GRANTS = {
  work_projects: { projects: { view: true, create: false, edit: false, delete: false } },
  work_sprints: {
    sprints: { view: true, create: false, edit: false, delete: false },
    projects: { view: true, create: false, edit: false, delete: false },
  },
  work_tasks: { tasks: { view: true, create: true, edit: true, delete: false } },
  work_task_reports: { reports: { view: true, create: true, edit: false, delete: false } },
  work_reports_center: { reports: { view: true, create: false, edit: false, delete: false } },
  work_performance: { performance: { view: true, create: false, edit: false, delete: false } },
  self_punch: { attendance: { view: true, create: true, edit: false, delete: false } },
  self_attendance: { attendance: { view: true, create: false, edit: false, delete: false } },
  self_leaves: { attendance: { view: true, create: true, edit: false, delete: false } },
  self_documents: { documents: { view: true, create: true, edit: false, delete: false } },
  self_agreements: { agreements: { view: true, create: false, edit: false, delete: false } },
  collab_chat: { chat: { view: true, create: true, edit: false, delete: false } },
  collab_meeting: { chat: { view: true, create: true, edit: false, delete: false } },
  hr_announcements: { announcements: { view: true, create: false, edit: false, delete: false } },
  crm_overview: { crm: { view: true, create: false, edit: false, delete: false } },
  crm_leads: { crm: { view: true, create: true, edit: true, delete: false } },
  crm_deals: { crm: { view: true, create: true, edit: true, delete: false } },
  crm_customers: { crm: { view: true, create: true, edit: true, delete: false } },
};

const TICKET_SOLVER_EXCLUDED_SUBMENUS = new Set([
  'support_company',
  'support_software',
  'ticket_solver_dashboard',
  'self_profile',
]);

// @desc    Get requestable task/module catalog for Ticket Solver
// @route   GET /api/permission-requests/catalog
// @access  Private
const getAvailableAccessCatalog = async (req, res) => {
  try {
    const requestable = ALL_SUBMENUS.filter(
      (item) => !TICKET_SOLVER_EXCLUDED_SUBMENUS.has(item.id)
    ).map((item) => ({
      id: item.id,
      name: item.name,
      path: item.path,
      category: item.category,
      description: item.description,
    }));

    res.json({
      success: true,
      catalog: requestable,
      submenusMap: ALL_SUBMENUS.reduce((acc, s) => {
        acc[s.id] = s;
        return acc;
      }, {}),
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load access catalog', error: error.message });
  }
};

// @desc    Ticket Solver raises a request to Super Admin for additional task/module access
// @route   POST /api/permission-requests
// @access  Private (Ticket Solver or non-Admin users)
const createPermissionRequest = async (req, res) => {
  try {
    if (req.user.role === 'Super Admin') {
      return res.status(400).json({ message: 'Super Admin already has full platform access.' });
    }

    const { requestedSubmenus, reason } = req.body;

    if (!Array.isArray(requestedSubmenus) || requestedSubmenus.length === 0) {
      return res.status(400).json({ message: 'Please select at least one task or module to request.' });
    }

    if (!reason || !reason.trim()) {
      return res.status(400).json({ message: 'Please explain why you need access to these modules.' });
    }

    const validIds = new Set(ALL_SUBMENUS.map((s) => s.id));
    const filteredIds = [...new Set(requestedSubmenus.filter((id) => validIds.has(id)))];
    if (filteredIds.length === 0) {
      return res.status(400).json({ message: 'Selected module identifiers are invalid.' });
    }

    const companyId = req.companyId || req.user.company?._id || req.user.company;
    if (!companyId) {
      return res.status(400).json({ message: 'User must belong to a company to submit permission requests.' });
    }

    const companyDoc = await Company.findById(companyId).select('name').lean();

    const doc = await PermissionRequest.create({
      user: req.user._id,
      userName: req.user.name,
      userEmail: req.user.email,
      userRole: req.user.role,
      company: companyId,
      companyName: companyDoc?.name || req.user.company?.name || 'Company Workspace',
      requestedSubmenus: filteredIds,
      reason: reason.trim(),
      status: 'Pending',
    });

    // Notify all Super Admins
    const superAdmins = await User.find({ role: 'Super Admin' }).select('_id').lean();
    const namesPreview = filteredIds
      .slice(0, 3)
      .map((id) => ALL_SUBMENUS.find((s) => s.id === id)?.name || id)
      .join(', ');

    superAdmins.forEach((sa) => {
      sendRealTimeNotification(sa._id, {
        title: 'New Task Access Permission Request',
        message: `${req.user.name} (${doc.companyName}) requested access to: ${namesPreview}${
          filteredIds.length > 3 ? ` +${filteredIds.length - 3} more` : ''
        }`,
        type: 'system',
        link: '/super-admin/permission-requests',
      });
    });

    await logAudit({
      req,
      action: 'PERMISSION_REQUEST_CREATED',
      category: 'AUTH',
      status: 'SUCCESS',
      details: {
        requestId: doc._id,
        requestedSubmenus: filteredIds,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Access request submitted to Super Admin for approval.',
      request: doc,
    });
  } catch (error) {
    console.error('Error creating permission request:', error);
    res.status(500).json({ message: 'Failed to submit permission request', error: error.message });
  }
};

// @desc    Get logged-in user's permission request history & effective access
// @route   GET /api/permission-requests/my
// @access  Private
const getMyPermissionRequests = async (req, res) => {
  try {
    const requests = await PermissionRequest.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      requests,
      effectivePermissions: req.user.permissions || {},
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch permission requests', error: error.message });
  }
};

// @desc    Super Admin lists all Ticket Solver permission requests across companies
// @route   GET /api/permission-requests
// @access  Private (Super Admin ONLY)
const getAllPermissionRequests = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can review permission requests.' });
    }

    const { status = 'ALL', search = '' } = req.query;
    const query = {};
    if (status && status !== 'ALL') {
      query.status = status;
    }
    if (search && search.trim()) {
      const s = search.trim();
      query.$or = [
        { userName: { $regex: s, $options: 'i' } },
        { userEmail: { $regex: s, $options: 'i' } },
        { companyName: { $regex: s, $options: 'i' } },
        { reason: { $regex: s, $options: 'i' } },
      ];
    }

    const [requests, total, pending, approved, rejected] = await Promise.all([
      PermissionRequest.find(query)
        .populate('user', 'name email role designation status customPermissions')
        .populate('company', 'name companyCode')
        .populate('reviewedBy', 'name email')
        .sort({ createdAt: -1 })
        .lean(),
      PermissionRequest.countDocuments({}),
      PermissionRequest.countDocuments({ status: 'Pending' }),
      PermissionRequest.countDocuments({ status: 'Approved' }),
      PermissionRequest.countDocuments({ status: 'Rejected' }),
    ]);

    res.json({
      success: true,
      requests,
      stats: { total, pending, approved, rejected },
      submenusMap: ALL_SUBMENUS.reduce((acc, s) => {
        acc[s.id] = s;
        return acc;
      }, {}),
    });
  } catch (error) {
    console.error('Error fetching permission requests:', error);
    res.status(500).json({ message: 'Failed to load permission requests', error: error.message });
  }
};

// @desc    Super Admin approves or rejects a permission request and updates user permissions
// @route   PUT /api/permission-requests/:id/review
// @access  Private (Super Admin ONLY)
const reviewPermissionRequest = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can approve or reject permission requests.' });
    }

    const { status, approvedSubmenus, reviewNote = '' } = req.body;
    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ message: 'Status must be Approved or Rejected.' });
    }

    const requestDoc = await PermissionRequest.findById(req.params.id);
    if (!requestDoc) {
      return res.status(404).json({ message: 'Permission request not found.' });
    }

    const targetUser = await User.findById(requestDoc.user);
    if (!targetUser) {
      return res.status(404).json({ message: 'Requesting user account no longer exists.' });
    }

    let finalApproved = [];
    if (status === 'Approved') {
      const validIds = new Set(ALL_SUBMENUS.map((s) => s.id));
      const candidates =
        Array.isArray(approvedSubmenus) && approvedSubmenus.length > 0
          ? approvedSubmenus
          : requestDoc.requestedSubmenus;
      finalApproved = [...new Set(candidates.filter((id) => validIds.has(id)))];

      const existingSubmenus = { ...(targetUser.customPermissions?.submenus || {}) };
      const existingModules = { ...(targetUser.customPermissions?.modules || {}) };

      // Always keep base ticket solver submenus enabled unless revoked explicitly
      existingSubmenus.support_company = true;
      existingSubmenus.support_software = true;
      existingSubmenus.ticket_solver_dashboard = true;
      existingSubmenus.self_profile = true;

      finalApproved.forEach((subId) => {
        existingSubmenus[subId] = true;
        const modGrants = SUBMENU_MODULE_GRANTS[subId];
        if (modGrants) {
          Object.entries(modGrants).forEach(([modName, actions]) => {
            existingModules[modName] = {
              ...(existingModules[modName] || {}),
              ...actions,
            };
          });
        }
      });

      targetUser.customPermissions = {
        ...(targetUser.customPermissions || {}),
        submenus: existingSubmenus,
        modules: existingModules,
      };
      targetUser.markModified('customPermissions');
      await targetUser.save();
    }

    requestDoc.status = status;
    requestDoc.approvedSubmenus = status === 'Approved' ? finalApproved : [];
    requestDoc.reviewNote = String(reviewNote || '').trim();
    requestDoc.reviewedBy = req.user._id;
    requestDoc.reviewedByName = req.user.name;
    requestDoc.reviewedAt = new Date();
    await requestDoc.save();

    const effectivePermissions = await getUserPermissions(targetUser);

    sendRealTimeNotification(targetUser._id, {
      title: `Task Access Request ${status}`,
      message:
        status === 'Approved'
          ? `Super Admin approved your request for ${finalApproved.length} module(s). Refresh or open sidebar to access.`
          : `Super Admin declined your extra access request.${requestDoc.reviewNote ? ` Note: ${requestDoc.reviewNote}` : ''}`,
      type: 'system',
      link: '/ticket-solver',
    });

    await logAudit({
      req,
      action: `PERMISSION_REQUEST_${status.toUpperCase()}`,
      category: 'AUTH',
      status: 'SUCCESS',
      details: {
        requestId: requestDoc._id,
        targetUser: targetUser.email,
        approvedSubmenus: finalApproved,
        reviewNote: requestDoc.reviewNote,
      },
    });

    res.json({
      success: true,
      message:
        status === 'Approved'
          ? `Approved ${finalApproved.length} module(s) for ${targetUser.name}.`
          : `Request rejected for ${targetUser.name}.`,
      request: requestDoc,
      effectivePermissions,
    });
  } catch (error) {
    console.error('Error reviewing permission request:', error);
    res.status(500).json({ message: 'Failed to process permission review', error: error.message });
  }
};

module.exports = {
  getAvailableAccessCatalog,
  createPermissionRequest,
  getMyPermissionRequests,
  getAllPermissionRequests,
  reviewPermissionRequest,
};

