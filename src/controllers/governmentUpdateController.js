const GovernmentUpdate = require('../models/GovernmentUpdate');
const Company = require('../models/Company');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { sendRealTimeNotification } = require('../utils/socketService');
const { logAudit } = require('../utils/auditLogger');

const GOV_MODULES = [
  {
    key: 'payroll',
    label: 'Payroll & Statutory (PF / ESIC / PT / TDS)',
    path: '/admin/payroll-settings',
    description: 'Provident Fund, ESIC, Professional Tax, TDS, bonus & salary wage ceiling rules.',
  },
  {
    key: 'attendance',
    label: 'Attendance, Shift & Leave Policy',
    path: '/admin/attendance-settings',
    description: 'Labour codes, working hours, overtime limits, statutory holidays & leave rules.',
  },
  {
    key: 'billing',
    label: 'Finance, GST & Billing',
    path: '/accountant/billing',
    description: 'GST rates, e-invoicing, HSN/SAC updates, TDS billing & tax compliance.',
  },
  {
    key: 'documents',
    label: 'Employee KYC & Documents',
    path: '/admin/documents',
    description: 'Aadhaar/PAN verification, DPDP privacy norms & statutory employee records.',
  },
  {
    key: 'agreements',
    label: 'E-Agreements & Contracts',
    path: '/admin/e-agreements',
    description: 'Employment contract clauses, Stamp Act e-signing & NDA legal mandates.',
  },
  {
    key: 'users',
    label: 'HR, Offer Letters & Staff Directory',
    path: '/admin/users',
    description: 'Hiring mandates, POSH training compliance, gratuity & onboarding regulations.',
  },
  {
    key: 'tasks',
    label: 'Projects, Tasks & Work Compliance',
    path: '/admin/tasks',
    description: 'Project deliverables, SLA audits & statutory work logging requirements.',
  },
  {
    key: 'crm',
    label: 'CRM & Customer Data Privacy',
    path: '/admin/crm',
    description: 'DPDP customer consent, DND rules & commercial outreach guidelines.',
  },
  {
    key: 'general',
    label: 'General Corporate Governance',
    path: '/government-updates',
    description: 'MCA filings, Shop & Establishment renewals & overall corporate office circulars.',
  },
];

const MODULE_MAP = GOV_MODULES.reduce((acc, m) => {
  acc[m.key] = m;
  return acc;
}, {});

const notifyCompaniesAboutGovtUpdate = async (updateDoc) => {
  try {
    const companyFilter = { status: { $ne: 'Suspended' } };
    if (updateDoc.targetScope === 'specific' && Array.isArray(updateDoc.targetCompanies) && updateDoc.targetCompanies.length > 0) {
      companyFilter._id = { $in: updateDoc.targetCompanies };
    }

    const companies = await Company.find(companyFilter).select('_id').lean();
    const companyIds = companies.map((c) => c._id);
    if (companyIds.length === 0) return;

    // Notify key office decision makers & relevant roles across targeted companies
    const recipients = await User.find({
      company: { $in: companyIds },
      status: { $ne: 'Inactive' },
      role: { $in: ['Admin', 'CTO', 'HR Manager', 'HR', 'Accountant', 'Team Head'] },
    })
      .select('_id company')
      .lean();

    if (recipients.length === 0) return;

    const notifTitle = `Govt Rule [${updateDoc.moduleLabel}]: ${updateDoc.title}`;
    const notifMessage = `${updateDoc.authority ? `${updateDoc.authority} • ` : ''}${updateDoc.summary.slice(0, 140)}${
      updateDoc.summary.length > 140 ? '...' : ''
    }`;

    const notifDocs = recipients.map((u) => ({
      user: u._id,
      company: u.company,
      title: notifTitle,
      message: notifMessage,
      type: 'system',
      link: '/government-updates',
      isRead: false,
    }));

    const inserted = await Notification.insertMany(notifDocs);
    inserted.forEach((n) => {
      sendRealTimeNotification(n.user, n);
    });
  } catch (err) {
    console.warn('Government update notification warning:', err.message);
  }
};

// @desc    Get supported corporate compliance modules catalog
// @route   GET /api/government-updates/modules
// @access  Private
const getGovernmentModules = (req, res) => {
  res.json({ success: true, modules: GOV_MODULES });
};

// @desc    Super Admin publishes a new Government Rule / Compliance update for a module
// @route   POST /api/government-updates
// @access  Private (Super Admin ONLY)
const createGovernmentUpdate = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can publish government rule updates.' });
    }

    const {
      title,
      moduleKey,
      ruleNumber = '',
      authority = '',
      priority = 'Important',
      summary,
      actionRequired = '',
      effectiveDate = null,
      complianceDeadline = null,
      referenceUrl = '',
      targetScope = 'all',
      targetCompanies = [],
      notifyCompanies = true,
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ message: 'Update title is required.' });
    }
    if (!moduleKey || !MODULE_MAP[moduleKey]) {
      return res.status(400).json({ message: 'Please select a valid target module.' });
    }
    if (!summary || !summary.trim()) {
      return res.status(400).json({ message: 'Government rule summary is required.' });
    }

    if (targetScope === 'specific' && (!Array.isArray(targetCompanies) || targetCompanies.length === 0)) {
      return res.status(400).json({ message: 'Please select at least one company or choose All Companies.' });
    }

    const doc = await GovernmentUpdate.create({
      title: title.trim(),
      moduleKey,
      moduleLabel: MODULE_MAP[moduleKey].label,
      ruleNumber: String(ruleNumber || '').trim(),
      authority: String(authority || '').trim() || 'Government Regulatory Authority',
      priority,
      summary: summary.trim(),
      actionRequired: String(actionRequired || '').trim(),
      effectiveDate: effectiveDate ? new Date(effectiveDate) : null,
      complianceDeadline: complianceDeadline ? new Date(complianceDeadline) : null,
      referenceUrl: String(referenceUrl || '').trim(),
      targetScope,
      targetCompanies: targetScope === 'specific' ? targetCompanies : [],
      isActive: true,
      createdBy: req.user._id,
      createdByName: req.user.name || 'Super Admin',
    });

    if (notifyCompanies !== false) {
      notifyCompaniesAboutGovtUpdate(doc);
    }

    await logAudit({
      req,
      action: 'GOVERNMENT_UPDATE_PUBLISHED',
      category: 'COMPLIANCE',
      status: 'SUCCESS',
      details: {
        updateId: doc._id,
        title: doc.title,
        moduleKey: doc.moduleKey,
        priority: doc.priority,
        targetScope: doc.targetScope,
      },
    });

    res.status(201).json({
      success: true,
      message: `Government rule update published for ${doc.moduleLabel} and notified to companies.`,
      update: doc,
    });
  } catch (error) {
    console.error('Error creating government update:', error);
    res.status(500).json({ message: 'Failed to publish government update', error: error.message });
  }
};

// @desc    Super Admin lists all Government Updates across modules
// @route   GET /api/government-updates/admin
// @access  Private (Super Admin ONLY)
const getSuperAdminGovernmentUpdates = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can manage government updates.' });
    }

    const { moduleKey = 'ALL', priority = 'ALL', status = 'ALL', search = '' } = req.query;
    const query = {};
    if (moduleKey !== 'ALL') query.moduleKey = moduleKey;
    if (priority !== 'ALL') query.priority = priority;
    if (status === 'active') query.isActive = true;
    if (status === 'archived') query.isActive = false;

    if (search && search.trim()) {
      const s = search.trim();
      query.$or = [
        { title: { $regex: s, $options: 'i' } },
        { ruleNumber: { $regex: s, $options: 'i' } },
        { authority: { $regex: s, $options: 'i' } },
        { summary: { $regex: s, $options: 'i' } },
        { moduleLabel: { $regex: s, $options: 'i' } },
      ];
    }

    const [updates, total, active, mandatory, companies] = await Promise.all([
      GovernmentUpdate.find(query)
        .populate('targetCompanies', 'name companyCode')
        .sort({ createdAt: -1 })
        .lean(),
      GovernmentUpdate.countDocuments({}),
      GovernmentUpdate.countDocuments({ isActive: true }),
      GovernmentUpdate.countDocuments({ isActive: true, priority: 'Mandatory / Urgent' }),
      Company.find({ status: { $ne: 'Suspended' } })
        .select('_id name companyCode')
        .sort({ name: 1 })
        .lean(),
    ]);

    const totalAcknowledgements = updates.reduce(
      (sum, u) => sum + (Array.isArray(u.acknowledgedBy) ? u.acknowledgedBy.length : 0),
      0
    );

    res.json({
      success: true,
      updates,
      stats: { total, active, mandatory, totalAcknowledgements },
      modules: GOV_MODULES,
      companies,
    });
  } catch (error) {
    console.error('Error fetching super admin government updates:', error);
    res.status(500).json({ message: 'Failed to load government updates', error: error.message });
  }
};

// @desc    Super Admin updates or toggles a Government Update
// @route   PUT /api/government-updates/:id
// @access  Private (Super Admin ONLY)
const updateGovernmentUpdate = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can edit government updates.' });
    }

    const doc = await GovernmentUpdate.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ message: 'Government update not found.' });
    }

    const {
      title,
      moduleKey,
      ruleNumber,
      authority,
      priority,
      summary,
      actionRequired,
      effectiveDate,
      complianceDeadline,
      referenceUrl,
      targetScope,
      targetCompanies,
      isActive,
      resendNotification,
    } = req.body;

    if (title !== undefined) doc.title = title.trim();
    if (moduleKey !== undefined && MODULE_MAP[moduleKey]) {
      doc.moduleKey = moduleKey;
      doc.moduleLabel = MODULE_MAP[moduleKey].label;
    }
    if (ruleNumber !== undefined) doc.ruleNumber = String(ruleNumber).trim();
    if (authority !== undefined) doc.authority = String(authority).trim();
    if (priority !== undefined) doc.priority = priority;
    if (summary !== undefined) doc.summary = summary.trim();
    if (actionRequired !== undefined) doc.actionRequired = String(actionRequired).trim();
    if (effectiveDate !== undefined) doc.effectiveDate = effectiveDate ? new Date(effectiveDate) : null;
    if (complianceDeadline !== undefined) {
      doc.complianceDeadline = complianceDeadline ? new Date(complianceDeadline) : null;
    }
    if (referenceUrl !== undefined) doc.referenceUrl = String(referenceUrl).trim();
    if (targetScope !== undefined) {
      doc.targetScope = targetScope;
      doc.targetCompanies = targetScope === 'specific' && Array.isArray(targetCompanies) ? targetCompanies : [];
    } else if (Array.isArray(targetCompanies) && doc.targetScope === 'specific') {
      doc.targetCompanies = targetCompanies;
    }
    if (isActive !== undefined) doc.isActive = Boolean(isActive);

    await doc.save();

    if (resendNotification && doc.isActive) {
      notifyCompaniesAboutGovtUpdate(doc);
    }

    res.json({
      success: true,
      message: 'Government rule update saved successfully.',
      update: doc,
    });
  } catch (error) {
    console.error('Error updating government rule:', error);
    res.status(500).json({ message: 'Failed to update government rule', error: error.message });
  }
};

// @desc    Super Admin deletes a Government Update
// @route   DELETE /api/government-updates/:id
// @access  Private (Super Admin ONLY)
const deleteGovernmentUpdate = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can delete government updates.' });
    }

    const doc = await GovernmentUpdate.findByIdAndDelete(req.params.id);
    if (!doc) {
      return res.status(404).json({ message: 'Government update not found.' });
    }

    res.json({ success: true, message: 'Government rule update deleted.' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete government update', error: error.message });
  }
};

// @desc    Get active Government Rule Updates relevant to the logged-in user's company (optionally filtered by moduleKey)
// @route   GET /api/government-updates
// @access  Private
const getCompanyGovernmentUpdates = async (req, res) => {
  try {
    const companyId = req.companyId || req.user?.company?._id || req.user?.company;
    const { moduleKey = 'ALL', priority = 'ALL', search = '' } = req.query;

    const query = { isActive: true };

    if (req.user.role !== 'Super Admin') {
      if (companyId) {
        query.$or = [{ targetScope: 'all' }, { targetScope: 'specific', targetCompanies: companyId }];
      } else {
        query.targetScope = 'all';
      }
    }

    if (moduleKey && moduleKey !== 'ALL') {
      query.moduleKey = moduleKey;
    }

    if (priority && priority !== 'ALL') {
      query.priority = priority;
    }

    if (search && search.trim()) {
      const s = search.trim();
      const searchOr = [
        { title: { $regex: s, $options: 'i' } },
        { ruleNumber: { $regex: s, $options: 'i' } },
        { authority: { $regex: s, $options: 'i' } },
        { summary: { $regex: s, $options: 'i' } },
        { moduleLabel: { $regex: s, $options: 'i' } },
      ];
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: searchOr }];
        delete query.$or;
      } else {
        query.$or = searchOr;
      }
    }

    const rawUpdates = await GovernmentUpdate.find(query)
      .sort({ priority: -1, createdAt: -1 })
      .lean();

    const userIdStr = String(req.user._id);
    const companyIdStr = companyId ? String(companyId) : '';

    const updates = rawUpdates.map((u) => {
      const acks = u.acknowledgedBy || [];
      const isCompanyAcknowledged = companyIdStr
        ? acks.some((a) => String(a.company || '') === companyIdStr)
        : false;
      const isUserAcknowledged = acks.some((a) => String(a.user || '') === userIdStr);
      return {
        ...u,
        modulePath: MODULE_MAP[u.moduleKey]?.path || '/government-updates',
        isCompanyAcknowledged,
        isUserAcknowledged,
        acknowledgedBy: undefined,
        acknowledgedCount: acks.length,
      };
    });

    const unacknowledgedCount = updates.filter((u) => !u.isCompanyAcknowledged).length;

    res.json({
      success: true,
      updates,
      unacknowledgedCount,
      modules: GOV_MODULES,
    });
  } catch (error) {
    console.error('Error fetching company government updates:', error);
    res.status(500).json({ message: 'Failed to fetch government updates', error: error.message });
  }
};

// @desc    Acknowledge a Government Rule Update for company
// @route   POST /api/government-updates/:id/acknowledge
// @access  Private
const acknowledgeGovernmentUpdate = async (req, res) => {
  try {
    const doc = await GovernmentUpdate.findById(req.params.id);
    if (!doc) {
      return res.status(404).json({ message: 'Government update not found.' });
    }

    const companyId = req.companyId || req.user?.company?._id || req.user?.company || null;
    const companyName = req.user?.company?.name || '';
    const userIdStr = String(req.user._id);
    const companyIdStr = companyId ? String(companyId) : '';

    const alreadyAcked = (doc.acknowledgedBy || []).some((a) => {
      if (companyIdStr) return String(a.company || '') === companyIdStr;
      return String(a.user || '') === userIdStr;
    });

    if (!alreadyAcked) {
      doc.acknowledgedBy.push({
        company: companyId,
        companyName,
        user: req.user._id,
        userName: req.user.name,
        acknowledgedAt: new Date(),
      });
      await doc.save();
    }

    res.json({
      success: true,
      message: 'Government rule marked as acknowledged for your office.',
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to acknowledge government update', error: error.message });
  }
};

module.exports = {
  getGovernmentModules,
  createGovernmentUpdate,
  getSuperAdminGovernmentUpdates,
  updateGovernmentUpdate,
  deleteGovernmentUpdate,
  getCompanyGovernmentUpdates,
  acknowledgeGovernmentUpdate,
};

