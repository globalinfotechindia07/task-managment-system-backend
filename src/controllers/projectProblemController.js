const ProjectProblem = require('../models/ProjectProblem');
const Project = require('../models/Project');
const Notification = require('../models/Notification');
const { sendRealTimeNotification } = require('../utils/socketService');

const parseJsonField = (val, fallback = []) => {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return fallback;
};

const normalizeLinks = (rawLinks) => {
  const arr = parseJsonField(rawLinks, []);
  return arr
    .map((item) => {
      if (typeof item === 'string') {
        const cleanUrl = item.trim();
        return cleanUrl ? { label: cleanUrl, url: cleanUrl } : null;
      }
      if (item && typeof item === 'object' && item.url && String(item.url).trim()) {
        return {
          label: (item.label || '').trim() || String(item.url).trim(),
          url: String(item.url).trim(),
        };
      }
      return null;
    })
    .filter(Boolean);
};

const mapUploadedAttachments = (files = [], userId) => {
  if (!Array.isArray(files) || files.length === 0) return [];
  return files.map((file) => {
    const isImage =
      (file.mimetype && file.mimetype.startsWith('image/')) ||
      /\.(jpg|jpeg|png|gif|webp|bmp|svg)$/i.test(file.originalname || '');
    return {
      fileName: file.originalname,
      fileUrl: `/uploads/project-problems/${file.filename}`,
      fileType: isImage ? 'image' : 'document',
      mimeType: file.mimetype || '',
      size: file.size || 0,
      uploadedBy: userId,
    };
  });
};

const notifyAssignedUsers = async ({ userIds, title, message, link, excludeUserId }) => {
  const uniqueIds = Array.from(
    new Set(
      (userIds || [])
        .map((id) => id?.toString())
        .filter((id) => id && id !== excludeUserId?.toString())
    )
  );

  for (const uid of uniqueIds) {
    try {
      const notif = await Notification.create({
        user: uid,
        title,
        message,
        link,
      });
      sendRealTimeNotification(uid, notif);
    } catch (err) {
      console.error('Failed to notify assigned user:', err.message);
    }
  }
};

// @desc    List project problems & feature requests
// @route   GET /api/project-problems
// @access  Private
const getProjectProblems = async (req, res) => {
  try {
    const companyId = req.companyId || req.user.company?._id || req.user.company;
    if (!companyId) {
      return res.json({ items: [], summary: { total: 0, bugs: 0, features: 0, open: 0, inProgress: 0, resolved: 0 } });
    }

    const filter = { company: companyId };
    if (req.query.projectId && req.query.projectId !== 'all') {
      filter.project = req.query.projectId;
    }
    if (req.query.type && req.query.type !== 'all') {
      filter.type = req.query.type;
    }
    if (req.query.status && req.query.status !== 'all') {
      filter.status = req.query.status;
    }
    if (req.query.priority && req.query.priority !== 'all') {
      filter.priority = req.query.priority;
    }
    if (req.query.assignedToMe === 'true') {
      filter.assignedTo = req.user._id;
    }
    if (req.query.search && req.query.search.trim()) {
      const q = req.query.search.trim();
      filter.$or = [
        { title: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
      ];
    }

    const items = await ProjectProblem.find(filter)
      .populate('project', 'name status')
      .populate('assignedTo', 'name email role designation profilePicture')
      .populate('reportedBy', 'name email role profilePicture')
      .populate('comments.user', 'name role profilePicture')
      .sort({ createdAt: -1 });

    const allForCompany = await ProjectProblem.find({ company: companyId }).select('type status');
    const summary = {
      total: allForCompany.length,
      bugs: allForCompany.filter((i) => i.type === 'Bug').length,
      features: allForCompany.filter((i) => i.type === 'New Functionality').length,
      open: allForCompany.filter((i) => i.status === 'Open').length,
      inProgress: allForCompany.filter((i) => i.status === 'In Progress' || i.status === 'In Review').length,
      resolved: allForCompany.filter((i) => i.status === 'Resolved' || i.status === 'Closed').length,
    };

    const defaultTypes = ['Bug', 'New Functionality', 'Improvement'];
    const customTypes = Array.from(
      new Set(
        allForCompany
          .map((i) => (i.type || '').trim())
          .filter((t) => t && !defaultTypes.includes(t))
      )
    ).sort((a, b) => a.localeCompare(b));

    res.json({
      items,
      summary,
      availableTypes: [...defaultTypes, ...customTypes],
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to fetch project problems' });
  }
};

// @desc    Create a new project problem / bug / functionality assignment
// @route   POST /api/project-problems
// @access  Private
const createProjectProblem = async (req, res) => {
  try {
    const companyId = req.companyId || req.user.company?._id || req.user.company;
    if (!companyId) {
      return res.status(400).json({ message: 'Company context is required' });
    }

    const { project, title, description, type, priority, status, dueDate } = req.body;
    if (!project) {
      return res.status(400).json({ message: 'Please select a project' });
    }
    if (!title || !title.trim()) {
      return res.status(400).json({ message: 'Problem / feature title is required' });
    }

    const projectDoc = await Project.findOne({ _id: project, company: companyId }).select('name');
    if (!projectDoc) {
      return res.status(404).json({ message: 'Selected project not found' });
    }

    const assignedTo = Array.from(new Set(parseJsonField(req.body.assignedTo, [])));
    const links = normalizeLinks(req.body.links);
    const attachments = mapUploadedAttachments(req.files, req.user._id);

    const cleanType = typeof type === 'string' && type.trim() ? type.trim() : 'Bug';

    const created = await ProjectProblem.create({
      company: companyId,
      project,
      title: title.trim(),
      description: (description || '').trim(),
      type: cleanType,
      priority: ['Low', 'Medium', 'High', 'Critical'].includes(priority) ? priority : 'Medium',
      status: ['Open', 'In Progress', 'In Review', 'Resolved', 'Closed'].includes(status) ? status : 'Open',
      assignedTo,
      reportedBy: req.user._id,
      dueDate: dueDate || null,
      attachments,
      links,
    });

    await created.populate([
      { path: 'project', select: 'name status' },
      { path: 'assignedTo', select: 'name email role designation profilePicture' },
      { path: 'reportedBy', select: 'name email role profilePicture' },
    ]);

    if (assignedTo.length > 0) {
      await notifyAssignedUsers({
        userIds: assignedTo,
        title: `New ${created.type} Assigned: ${projectDoc.name}`,
        message: `${req.user.name} assigned "${created.title}" to you (${created.priority} priority).`,
        link: '/admin/project-problems',
        excludeUserId: req.user._id,
      });
    }

    res.status(201).json(created);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to create project problem' });
  }
};

// @desc    Update a project problem / bug / functionality assignment
// @route   PUT /api/project-problems/:id
// @access  Private
const updateProjectProblem = async (req, res) => {
  try {
    const companyId = req.companyId || req.user.company?._id || req.user.company;
    const item = await ProjectProblem.findOne({ _id: req.params.id, company: companyId });
    if (!item) {
      return res.status(404).json({ message: 'Project problem not found' });
    }

    const prevAssignees = new Set((item.assignedTo || []).map((id) => id.toString()));

    const { project, title, description, type, priority, status, dueDate } = req.body;
    if (project) item.project = project;
    if (title !== undefined && title.trim()) item.title = title.trim();
    if (description !== undefined) item.description = description.trim();
    if (type !== undefined && String(type).trim()) item.type = String(type).trim();
    if (priority && ['Low', 'Medium', 'High', 'Critical'].includes(priority)) item.priority = priority;
    if (status && ['Open', 'In Progress', 'In Review', 'Resolved', 'Closed'].includes(status)) {
      item.status = status;
      item.resolvedAt = status === 'Resolved' || status === 'Closed' ? item.resolvedAt || new Date() : null;
    }
    if (dueDate !== undefined) item.dueDate = dueDate || null;

    if (req.body.assignedTo !== undefined) {
      item.assignedTo = Array.from(new Set(parseJsonField(req.body.assignedTo, [])));
    }
    if (req.body.links !== undefined) {
      item.links = normalizeLinks(req.body.links);
    }

    const removeAttachmentIds = new Set(parseJsonField(req.body.removeAttachmentIds, []));
    if (removeAttachmentIds.size > 0) {
      item.attachments = (item.attachments || []).filter(
        (att) => !removeAttachmentIds.has(att._id.toString())
      );
    }

    const newAttachments = mapUploadedAttachments(req.files, req.user._id);
    if (newAttachments.length > 0) {
      item.attachments = [...(item.attachments || []), ...newAttachments];
    }

    await item.save();
    await item.populate([
      { path: 'project', select: 'name status' },
      { path: 'assignedTo', select: 'name email role designation profilePicture' },
      { path: 'reportedBy', select: 'name email role profilePicture' },
      { path: 'comments.user', select: 'name role profilePicture' },
    ]);

    const newlyAddedAssignees = (item.assignedTo || [])
      .map((u) => (u._id || u).toString())
      .filter((uid) => !prevAssignees.has(uid));

    if (newlyAddedAssignees.length > 0) {
      await notifyAssignedUsers({
        userIds: newlyAddedAssignees,
        title: `Assigned to ${item.type}: ${item.project?.name || 'Project'}`,
        message: `${req.user.name} assigned "${item.title}" to you.`,
        link: '/admin/project-problems',
        excludeUserId: req.user._id,
      });
    }

    res.json(item);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to update project problem' });
  }
};

// @desc    Quick update status of a project problem
// @route   PATCH /api/project-problems/:id/status
// @access  Private
const updateProjectProblemStatus = async (req, res) => {
  try {
    const companyId = req.companyId || req.user.company?._id || req.user.company;
    const { status } = req.body;
    if (!['Open', 'In Progress', 'In Review', 'Resolved', 'Closed'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    const item = await ProjectProblem.findOne({ _id: req.params.id, company: companyId });
    if (!item) {
      return res.status(404).json({ message: 'Project problem not found' });
    }

    item.status = status;
    item.resolvedAt = status === 'Resolved' || status === 'Closed' ? item.resolvedAt || new Date() : null;
    await item.save();

    await item.populate([
      { path: 'project', select: 'name status' },
      { path: 'assignedTo', select: 'name email role designation profilePicture' },
      { path: 'reportedBy', select: 'name email role profilePicture' },
      { path: 'comments.user', select: 'name role profilePicture' },
    ]);

    res.json(item);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to update status' });
  }
};

// @desc    Add comment to a project problem
// @route   POST /api/project-problems/:id/comments
// @access  Private
const addProjectProblemComment = async (req, res) => {
  try {
    const companyId = req.companyId || req.user.company?._id || req.user.company;
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) {
      return res.status(400).json({ message: 'Comment text is required' });
    }

    const item = await ProjectProblem.findOne({ _id: req.params.id, company: companyId });
    if (!item) {
      return res.status(404).json({ message: 'Project problem not found' });
    }

    item.comments.push({
      user: req.user._id,
      text,
      createdAt: new Date(),
    });
    await item.save();

    await item.populate([
      { path: 'project', select: 'name status' },
      { path: 'assignedTo', select: 'name email role designation profilePicture' },
      { path: 'reportedBy', select: 'name email role profilePicture' },
      { path: 'comments.user', select: 'name role profilePicture' },
    ]);

    const targets = [...(item.assignedTo || []).map((u) => u._id || u), item.reportedBy?._id || item.reportedBy];
    await notifyAssignedUsers({
      userIds: targets,
      title: `New Comment on ${item.title}`,
      message: `${req.user.name}: ${text.slice(0, 100)}`,
      link: '/admin/project-problems',
      excludeUserId: req.user._id,
    });

    res.status(201).json(item);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to add comment' });
  }
};

// @desc    Delete a project problem
// @route   DELETE /api/project-problems/:id
// @access  Private
const deleteProjectProblem = async (req, res) => {
  try {
    const companyId = req.companyId || req.user.company?._id || req.user.company;
    const item = await ProjectProblem.findOne({ _id: req.params.id, company: companyId });
    if (!item) {
      return res.status(404).json({ message: 'Project problem not found' });
    }

    const privilegedRoles = ['Super Admin', 'Admin', 'CTO', 'Team Lead', 'Team Head'];
    const isCreator = item.reportedBy.toString() === req.user._id.toString();
    if (!privilegedRoles.includes(req.user.role) && !isCreator) {
      return res.status(403).json({ message: 'Not authorized to delete this item' });
    }

    await item.deleteOne();
    res.json({ success: true, message: 'Project problem deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to delete project problem' });
  }
};

module.exports = {
  getProjectProblems,
  createProjectProblem,
  updateProjectProblem,
  updateProjectProblemStatus,
  addProjectProblemComment,
  deleteProjectProblem,
};
