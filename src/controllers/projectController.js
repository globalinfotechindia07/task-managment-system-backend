const Project = require('../models/Project');
const User = require('../models/User');

const parseJsonSafe = (value, fallback) => {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'object') return value;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return fallback;
};

const normalizeRoadmap = (raw) => {
  const arr = parseJsonSafe(raw, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((item) => item && String(item.phaseTitle || '').trim())
    .map((item, idx) => ({
      phaseTitle: String(item.phaseTitle).trim(),
      description: String(item.description || '').trim(),
      targetDate: item.targetDate || null,
      status: ['Planned', 'In Progress', 'Completed', 'Delayed'].includes(item.status)
        ? item.status
        : 'Planned',
      order: typeof item.order === 'number' ? item.order : idx + 1,
    }));
};

const normalizeFlowchartSteps = (raw) => {
  const arr = parseJsonSafe(raw, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((item) => item && String(item.stepTitle || '').trim())
    .map((item, idx) => ({
      stepTitle: String(item.stepTitle).trim(),
      details: String(item.details || '').trim(),
      order: typeof item.order === 'number' ? item.order : idx + 1,
    }));
};

const mapUploadedDocuments = (files = []) => {
  if (!Array.isArray(files) || files.length === 0) return [];
  return files.map((file) => {
    const isImage =
      (file.mimetype && file.mimetype.startsWith('image/')) ||
      /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(file.originalname || '');
    return {
      title: file.originalname,
      fileName: file.originalname,
      fileUrl: `/uploads/project-docs/${file.filename}`,
      fileType: isImage ? 'image' : 'document',
      size: file.size || 0,
      uploadedAt: new Date(),
    };
  });
};

// @desc    Get all projects
// @route   GET /api/projects
// @access  Private (All authenticated staff in the company)
const getProjects = async (req, res) => {
  try {
    const filter = {};
    if (req.user.role !== 'Super Admin') {
      let companyId = req.companyId || req.user.company?._id || req.user.company;
      if (!companyId && req.user.createdBy) {
        const creator = await User.findById(req.user.createdBy);
        if (creator?.company) {
          companyId = creator.company._id || creator.company;
        }
      }
      if (!companyId) {
        // Fallback: search if user has any task with company
        const Task = require('../models/Task');
        const sampleTask = await Task.findOne({ assignedTo: req.user._id, company: { $exists: true, $ne: null } });
        if (sampleTask && sampleTask.company) {
          companyId = sampleTask.company;
        }
      }
      if (!companyId) return res.json([]);
      filter.company = companyId;
    } else if (req.query.company) {
      filter.company = req.query.company;
    }
    const projects = await Project.find(filter).sort({ createdAt: -1 });
    res.json(projects);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get single project by ID
// @route   GET /api/projects/:id
// @access  Private
const getProjectById = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) {
      return res.status(404).json({ message: 'Project not found' });
    }
    if (req.user.role !== 'Super Admin') {
      const companyId = req.companyId || req.user.company?._id || req.user.company;
      if (project.company && companyId && project.company.toString() !== companyId.toString()) {
        return res.status(403).json({ message: 'Access Denied: Project belongs to another company' });
      }
    }
    res.json(project);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create a project
// @route   POST /api/projects
// @access  Private/Admin
const createProject = async (req, res) => {
  try {
    const { name, description, status, startDate, endDate, companyId } = req.body;

    let logo = '';
    const logoFile = req.files?.logo?.[0] || req.file;
    if (logoFile) {
      logo = `/uploads/project-logos/${logoFile.filename}`;
    }

    const flowchartFile = req.files?.flowchartImage?.[0];
    const flowchartImageUrl = flowchartFile
      ? `/uploads/project-docs/${flowchartFile.filename}`
      : '';

    const parsedPlanning = parseJsonSafe(req.body.planning, {});
    const parsedFlowchart = parseJsonSafe(req.body.flowchart, {});
    const roadmap = normalizeRoadmap(req.body.roadmap);
    const documents = mapUploadedDocuments(req.files?.documents || []);

    const targetCompanyId = req.companyId || req.user.company?._id || req.user.company || companyId;

    const project = new Project({
      name,
      description,
      status,
      startDate,
      endDate,
      logo,
      company: targetCompanyId,
      planning: {
        objectives: String(parsedPlanning?.objectives || '').trim(),
        architectureNotes: String(parsedPlanning?.architectureNotes || '').trim(),
        techStack: String(parsedPlanning?.techStack || '').trim(),
        risks: String(parsedPlanning?.risks || '').trim(),
      },
      roadmap,
      flowchart: {
        notes: String(parsedFlowchart?.notes || '').trim(),
        imageUrl: flowchartImageUrl,
        steps: normalizeFlowchartSteps(parsedFlowchart?.steps),
      },
      documents,
    });

    const createdProject = await project.save();
    res.status(201).json(createdProject);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Update a project
// @route   PUT /api/projects/:id
// @access  Private/Admin
const updateProject = async (req, res) => {
  try {
    const { name, description, status, startDate, endDate } = req.body;

    const project = await Project.findById(req.params.id);

    if (project) {
      project.name = name || project.name;
      project.description = description !== undefined ? description : project.description;
      project.status = status || project.status;
      project.startDate = startDate !== undefined ? startDate : project.startDate;
      project.endDate = endDate !== undefined ? endDate : project.endDate;

      const logoFile = req.files?.logo?.[0] || req.file;
      if (logoFile) {
        project.logo = `/uploads/project-logos/${logoFile.filename}`;
      }

      if (req.body.planning !== undefined) {
        const parsedPlanning = parseJsonSafe(req.body.planning, {});
        project.planning = {
          objectives: String(parsedPlanning?.objectives || '').trim(),
          architectureNotes: String(parsedPlanning?.architectureNotes || '').trim(),
          techStack: String(parsedPlanning?.techStack || '').trim(),
          risks: String(parsedPlanning?.risks || '').trim(),
        };
      }

      if (req.body.roadmap !== undefined) {
        project.roadmap = normalizeRoadmap(req.body.roadmap);
      }

      if (
        req.body.flowchart !== undefined ||
        req.files?.flowchartImage?.[0] ||
        req.body.removeFlowchartImage === 'true'
      ) {
        const parsedFlowchart = parseJsonSafe(req.body.flowchart, {});
        const currentFlowchart = project.flowchart || {};
        let nextImageUrl = currentFlowchart.imageUrl || '';
        if (req.body.removeFlowchartImage === 'true') {
          nextImageUrl = '';
        }
        if (req.files?.flowchartImage?.[0]) {
          nextImageUrl = `/uploads/project-docs/${req.files.flowchartImage[0].filename}`;
        }

        project.flowchart = {
          notes:
            parsedFlowchart?.notes !== undefined
              ? String(parsedFlowchart.notes || '').trim()
              : currentFlowchart.notes || '',
          imageUrl: nextImageUrl,
          steps:
            parsedFlowchart?.steps !== undefined
              ? normalizeFlowchartSteps(parsedFlowchart.steps)
              : currentFlowchart.steps || [],
        };
      }

      const removeDocIds = new Set(parseJsonSafe(req.body.removeDocumentIds, []));
      if (removeDocIds.size > 0) {
        project.documents = (project.documents || []).filter(
          (doc) => !removeDocIds.has(doc._id.toString())
        );
      }

      const uploadedDocs = mapUploadedDocuments(req.files?.documents || []);
      if (uploadedDocs.length > 0) {
        project.documents = [...(project.documents || []), ...uploadedDocs];
      }

      const updatedProject = await project.save();
      res.json(updatedProject);
    } else {
      res.status(404).json({ message: 'Project not found' });
    }
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Delete a project
// @route   DELETE /api/projects/:id
// @access  Private/Admin
const deleteProject = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);

    if (project) {
      await project.deleteOne();
      res.json({ message: 'Project removed' });
    } else {
      res.status(404).json({ message: 'Project not found' });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject
};
