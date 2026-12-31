(() => {
  'use strict';

  const STORAGE_KEY = 'taskflow_app_state_v1';
  const VALID_PRIORITIES = ['High', 'Medium', 'Low'];

  // -----------------------------
  // Application State
  // -----------------------------
  let state = {
    projects: [],
    activeProjectId: null,
    nextProjectId: 1,
    nextTicketId: 1,
  };

  let ui = {
    searchQuery: '',
    priorityFilter: 'All',
    editingTicketId: null,
    pendingConfirmAction: null,
  };

  // -----------------------------
  // DOM References
  // -----------------------------
  const projectForm = document.getElementById('project-form');
  const projectNameInput = document.getElementById('project-name-input');
  const projectError = document.getElementById('project-error');
  const projectCountEl = document.getElementById('project-count');
  const projectListEl = document.getElementById('project-list');
  const noProjectsMsg = document.getElementById('no-projects-msg');

  const activeProjectTitle = document.getElementById('active-project-title');
  const completionSummary = document.getElementById('completion-summary');
  const renameProjectBtn = document.getElementById('rename-project-btn');
  const deleteProjectBtn = document.getElementById('delete-project-btn');
  const newTicketBtn = document.getElementById('new-ticket-btn');

  const searchInput = document.getElementById('search-input');
  const priorityFilterSelect = document.getElementById('priority-filter');
  const ticketCountEl = document.getElementById('ticket-count');
  const ticketsContainer = document.getElementById('tickets-container');

  // Ticket modal
  const ticketModal = document.getElementById('ticket-modal');
  const ticketModalTitle = document.getElementById('ticket-modal-title');
  const closeTicketModalBtn = document.getElementById('close-ticket-modal');
  const cancelTicketBtn = document.getElementById('cancel-ticket-btn');
  const ticketForm = document.getElementById('ticket-form');
  const ticketTitleInput = document.getElementById('ticket-title-input');
  const ticketDescInput = document.getElementById('ticket-desc-input');
  const ticketPriorityInput = document.getElementById('ticket-priority-input');
  const ticketTitleError = document.getElementById('ticket-title-error');
  const ticketDescError = document.getElementById('ticket-desc-error');
  const ticketPriorityError = document.getElementById('ticket-priority-error');
  const ticketFormError = document.getElementById('ticket-form-error');
  const submitTicketBtn = document.getElementById('submit-ticket-btn');

  // Rename modal
  const renameModal = document.getElementById('rename-modal');
  const closeRenameModalBtn = document.getElementById('close-rename-modal');
  const cancelRenameBtn = document.getElementById('cancel-rename-btn');
  const renameForm = document.getElementById('rename-form');
  const renameProjectInput = document.getElementById('rename-project-input');
  const renameError = document.getElementById('rename-error');

  // Confirm modal
  const confirmModal = document.getElementById('confirm-modal');
  const confirmModalTitle = document.getElementById('confirm-modal-title');
  const confirmMessage = document.getElementById('confirm-message');
  const closeConfirmModalBtn = document.getElementById('close-confirm-modal');
  const cancelConfirmBtn = document.getElementById('cancel-confirm-btn');
  const acceptConfirmBtn = document.getElementById('accept-confirm-btn');

  // -----------------------------
  // Local Storage (Task 10)
  // -----------------------------
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.projects)) return;

      // Deduplicate restored projects by id just in case
      const seenIds = new Set();
      let maxProjectId = 0;
      let maxTicketId = 0;

      const cleanProjects = [];
      for (const proj of parsed.projects) {
        if (!proj || proj.id == null || seenIds.has(proj.id)) continue;
        seenIds.add(proj.id);

        const pId = Number(proj.id);
        if (Number.isFinite(pId) && pId > maxProjectId) maxProjectId = pId;

        const cleanTickets = Array.isArray(proj.tickets)
          ? proj.tickets
              .filter((t) => t && t.id != null)
              .map((t) => {
                const tId = Number(t.id);
                if (Number.isFinite(tId) && tId > maxTicketId) maxTicketId = tId;
                return {
                  id: t.id,
                  title: String(t.title ?? ''),
                  description: String(t.description ?? ''),
                  priority: VALID_PRIORITIES.includes(t.priority) ? t.priority : 'Medium',
                  // Treat existing tickets without a status as Pending (Task 7)
                  status: t.status === 'Completed' ? 'Completed' : 'Pending',
                };
              })
          : [];

        cleanProjects.push({
          id: proj.id,
          name: String(proj.name ?? 'Untitled'),
          tickets: cleanTickets,
        });
      }

      state.projects = cleanProjects;
      state.nextProjectId = Math.max(
        Number(parsed.nextProjectId) || 1,
        maxProjectId + 1
      );
      state.nextTicketId = Math.max(
        Number(parsed.nextTicketId) || 1,
        maxTicketId + 1
      );
      state.activeProjectId = cleanProjects.some((p) => p.id === parsed.activeProjectId)
        ? parsed.activeProjectId
        : null;
    } catch {
      // Gracefully start fresh if saved data is corrupt
    }
  }

  // -----------------------------
  // Helpers
  // -----------------------------
  function getActiveProject() {
    if (state.activeProjectId === null) return null;
    return state.projects.find((p) => p.id === state.activeProjectId) || null;
  }

  function validateProjectName(rawName, excludeProjectId = null) {
    const name = rawName.trim();
    if (name.length === 0) {
      return { valid: false, error: 'Project name cannot be empty.' };
    }
    if (name.length < 3 || name.length > 30) {
      return { valid: false, error: 'Project name must be between 3 and 30 characters.' };
    }

    const lower = name.toLowerCase();
    const isDuplicate = state.projects.some(
      (p) => p.id !== excludeProjectId && p.name.trim().toLowerCase() === lower
    );
    if (isDuplicate) {
      return { valid: false, error: 'A project with this name already exists.' };
    }

    return { valid: true, value: name };
  }

  function validateTicketInput(titleRaw, descRaw, priority) {
    const errors = {
      title: '',
      description: '',
      priority: '',
      form: '',
    };

    if (!getActiveProject()) {
      errors.form = 'Please select a project before saving a ticket.';
    }

    const title = titleRaw.trim();
    if (title.length === 0) {
      errors.title = 'Title cannot be empty.';
    } else if (title.length < 3 || title.length > 60) {
      errors.title = 'Title must be between 3 and 60 characters.';
    }

    const description = descRaw.trim();
    if (description.length === 0) {
      errors.description = 'Description cannot be empty.';
    } else if (description.length < 5 || description.length > 300) {
      errors.description = 'Description must be between 5 and 300 characters.';
    }

    if (!VALID_PRIORITIES.includes(priority)) {
      errors.priority = 'Priority must be High, Medium, or Low.';
    }

    const valid = !errors.title && !errors.description && !errors.priority && !errors.form;
    return { valid, errors, title, description, priority };
  }

  function clearTicketErrors() {
    ticketTitleError.textContent = '';
    ticketDescError.textContent = '';
    ticketPriorityError.textContent = '';
    ticketFormError.textContent = '';
  }

  function getFilteredTickets(project) {
    if (!project) return [];
    const query = ui.searchQuery.trim().toLowerCase();

    return project.tickets.filter((ticket) => {
      const matchesPriority =
        ui.priorityFilter === 'All' || ticket.priority === ui.priorityFilter;
      const matchesSearch =
        query.length === 0 ||
        ticket.title.toLowerCase().includes(query) ||
        ticket.description.toLowerCase().includes(query);

      return matchesPriority && matchesSearch;
    });
  }

  // -----------------------------
  // Rendering
  // -----------------------------
  function renderSidebar() {
    projectCountEl.textContent = String(state.projects.length);
    noProjectsMsg.style.display = state.projects.length === 0 ? 'block' : 'none';
    projectListEl.innerHTML = '';

    for (const project of state.projects) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'project-item-btn';
      if (project.id === state.activeProjectId) {
        btn.classList.add('active');
      }

      const nameSpan = document.createElement('span');
      nameSpan.className = 'project-item-name';
      nameSpan.textContent = project.name;

      const countSpan = document.createElement('span');
      countSpan.className = 'project-ticket-badge';
      countSpan.textContent = String(project.tickets.length);

      btn.appendChild(nameSpan);
      btn.appendChild(countSpan);

      btn.addEventListener('click', () => {
        if (state.activeProjectId === project.id) return;
        state.activeProjectId = project.id;
        // Reset search and priority filter when switching projects (Tasks 5 & 6)
        ui.searchQuery = '';
        ui.priorityFilter = 'All';
        searchInput.value = '';
        priorityFilterSelect.value = 'All';
        saveState();
        renderAll();
      });

      li.appendChild(btn);
      projectListEl.appendChild(li);
    }
  }

  function renderWorkspace() {
    const project = getActiveProject();
    const hasProject = project !== null;

    // Toggle project-specific controls
    renameProjectBtn.disabled = !hasProject;
    deleteProjectBtn.disabled = !hasProject;
    newTicketBtn.disabled = !hasProject;
    searchInput.disabled = !hasProject;
    priorityFilterSelect.disabled = !hasProject;

    if (!hasProject) {
      activeProjectTitle.textContent = 'Select a project';
      completionSummary.textContent =
        state.projects.length === 0
          ? 'Create a project from the sidebar to get started.'
          : 'Choose a project from the sidebar to manage tickets.';
      ticketCountEl.textContent = 'Showing 0 of 0 tickets';
      ticketsContainer.innerHTML = '';

      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <h3>No project selected</h3>
        <p>${
          state.projects.length === 0
            ? 'Add your first project using the sidebar form.'
            : 'Select a project on the left to view or create tickets.'
        }</p>
      `;
      ticketsContainer.appendChild(empty);
      return;
    }

    activeProjectTitle.textContent = project.name;

    // Completion summary uses ALL tickets in active project (Task 7)
    const totalCount = project.tickets.length;
    const completedCount = project.tickets.filter((t) => t.status === 'Completed').length;
    completionSummary.textContent =
      totalCount === 0
        ? 'No tickets yet'
        : `${completedCount} of ${totalCount} ${totalCount === 1 ? 'ticket' : 'tickets'} completed`;

    const visibleTickets = getFilteredTickets(project);
    ticketCountEl.textContent = `Showing ${visibleTickets.length} of ${totalCount} ${
      totalCount === 1 ? 'ticket' : 'tickets'
    }`;

    ticketsContainer.innerHTML = '';

    if (totalCount === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <h3>No tickets in this project</h3>
        <p>Click <strong>+ New Ticket</strong> to create your first task.</p>
      `;
      ticketsContainer.appendChild(empty);
      return;
    }

    if (visibleTickets.length === 0) {
      const hasSearch = ui.searchQuery.trim().length > 0;
      const hasFilter = ui.priorityFilter !== 'All';
      const empty = document.createElement('div');
      empty.className = 'empty-state';

      const heading = hasSearch
        ? 'No matching tickets found'
        : `No ${ui.priorityFilter} priority tickets`;
      const desc =
        hasSearch && hasFilter
          ? `No tickets matched "${ui.searchQuery.trim()}" with ${ui.priorityFilter} priority.`
          : hasSearch
            ? `No tickets matched "${ui.searchQuery.trim()}".`
            : 'Try selecting a different priority filter.';

      const h3 = document.createElement('h3');
      h3.textContent = heading;
      const p = document.createElement('p');
      p.textContent = desc;
      empty.appendChild(h3);
      empty.appendChild(p);
      ticketsContainer.appendChild(empty);
      return;
    }

    for (const ticket of visibleTickets) {
      const isCompleted = ticket.status === 'Completed';
      const priorityKey = ticket.priority.toLowerCase();

      const card = document.createElement('article');
      card.className = `ticket-card priority-${priorityKey}${isCompleted ? ' completed' : ''}`;

      // Top row: badges + ID
      const top = document.createElement('div');
      top.className = 'ticket-card-top';

      const badges = document.createElement('div');
      badges.className = 'ticket-badges';

      const priorityBadge = document.createElement('span');
      priorityBadge.className = `badge badge-${priorityKey}`;
      priorityBadge.textContent = ticket.priority;

      const statusBadge = document.createElement('span');
      statusBadge.className = `badge ${isCompleted ? 'badge-completed' : 'badge-pending'}`;
      statusBadge.textContent = isCompleted ? 'Completed' : 'Pending';

      badges.appendChild(priorityBadge);
      badges.appendChild(statusBadge);

      const idSpan = document.createElement('span');
      idSpan.className = 'ticket-id';
      idSpan.textContent = `#${ticket.id}`;

      top.appendChild(badges);
      top.appendChild(idSpan);

      // Title & description
      const titleEl = document.createElement('h3');
      titleEl.className = 'ticket-title';
      titleEl.textContent = ticket.title;

      const descEl = document.createElement('p');
      descEl.className = 'ticket-desc';
      descEl.textContent = ticket.description;

      // Footer: status checkbox + Edit / Delete
      const footer = document.createElement('div');
      footer.className = 'ticket-footer';

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'status-toggle';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = isCompleted;
      checkbox.addEventListener('change', () => {
        ticket.status = checkbox.checked ? 'Completed' : 'Pending';
        saveState();
        renderWorkspace();
      });

      const toggleText = document.createElement('span');
      toggleText.textContent = isCompleted ? 'Completed' : 'Mark completed';

      toggleLabel.appendChild(checkbox);
      toggleLabel.appendChild(toggleText);

      const actions = document.createElement('div');
      actions.className = 'ticket-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-secondary btn-sm';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', () => openTicketModalForEdit(ticket));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-danger-outline btn-sm';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', () => requestDeleteTicket(ticket));

      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);

      footer.appendChild(toggleLabel);
      footer.appendChild(actions);

      card.appendChild(top);
      card.appendChild(titleEl);
      card.appendChild(descEl);
      card.appendChild(footer);

      ticketsContainer.appendChild(card);
    }
  }

  function renderAll() {
    renderSidebar();
    renderWorkspace();
  }

  // -----------------------------
  // Modals: Ticket Create / Edit (Tasks 2 & 3)
  // -----------------------------
  function openTicketModalForCreate() {
    if (!getActiveProject()) return;
    ui.editingTicketId = null;
    ticketModalTitle.textContent = 'Create ticket';
    submitTicketBtn.textContent = 'Create ticket';
    ticketTitleInput.value = '';
    ticketDescInput.value = '';
    ticketPriorityInput.value = 'Medium';
    clearTicketErrors();
    ticketModal.classList.remove('hidden');
    ticketTitleInput.focus();
  }

  function openTicketModalForEdit(ticket) {
    ui.editingTicketId = ticket.id;
    ticketModalTitle.textContent = 'Edit ticket';
    submitTicketBtn.textContent = 'Save changes';
    ticketTitleInput.value = ticket.title;
    ticketDescInput.value = ticket.description;
    ticketPriorityInput.value = ticket.priority;
    clearTicketErrors();
    ticketModal.classList.remove('hidden');
    ticketTitleInput.focus();
  }

  function closeTicketModal() {
    ticketModal.classList.add('hidden');
    // Reset modal to create mode and discard unsaved changes
    ui.editingTicketId = null;
    ticketModalTitle.textContent = 'Create ticket';
    submitTicketBtn.textContent = 'Create ticket';
    ticketForm.reset();
    ticketPriorityInput.value = 'Medium';
    clearTicketErrors();
  }

  // -----------------------------
  // Modal: Rename Project (Task 8)
  // -----------------------------
  function openRenameModal() {
    const project = getActiveProject();
    if (!project) return;
    renameProjectInput.value = project.name;
    renameError.textContent = '';
    renameModal.classList.remove('hidden');
    renameProjectInput.focus();
    renameProjectInput.select();
  }

  function closeRenameModal() {
    renameModal.classList.add('hidden');
    renameError.textContent = '';
  }

  // -----------------------------
  // Modal: Confirm Delete (Tasks 4 & 9)
  // -----------------------------
  function openConfirmModal(title, message, confirmLabel, onConfirm) {
    confirmModalTitle.textContent = title;
    confirmMessage.textContent = message;
    acceptConfirmBtn.textContent = confirmLabel;
    ui.pendingConfirmAction = onConfirm;
    confirmModal.classList.remove('hidden');
    acceptConfirmBtn.focus();
  }

  function closeConfirmModal() {
    confirmModal.classList.add('hidden');
    ui.pendingConfirmAction = null;
  }

  function requestDeleteTicket(ticket) {
    const project = getActiveProject();
    if (!project) return;

    openConfirmModal(
      'Delete ticket',
      `Are you sure you want to delete ticket #${ticket.id} ("${ticket.title}") from "${project.name}"? This action cannot be undone.`,
      'Delete ticket',
      () => {
        project.tickets = project.tickets.filter((t) => t.id !== ticket.id);
        saveState();
        renderAll();
      }
    );
  }

  function requestDeleteProject() {
    const project = getActiveProject();
    if (!project) return;

    const count = project.tickets.length;
    const ticketPhrase =
      count === 0
        ? 'It currently has no tickets.'
        : `All ${count} ${count === 1 ? 'ticket' : 'tickets'} inside this project will also be permanently deleted.`;

    openConfirmModal(
      'Delete project',
      `Are you sure you want to delete "${project.name}"? ${ticketPhrase}`,
      'Delete project',
      () => {
        state.projects = state.projects.filter((p) => p.id !== project.id);
        state.activeProjectId = null;
        ui.searchQuery = '';
        ui.priorityFilter = 'All';
        searchInput.value = '';
        priorityFilterSelect.value = 'All';
        saveState();
        renderAll();
      }
    );
  }

  // -----------------------------
  // Event Listeners
  // -----------------------------

  // Create Project (Task 1)
  projectForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const result = validateProjectName(projectNameInput.value);
    if (!result.valid) {
      projectError.textContent = result.error;
      projectNameInput.focus();
      return;
    }

    const newProject = {
      id: state.nextProjectId++,
      name: result.value,
      tickets: [],
    };

    state.projects.push(newProject);
    state.activeProjectId = newProject.id;
    ui.searchQuery = '';
    ui.priorityFilter = 'All';
    searchInput.value = '';
    priorityFilterSelect.value = 'All';

    projectNameInput.value = '';
    projectError.textContent = '';

    saveState();
    renderAll();
  });

  projectNameInput.addEventListener('input', () => {
    if (projectError.textContent) {
      projectError.textContent = '';
    }
  });

  // Workspace header buttons
  renameProjectBtn.addEventListener('click', openRenameModal);
  deleteProjectBtn.addEventListener('click', requestDeleteProject);
  newTicketBtn.addEventListener('click', openTicketModalForCreate);

  // Search & Priority Filter (Tasks 5 & 6)
  searchInput.addEventListener('input', (e) => {
    ui.searchQuery = e.target.value;
    renderWorkspace();
  });

  priorityFilterSelect.addEventListener('change', (e) => {
    ui.priorityFilter = e.target.value;
    renderWorkspace();
  });

  // Ticket modal submit (Tasks 2 & 3)
  ticketForm.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTicketErrors();

    const validation = validateTicketInput(
      ticketTitleInput.value,
      ticketDescInput.value,
      ticketPriorityInput.value
    );

    if (!validation.valid) {
      ticketTitleError.textContent = validation.errors.title;
      ticketDescError.textContent = validation.errors.description;
      ticketPriorityError.textContent = validation.errors.priority;
      ticketFormError.textContent = validation.errors.form;
      return;
    }

    const project = getActiveProject();
    if (!project) return;

    if (ui.editingTicketId !== null) {
      // Update existing ticket in place, preserving ID and completion status
      const ticket = project.tickets.find((t) => t.id === ui.editingTicketId);
      if (ticket) {
        ticket.title = validation.title;
        ticket.description = validation.description;
        ticket.priority = validation.priority;
      }
    } else {
      // Create new ticket with unique persisted ID and default Pending status
      project.tickets.push({
        id: state.nextTicketId++,
        title: validation.title,
        description: validation.description,
        priority: validation.priority,
        status: 'Pending',
      });
    }

    saveState();
    closeTicketModal();
    renderAll();
  });

  closeTicketModalBtn.addEventListener('click', closeTicketModal);
  cancelTicketBtn.addEventListener('click', closeTicketModal);
  ticketModal.addEventListener('click', (e) => {
    if (e.target === ticketModal) closeTicketModal();
  });

  // Rename modal submit (Task 8)
  renameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const project = getActiveProject();
    if (!project) return;

    const result = validateProjectName(renameProjectInput.value, project.id);
    if (!result.valid) {
      renameError.textContent = result.error;
      renameProjectInput.focus();
      return;
    }

    project.name = result.value;
    saveState();
    closeRenameModal();
    renderAll();
  });

  closeRenameModalBtn.addEventListener('click', closeRenameModal);
  cancelRenameBtn.addEventListener('click', closeRenameModal);
  renameModal.addEventListener('click', (e) => {
    if (e.target === renameModal) closeRenameModal();
  });

  // Confirm modal actions (Tasks 4 & 9)
  acceptConfirmBtn.addEventListener('click', () => {
    const action = ui.pendingConfirmAction;
    closeConfirmModal();
    if (typeof action === 'function') {
      action();
    }
  });

  closeConfirmModalBtn.addEventListener('click', closeConfirmModal);
  cancelConfirmBtn.addEventListener('click', closeConfirmModal);
  confirmModal.addEventListener('click', (e) => {
    if (e.target === confirmModal) closeConfirmModal();
  });

  // Escape key closes whichever modal is open
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!confirmModal.classList.contains('hidden')) {
      closeConfirmModal();
    } else if (!renameModal.classList.contains('hidden')) {
      closeRenameModal();
    } else if (!ticketModal.classList.contains('hidden')) {
      closeTicketModal();
    }
  });

  // -----------------------------
  // Init
  // -----------------------------
  loadState();
  renderAll();
})();
